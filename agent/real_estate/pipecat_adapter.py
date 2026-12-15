"""Pipecat glue for the real-estate agent.

tools.py and agent.py were written against a LiveKit-style `agent` / `session` object
(update_instructions, update_tools, say(...).wait_for_playout(), interrupt()). Pipecat has none of that, so
before this module existed:

  * the closing line was never spoken (the tools found no session and hung up immediately),
  * FAST_TOOL_REPLY lines (`state.direct_reply`) were never spoken -> dead air after every tool call,
  * step instructions / tool lists never changed after the first system prompt,
  * the deterministic shortcuts in agent.py (IVR drop, refusal confirm, repeat, don't-know ...) never ran.

Everything below re-creates those hooks on top of real Pipecat frames:

  PlayoutTracker    sees BotStarted/StoppedSpeaking -> wait_for_playout(), last_agent_speech_end
  SpeechInjector    sits right before TTS; the only place speech is pushed from outside the LLM
  TurnGate          between user aggregator and LLM: runs RealEstateTurnHandler on the COMPLETE user turn,
                    swallows the LLM run when a shortcut already answered
  LLMOutputGuard    between LLM and TTS: holds LLM text until the generation ends, drops text that came with a
                    tool call (double-question bug), recovers tool calls typed as text, strips leaks
  PipecatSession    update_instructions / update_tools / say / interrupt / language switch / tool dispatch
"""
import asyncio
import inspect
import re
import time
import typing
from typing import Any, Callable, Dict, List, Optional, Tuple

from pipecat.adapters.llm.schemas.function_schema import FunctionSchema
from pipecat.adapters.llm.schemas.tools_schema import ToolsSchema
from pipecat.turns.user_start import MinWordsUserTurnStartStrategy
from pipecat.frames.frames import (
    BotStartedSpeakingFrame,
    BotStoppedSpeakingFrame,
    EndFrame,
    Frame,
    FunctionCallsStartedFrame,
    InterruptionFrame,
    LLMContextFrame,
    LLMFullResponseEndFrame,
    LLMFullResponseStartFrame,
    LLMTextFrame,
    TTSSpeakFrame,
    TTSTextFrame,
    TTSUpdateSettingsFrame,
    UserStartedSpeakingFrame,
    UserStoppedSpeakingFrame,
)
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.services.llm_service import FunctionCallParams
from pipecat.frames.frames import FunctionCallResultProperties
from pipecat.services.sarvam.tts import SarvamHttpTTSService
from pipecat.transcriptions.language import Language

from .agent import (
    _INLINE_CALL_RE,
    _TEXT_CALL_RE,
    _clean_leaks,
    _soften_tts_phrase,
    RealEstateTurnHandler,
)
from .config import (
    CHAT_CTX_MAX_ITEMS,
    TTS_SPEAKER_EN,
    TTS_SPEAKER_HI,
    logger,
)
from .state import RealEstateState
from .tools import RealEstateTools, extract_question, _estimate_speech_duration


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────
def prep_for_tts(text: str) -> str:
    """Same clean-up the old LiveKit tts_node did: strip leaked tool text, soften, speak digits."""
    return _soften_tts_phrase(_clean_leaks(text or "")).strip()


def _message_text(msg: Any) -> str:
    content = msg.get("content") if isinstance(msg, dict) else getattr(msg, "content", None)
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return " ".join(p.get("text", "") for p in content if isinstance(p, dict) and p.get("type") == "text")
    return ""


def _json_type(annotation: Any) -> str:
    """Optional[Union[float, str]] -> 'number' ; Optional[bool] -> 'boolean' ; default 'string'."""
    origin = typing.get_origin(annotation)
    if origin is typing.Union:
        args = [a for a in typing.get_args(annotation) if a is not type(None)]
        return _json_type(args[0]) if args else "string"
    if annotation is bool:
        return "boolean"
    if annotation is int:
        return "integer"
    if annotation is float:
        return "number"
    return "string"


_TOOL_PARAM_DESCRIPTIONS: Dict[str, str] = {
    "category": "Property category: 'residential' or 'commercial'",
    "intent": "Customer intent: 'sale' (to sell) or 'lease' (to rent or lease out)",
    "project_or_society": "Name of the society, apartment complex, or project (e.g. 'Signature Global', 'DLF Phase 2')",
    "sector_or_location": "Area, sector, or locality of the property (e.g. 'Sector 62', 'Indiranagar')",
    "unit_number": "Flat, door, or unit number (e.g. '407', 'Flat 302', 'Standalone' if independent property)",
    "floor_number": "Floor or storey (e.g. '4th', 'Ground', '2nd', 'Top')",
    "bhk_config": "Bedroom configuration (e.g. '2 BHK', '3 BHK', '3.5 BHK', 'Studio'). Residential only.",
    "commercial_type": "Commercial unit type: 'office space', 'retail shop', 'showroom', 'warehouse', etc. Commercial only.",
    "approx_area_sqft": "Total super area in square feet as a number (e.g. 1800). Multiply gaj by 9 (200 gaj = 1800 sq ft).",
    "furnishing_status": "Furnishing: 'unfurnished', 'semi-furnished', or 'fully-furnished'",
    "expected_sale_price": "Expected sale price with unit (e.g. '50 Lakh', '1.5 Crore', 'Market Rate')",
    "expected_monthly_rent": "Expected monthly rent with unit (e.g. '25 Thousand', '40,000', '1.5 Lakh', 'Market Rate')",
    "is_currently_leased": "Whether commercial property is leased (true) or vacant (false)",
    "current_rent_received": "Current monthly rent being received from tenant if leased",
    "immediate_occupancy": "Whether property is ready for immediate occupancy (true) or notice period (false)",
    "caller_words": "The exact words spoken by the caller justifying this action",
    "field_id": "The ID of the field the caller cannot share or does not know",
    "time_slot": "Preferred callback time slot (e.g. 'evening', 'morning', '2 PM')",
    "preferred_day": "Preferred callback day (e.g. 'tomorrow', 'Monday')",
    "reason": "Handoff reason (e.g. 'Price valuation requested', 'Customer requested human advisor')",
    "location": "New property location or sector",
    "has_other": "True if customer has another property to sell/rent, False if no other property",
    "name": "Good name of the property owner for records",
    "phone": "Optional alternate WhatsApp number ONLY if the caller gives a different number; omit to use the called number",
}


def schema_for_tool(fn: Callable) -> FunctionSchema:
    """Build the LLM-facing schema straight from the tool method (signature + docstring), so the schema can
    never drift from the real parameters (the hand-written schemas did: bhk_type / super_area_sqft /
    expected_price_lakhs were NOT parameters of save_property_details, so every call raised TypeError)."""
    sig = inspect.signature(fn)
    hints = typing.get_type_hints(fn)
    props: Dict[str, Any] = {}
    required: List[str] = []
    for name, p in sig.parameters.items():
        if name == "self":
            continue
        p_dict: Dict[str, Any] = {"type": _json_type(hints.get(name, str))}
        if name in _TOOL_PARAM_DESCRIPTIONS:
            p_dict["description"] = _TOOL_PARAM_DESCRIPTIONS[name]
        props[name] = p_dict
        if p.default is inspect.Parameter.empty:
            required.append(name)
    return FunctionSchema(
        name=fn.__name__,
        description=(inspect.getdoc(fn) or fn.__name__).strip(),
        properties=props,
        required=required,
    )


class SpeechHandle:
    """Returned by PipecatSession.say(); mirrors the small part of the old API that tools.py uses."""

    def __init__(self, tracker: "PlayoutTracker", text: str):
        self._tracker = tracker
        self._text = text
        self._t0 = time.monotonic()

    async def wait_for_playout(self):
        await self._tracker.wait_cycle(self._t0, timeout=_estimate_speech_duration(self._text) + 8.0)


# ──────────────────────────────────────────────────────────────────────────────
# Processors
# ──────────────────────────────────────────────────────────────────────────────
class PlayoutTracker(FrameProcessor):
    """Place AFTER transport.output(). Tracks what the bot really started / stopped talking on the line."""

    def __init__(
        self,
        state: RealEstateState,
        on_intro_completed: Optional[Callable[[], Any]] = None,
        context=None,
        log_dialogue: Optional[Callable[[str, str], None]] = None,
    ):
        super().__init__()
        self.state = state
        self.on_intro_completed = on_intro_completed
        self.context = context
        self.log_dialogue = log_dialogue
        self.speaking = False
        self._started_at = 0.0
        self._stopped_at = 0.0
        self._cond = asyncio.Condition()
        self._spoken_chunks: List[str] = []
        self._interrupted_this_turn = False

    def _flush_spoken_turn(self, interrupted: bool = False):
        spoken = " ".join(self._spoken_chunks).strip()
        self._spoken_chunks.clear()
        if interrupted and getattr(self.state, "intro_question_spoken", False):
            queued_low = (getattr(self.state, "last_queued_llm_reply", "") or "").lower()
            spoken_low = spoken.lower()
            if any(
                k in queued_low
                for k in ("selling or renting", "sell or rent", "sell ya rent", "buyers and tenants", "buyers aur tenants")
            ) and not any(
                k in spoken_low for k in ("good offer", "achha offer", "sell or rent", "selling or renting", "sell ya rent")
            ):
                self.state.intro_question_spoken = False
                self.state.last_queued_llm_reply = ""
                logger.info("🔄 Interrupted before Dual-Demand Hook finished -> resetting intro_question_spoken=False")
        if not spoken:
            return
        self.state.last_bot_utterance = spoken
        if self.log_dialogue:
            self.log_dialogue("assistant", spoken)

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, BotStartedSpeakingFrame):
            logger.info("🔊 Bot started speaking")
            self.speaking = True
            self.state.llm_busy_since = 0.0
            self._started_at = time.monotonic()
            self._spoken_chunks.clear()
            self._interrupted_this_turn = False
            if self.state.opening_speech_active and self.state.intro_started_at <= 0.0:
                self.state.intro_started_at = self._started_at
            async with self._cond:
                self._cond.notify_all()
        elif isinstance(frame, TTSTextFrame):
            chunk = (getattr(frame, "text", "") or "").strip()
            if chunk:
                self._spoken_chunks.append(chunk)
                self.state.last_bot_utterance = " ".join(self._spoken_chunks)
        elif isinstance(frame, InterruptionFrame):
            if self.speaking or self.state.opening_speech_active or self.state.opening_speech_interrupted:
                self._interrupted_this_turn = True
            if self.speaking:
                self._flush_spoken_turn(interrupted=True)
        elif isinstance(frame, BotStoppedSpeakingFrame):
            logger.info("🔈 Bot stopped speaking")
            self.speaking = False
            self._stopped_at = time.monotonic()
            self.state.last_agent_speech_end = time.time()
            was_interrupted = self._interrupted_this_turn
            self._interrupted_this_turn = False
            self._flush_spoken_turn(interrupted=was_interrupted)
            if self.state.opening_speech_active and not was_interrupted and not self.state.user_speaking:
                self.state.opening_speech_active = False
                self.state.opening_speech_interrupted = False
                self.state.intro_spoken_count = len(self.state.intro_sentences)
                self.state.intro_completed = True
                if (
                    self.state.intro_resumed_awaiting_completion
                    and getattr(self.state.step, "value", self.state.step) == "INTRODUCTION"
                ):
                    self.state.intro_resumed_awaiting_completion = False
                    if self.on_intro_completed:
                        res = self.on_intro_completed()
                        if asyncio.iscoroutine(res):
                            asyncio.create_task(res)
            async with self._cond:
                self._cond.notify_all()
        await self.push_frame(frame, direction)

    async def wait_cycle(self, since: float, timeout: float):
        """Wait until the bot has started AND then stopped speaking after `since` (monotonic)."""

        async def _wait():
            async with self._cond:
                await self._cond.wait_for(lambda: self._started_at >= since)
                await self._cond.wait_for(lambda: (not self.speaking) and self._stopped_at >= self._started_at)

        try:
            await asyncio.wait_for(_wait(), timeout=timeout)
        except asyncio.TimeoutError:
            logger.debug("wait_cycle timed out -> assuming playout finished")


class SpeechInjector(FrameProcessor):
    """Place right BEFORE tts. PipecatSession pushes TTSSpeakFrame / TTSUpdateSettingsFrame through here."""

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        await self.push_frame(frame, direction)

    async def inject(self, frame: Frame):
        await self.push_frame(frame, FrameDirection.DOWNSTREAM)


class LLMOutputGuard(FrameProcessor):
    """Place between llm and SpeechInjector.

    Mirrors the old llm_node(): Llama often says a sentence AND calls a tool in the same generation. The tool then
    speaks the canonical next question, so the caller used to hear two questions. So LLM text is HELD until the
    generation ends and then:
      * tool call in this generation   -> drop the text (keep a short ANSWER to a caller question as a preface)
      * tool call typed as plain text  -> recover/execute it, speak the canonical reply
      * plain speech                   -> clean + forward
    """

    def __init__(self, state: RealEstateState, handler: RealEstateTurnHandler, log_dialogue: Callable[[str, str], None]):
        super().__init__()
        self.state = state
        self.handler = handler
        self.log_dialogue = log_dialogue
        self._buf: List[str] = []
        self._tool_seen = False
        self._interrupted_current_llm = False
        self._end_evt = asyncio.Event()
        self._end_evt.set()
        self.on_interrupt: Optional[Callable[[], Any]] = None
        self._last_reply_user_turn: Optional[Tuple[int, str]] = None

    async def wait_end(self, timeout: float = 1.5):
        try:
            await asyncio.wait_for(self._end_evt.wait(), timeout)
        except asyncio.TimeoutError:
            pass

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)

        if isinstance(frame, LLMFullResponseStartFrame):
            self._buf.clear()
            self._tool_seen = False
            self._interrupted_current_llm = False
            self._end_evt.clear()
            await self.push_frame(frame, direction)
            return

        if isinstance(frame, FunctionCallsStartedFrame):
            self._tool_seen = True
            await self.push_frame(frame, direction)
            return

        if type(frame) is LLMTextFrame:  # exact type: skip subclasses (TTS text frames etc.)
            if self._interrupted_current_llm:
                return
            self._buf.append(frame.text)
            return

        if isinstance(frame, InterruptionFrame):
            self._interrupted_current_llm = True
            self._buf.clear()
            self._end_evt.set()
            self.state.llm_busy_since = 0.0
            if self.on_interrupt:
                self.on_interrupt()
            await self.push_frame(frame, direction)
            return

        if isinstance(frame, LLMFullResponseEndFrame):
            if self._interrupted_current_llm:
                self.state.llm_busy_since = 0.0
                self._interrupted_current_llm = False
                self._buf.clear()
                self._end_evt.set()
                await self.push_frame(frame, direction)
                return
            full = "".join(self._buf)
            self._buf.clear()
            out = await self._finalize(full)
            if out and self.state.user_speaking:
                logger.info(f"🔇 Dropped LLM reply while caller is speaking: {out[:80]!r}")
                out = None
            if out:
                # Keep llm_busy_since active through TTS synthesis until BotStartedSpeakingFrame
                # so SilenceGuard never fires "are you still there?" while TTS is generating audio.
                self.state.llm_busy_since = time.time()
                sentences = [s.strip() for s in re.split(r"(?<=[.!?।])\s+", out.strip()) if s.strip()]
                for sent in (sentences or [out]):
                    await self.push_frame(LLMTextFrame(sent), FrameDirection.DOWNSTREAM)
                if getattr(self.state.step, "value", self.state.step) != "INTRODUCTION":
                    self.state.intro_completed = True
                    self.state.opening_speech_interrupted = False
                    self.state.intro_resumed_awaiting_completion = False
                elif not self.state.intro_completed:
                    # Track playout of the resumed introduction; only BotStoppedSpeakingFrame marks intro_completed=True
                    self.state.opening_speech_active = True
                    self.state.intro_started_at = 0.0
                    self.state.intro_resumed_awaiting_completion = True
            else:
                self.state.llm_busy_since = 0.0
            self._end_evt.set()
            await self.push_frame(frame, direction)
            return

        await self.push_frame(frame, direction)

    async def _finalize(self, full: str) -> Optional[str]:
        st = self.state
        if st.closing_spoken:
            return None  # closing line is spoken deterministically

        if self._tool_seen:
            if full.strip():
                pre = self.handler._answer_preface(full)
                if pre:
                    st.pending_preface = pre
                    logger.info(f"💬 Kept LLM answer to the caller's question as preface: {pre!r}")
                else:
                    logger.info(f"🔇 Dropped LLM text that came with a tool call: {full.strip()[:140]!r}")
            return None

        m = _INLINE_CALL_RE.search(full)
        if m or _TEXT_CALL_RE.match(full):
            start = m.start() if m else 0
            if m and m.group(0).startswith('"name"'):
                brace = full.rfind("{", 0, m.start())
                start = brace if brace >= 0 else m.start()
            recovered = await self.handler._recover_text_tool_call(full[start:])
            if not recovered:
                return None
            return self._log_and_prep(recovered)

        if not full.strip():
            return None
        cur_user_turn = (
            int(getattr(st, "turn_count", 0) or 0),
            (getattr(st, "last_user_text", "") or "").strip(),
        )
        same_user_turn = self._last_reply_user_turn is not None and self._last_reply_user_turn == cur_user_turn
        if (
            getattr(st.step, "value", st.step) == "INTRODUCTION"
            and getattr(st, "intro_question_spoken", False)
            and any(k in full.lower() for k in ("buyers and tenants", "buyers aur tenants"))
        ):
            if same_user_turn or getattr(st, "hook_spoken_at_turn", -1) == cur_user_turn[0]:
                logger.info("🔇 Dropped duplicate Dual-Demand Hook from LLM (already spoken for this turn)")
                return None
            short_reask = (
                "Just to confirm, are you looking to sell or rent out your property?"
                if getattr(st, "reply_lang", "en") == "en"
                else "Kya aap apni property sell ya rent karne ka plan kar rahe hain?"
            )
            logger.info("🔁 Replaced repeat Dual-Demand Hook with concise re-ask after caller turn")
            return self._log_and_prep(short_reask)
        if (
            getattr(st.step, "value", st.step) == "INTRODUCTION"
            and (getattr(st, "intro_queued", False) or getattr(st, "opening_speech_active", False) or getattr(st, "intro_completed", False))
            and any(k in full.lower() for k in ("calling about your property", "wali property ke baare mein", "this is kavitha", "main kavitha"))
            and (
                getattr(st, "intro_queued", False)
                or any(k in (getattr(st, "last_queued_llm_reply", "") or getattr(st, "last_bot_utterance", "") or "").lower() for k in ("calling about your property", "wali property ke baare mein", "this is kavitha", "main kavitha"))
            )
        ):
            logger.info("🔇 Dropped duplicate intro from LLM (already spoken/queued)")
            return None
        prev_bot = re.sub(r"\W+", " ", (getattr(st, "last_bot_utterance", "") or "").lower()).strip()
        prev_queued = re.sub(r"\W+", " ", (getattr(st, "last_queued_llm_reply", "") or "").lower()).strip()
        cur_bot = re.sub(r"\W+", " ", full.lower()).strip()
        if same_user_turn and cur_bot and ((prev_bot and prev_bot == cur_bot) or (prev_queued and prev_queued == cur_bot)):
            logger.info("🔇 Dropped exact duplicate LLM response (same turn)")
            return None
        cur_words = set(cur_bot.split())
        if same_user_turn:
            for prev_ref in (prev_queued, prev_bot):
                prev_words = set(prev_ref.split())
                if len(cur_words) >= 5 and len(prev_words) >= 5:
                    overlap = len(cur_words & prev_words) / max(len(cur_words), len(prev_words))
                    if overlap >= 0.80:
                        logger.info(f"🔇 Dropped near-duplicate LLM response ({overlap:.0%} overlap, same turn)")
                        return None
        _apology_kws = ("did not quite catch", "didn't quite catch", "trouble understanding", "please repeat what you said", "please rephrase that")
        if any(k in full.lower() for k in _apology_kws) and any(k in prev_queued for k in ("did not quite catch", "didn t quite catch", "trouble understanding", "please repeat", "please rephrase")):
            logger.info("🔇 Dropped consecutive 'did not quite catch' apology")
            return None
        return self._log_and_prep(full)

    def _log_and_prep(self, text: str) -> Optional[str]:
        clean = _clean_leaks(text).strip()
        if not clean:
            return None
        q = extract_question(clean)
        if q:
            self.state.last_agent_question = q
        if getattr(self.state.step, "value", self.state.step) == "INTRODUCTION":
            low_clean = clean.lower()
            if any(k in low_clean for k in ("calling about your property", "wali property ke baare mein", "this is kavitha", "main kavitha")):
                self.state.intro_queued = True
            if any(
                k in low_clean for k in ("selling or renting", "sell or rent", "sell ya rent", "buyers and tenants", "buyers aur tenants")
            ):
                self.state.intro_question_spoken = True
                self.state.opening_speech_interrupted = False
                self.state.intro_completed = True
        self.state.last_bot_utterance = clean
        self.state.last_queued_llm_reply = clean
        self._last_reply_user_turn = (
            int(getattr(self.state, "turn_count", 0) or 0),
            (getattr(self.state, "last_user_text", "") or "").strip(),
        )
        # PlayoutTracker logs the actually played-out text after BotStoppedSpeakingFrame / InterruptionFrame.
        return prep_for_tts(clean)


_UNFINISHED_TAIL_WORDS = {
    "aur", "and", "ya", "or", "par", "but", "so", "toh", "matlab", "actually",
    "uh", "um", "umm", "hmm", "hm", "er", "around", "lagbhag", "karib",
    "और", "या", "पर", "लेकिन", "तो", "मतलब", "लगभग",
}


def _looks_unfinished(text: str) -> bool:
    """Return True when a caller utterance looks paused mid-thought (e.g. '2 BHK... aur...', '1 crore...')."""
    s = (text or "").strip()
    if not s:
        return False
    if s.endswith(("...", "…", ",", "-", "—")):
        return True
    words = [w.strip(".,?!;:-।॥\"'").lower() for w in s.split() if w.strip(".,?!;:-।॥\"'")]
    if not words:
        return False
    return words[-1] in _UNFINISHED_TAIL_WORDS


_ALWAYS_INTERRUPT_WORDS = {
    "wait", "stop", "hold", "ruko", "ruk", "thairo", "nahi", "nahin", "nhi", "no", "suno", "whatsapp",
    "arre", "are", "excuse",
    "रुको", "रुक", "ठहरो", "नहीं", "नही", "सुनो", "बंद", "अरे",
}
_ATTENTION_HELLO_WORDS = {"hello", "halo", "helo", "हेलो", "हैलो"}


class BackchannelAwareUserTurnStartStrategy(MinWordsUserTurnStartStrategy):
    """Requires >= min_words non-backchannel words (or an explicit stop/hold word) to interrupt the bot."""

    def __init__(
        self,
        *,
        min_words: int = 2,
        backchannel_window: float = 0.6,
        use_interim: bool = True,
        **kwargs,
    ):
        super().__init__(min_words=min_words, use_interim=use_interim, **kwargs)
        self._backchannel_window = backchannel_window
        self._bot_started_at = 0.0
        self._non_bc_words = 0
        self._vad_bargein_task: Optional[asyncio.Task] = None
        self._in_silence_check = False

    def _cancel_vad_bargein(self):
        if self._vad_bargein_task and not self._vad_bargein_task.done():
            self._vad_bargein_task.cancel()
        self._vad_bargein_task = None

    async def process_frame(self, frame: Frame):
        if isinstance(frame, UserStartedSpeakingFrame):
            if self._bot_speaking:
                self._cancel_vad_bargein()

                async def _sustained_vad_interrupt():
                    try:
                        await asyncio.sleep(0.35)
                        if self._bot_speaking:
                            logger.info("✋ Sustained VAD speech (0.35s) during bot speech -> interrupting")
                            await self.report_user_turn_started()
                    except asyncio.CancelledError:
                        pass

                self._vad_bargein_task = asyncio.create_task(_sustained_vad_interrupt())
        elif isinstance(frame, TTSTextFrame):
            t_low = (getattr(frame, "text", "") or "").lower()
            if "are you still there" in t_low or "kya aap line par hain" in t_low:
                self._in_silence_check = True
        elif isinstance(frame, UserStoppedSpeakingFrame):
            self._cancel_vad_bargein()
            self._non_bc_words = 0
        await super().process_frame(frame)

    async def _handle_bot_started_speaking(self, frame):
        self._bot_started_at = time.monotonic()
        self._non_bc_words = 0
        await super()._handle_bot_started_speaking(frame)

    async def _handle_bot_stopped_speaking(self, frame):
        self._cancel_vad_bargein()
        self._non_bc_words = 0
        self._in_silence_check = False
        await super()._handle_bot_stopped_speaking(frame)

    async def _handle_transcription(self, frame):
        if self._bot_speaking:
            from .agent import _is_neutral_utterance
            text = (getattr(frame, "text", "") or "").strip()
            if self._in_silence_check and text:
                # Caller is answering "Hello, are you still there?" — never swallow "Yes"/"Hello" as backchannel.
                self._cancel_vad_bargein()
                self._non_bc_words = 0
                await self.report_user_turn_started()
                return
            tokens = [w.strip(".,?!;:-।॥\"'").lower() for w in text.split() if w.strip(".,?!;:-।॥\"'")]
            if tokens and any(tok in _ALWAYS_INTERRUPT_WORDS for tok in tokens):
                logger.info(f"✋ Stop-word interruption: {text!r}")
                self._cancel_vad_bargein()
                self._non_bc_words = 0
                await self.report_user_turn_started()
                return
            # Saying "Hello" mid-pitch (after the initial pickup window) means the caller is trying to stop the bot.
            if tokens and all(tok in _ATTENTION_HELLO_WORDS for tok in tokens):
                if (time.monotonic() - self._bot_started_at) >= self._backchannel_window:
                    logger.info(f"✋ Attention-word interruption: {text!r}")
                    self._cancel_vad_bargein()
                    self._non_bc_words = 0
                    await self.report_user_turn_started()
                    return
                logger.info(f"🤫 Ignored pickup 'hello' in backchannel window: {text!r}")
                await self.trigger_reset_aggregation()
                return
            if _is_neutral_utterance(text):
                logger.info(f"🤫 Ignored backchannel during bot speech: {text!r}")
                await self.trigger_reset_aggregation()
                return
            if self._backchannel_window > 0 and (time.monotonic() - self._bot_started_at) < self._backchannel_window:
                if len(tokens) <= 2:
                    logger.info(f"🤫 Ignored short utterance in backchannel window: {text!r}")
                    await self.trigger_reset_aggregation()
                    return
            if tokens and len(tokens) < self._min_words:
                self._non_bc_words += len(tokens)
                if self._non_bc_words >= self._min_words:
                    logger.info(f"✋ Accumulated multi-frame interruption ({self._non_bc_words} words): {text!r}")
                    self._cancel_vad_bargein()
                    self._non_bc_words = 0
                    await self.report_user_turn_started()
                return
            self._cancel_vad_bargein()
            self._non_bc_words = 0
        await super()._handle_transcription(frame)


class TurnGate(FrameProcessor):
    """Place between context_aggregator.user() and the LLM.

    The user aggregator emits an LLMContextFrame when the caller's turn is complete (VAD + all STT segments merged).
    That is the equivalent of LiveKit's on_user_turn_completed, so the whole deterministic shortcut layer runs here.
    """

    def __init__(self, state: RealEstateState, handler: RealEstateTurnHandler, context, log_dialogue: Callable[[str, str], None]):
        super().__init__()
        self.state = state
        self.handler = handler
        self.context = context
        self.log_dialogue = log_dialogue
        self._seen_user_msgs = 0
        self._last_user_text = ""
        self._dropped_users = 0
        self._pending_turn_task: Optional[asyncio.Task] = None
        self._delayed_once_text: str = ""
        self.on_interrupt: Optional[Callable[[], Any]] = None

    def _cancel_pending_turn(self):
        if self._pending_turn_task and not self._pending_turn_task.done():
            self._pending_turn_task.cancel()
        self._pending_turn_task = None

    @staticmethod
    def _role_of(m) -> Optional[str]:
        return m.get("role") if isinstance(m, dict) else getattr(m, "role", None)

    def _count_users(self, msgs) -> int:
        return sum(1 for m in msgs if self._role_of(m) == "user")

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)

        # Live caller-activity tracking for the silence watchdog (a long answer must not trigger "are you there?").
        if isinstance(frame, UserStartedSpeakingFrame):
            logger.info("🎙️ VAD: User started speaking")
            self._cancel_pending_turn()
            self.state.user_speaking = True
            self.state.last_activity_time = time.time()
        elif isinstance(frame, InterruptionFrame):
            logger.info("⚡ InterruptionFrame received")
            self._cancel_pending_turn()
            self._last_user_text = ""
            if self.on_interrupt:
                self.on_interrupt()
            if not self.state.intro_completed and (
                self.state.opening_speech_active
                or getattr(self.state.step, "value", self.state.step) == "INTRODUCTION"
            ):
                self.state.opening_speech_active = False
                self.state.opening_speech_interrupted = True
                self.state.intro_queued = False
                self.state.intro_resumed_awaiting_completion = False
                elapsed = (
                    max(0.0, time.monotonic() - self.state.intro_started_at)
                    if self.state.intro_started_at > 0.0
                    else 0.0
                )
                self.state.mark_intro_elapsed(elapsed)
                if msgs := (
                    self.context.get_messages()
                    if hasattr(self.context, "get_messages")
                    else getattr(self.context, "messages", None)
                ):
                    if isinstance(msgs, list) and msgs and isinstance(msgs[0], dict) and msgs[0].get("role") == "system":
                        from .prompts import get_step_instructions
                        msgs[0]["content"] = get_step_instructions(self.state)
        elif isinstance(frame, TTSTextFrame):
            t_low = (getattr(frame, "text", "") or "").lower()
            if "are you still there" in t_low or "kya aap line par hain" in t_low:
                self._in_silence_check = True
        elif isinstance(frame, UserStoppedSpeakingFrame):
            logger.info("🔇 VAD: User stopped speaking")
            self.state.user_speaking = False
            self.state.last_activity_time = time.time()

        if (
            isinstance(frame, LLMContextFrame)
            and direction == FrameDirection.DOWNSTREAM
        ):
            msgs = frame.context.get_messages() if hasattr(frame.context, "get_messages") else frame.context.messages
            last = msgs[-1] if msgs else None
            role = last.get("role") if isinstance(last, dict) else getattr(last, "role", None)
            if role == "user":
                n_user = self._count_users(msgs) + self._dropped_users
                text = _message_text(last).strip()
                if not text:
                    return  # empty transcript: nothing to answer
                is_new_turn = n_user > self._seen_user_msgs
                is_updated_turn = (n_user == self._seen_user_msgs and text != self._last_user_text)
                if is_new_turn or is_updated_turn:  # a NEW or updated caller turn (including speculative frames)
                    if _looks_unfinished(text) and text != self._delayed_once_text and not self.state.closing_spoken:
                        from .config import UNFINISHED_TURN_GRACE_SECS
                        logger.info(f"⏳ Unfinished turn grace ({UNFINISHED_TURN_GRACE_SECS}s) for: {text!r}")
                        self._cancel_pending_turn()
                        self._delayed_once_text = text

                        async def _flush_delayed(f=frame, d=direction, t=text, nu=n_user):
                            try:
                                await asyncio.sleep(UNFINISHED_TURN_GRACE_SECS)
                                await self._dispatch_user_turn(f, d, t, nu)
                            except asyncio.CancelledError:
                                pass

                        self._pending_turn_task = asyncio.create_task(_flush_delayed())
                        return
                    self._cancel_pending_turn()
                    await self._dispatch_user_turn(frame, direction, text, n_user)
                    return
                logger.debug(f"🔇 Dropped duplicate LLMContextFrame for user turn #{n_user}: {text!r}")
                return
            self._trim_context()
            self.state.llm_busy_since = time.time()   # LLM is now working on this turn (cleared in LLMOutputGuard)

        await self.push_frame(frame, direction)

    _SAFE_SHORT_WORDS = frozenset({
        "yes", "no", "yeah", "yep", "nope", "ok", "okay", "sure", "hello", "hi", "hey",
        "haan", "haanji", "hanji", "ji", "nahi", "nhi", "sell", "sale", "rent", "lease",
        "stop", "wait", "ruko", "boliye", "bolo",
    })

    def _is_self_echo(self, text: str) -> bool:
        """Detect when the caller's speakerphone/PSTN line echoes Kavitha's own recent sentence back to STT."""
        user_norm = re.sub(r"[^\w\s\u0900-\u097F]+", " ", (text or "").lower()).strip()
        user_words = [w for w in user_norm.split() if w]
        if len(user_words) < 3:
            return False
        if all(w in self._SAFE_SHORT_WORDS for w in user_words):
            return False

        candidates: List[str] = []
        for attr in ("last_bot_utterance", "last_agent_question", "last_question_asked", "last_queued_llm_reply"):
            val = getattr(self.state, attr, None)
            if val:
                candidates.append(str(val))
        for turn in reversed(getattr(self.state, "transcript", [])[-6:]):
            if turn.get("role") in ("assistant", "agent") and turn.get("text"):
                candidates.append(str(turn["text"]))

        user_set = set(user_words)
        for cand in candidates:
            bot_norm = re.sub(r"[^\w\s\u0900-\u097F]+", " ", cand.lower()).strip()
            if not bot_norm:
                continue
            if user_norm in bot_norm:
                return True
            bot_set = set(bot_norm.split())
            if bot_set and (len(user_set & bot_set) / len(user_set)) >= 0.70:
                return True
        return False

    async def _dispatch_user_turn(self, frame: Frame, direction: FrameDirection, text: str, n_user: int):
        self._seen_user_msgs = n_user
        self._last_user_text = text
        if self._is_self_echo(text):
            logger.info(f"🔇 Dropped acoustic self-echo from STT: {text!r}")
            return
        self.state.last_activity_time = time.time()
        self.log_dialogue("customer", text)
        try:
            handled = await self.handler.handle_turn(text)
        except Exception as e:  # never let a bug in a shortcut kill the call
            logger.error(f"Turn handler crashed, falling back to LLM: {e}", exc_info=True)
            handled = False
        if handled:
            logger.info("🛑 Turn handled deterministically -> LLM skipped")
            return
        if getattr(self.state.step, "value", self.state.step) == "INTRODUCTION":
            msgs = self.context.get_messages() if hasattr(self.context, "get_messages") else getattr(self.context, "messages", None)
            if isinstance(msgs, list) and msgs and isinstance(msgs[0], dict) and msgs[0].get("role") == "system":
                from .prompts import get_step_instructions
                msgs[0]["content"] = get_step_instructions(self.state)
        self._trim_context()
        self.state.llm_busy_since = time.time()
        await self.push_frame(frame, direction)

    def _trim_context(self):
        """Cap history sent to the LLM (fewer prompt tokens -> lower TTFT). Keeps the system prompt and never starts
        the kept window in the middle of a tool_call/tool pair."""
        if CHAT_CTX_MAX_ITEMS <= 0:
            return
        msgs = list(self.context.get_messages())
        if len(msgs) <= CHAT_CTX_MAX_ITEMS + 1:
            return
        system = msgs[:1] if msgs and msgs[0].get("role") == "system" else []
        rest = msgs[len(system):][-CHAT_CTX_MAX_ITEMS:]
        while rest and rest[0].get("role") != "user":
            rest.pop(0)
        if rest:
            new_msgs = system + rest
            self._dropped_users += max(0, self._count_users(msgs) - self._count_users(new_msgs))
            self.context.set_messages(new_msgs)


# ──────────────────────────────────────────────────────────────────────────────
# Session adapter (what tools.py / agent.py call)
# ──────────────────────────────────────────────────────────────────────────────
class PipecatSession:
    """Plays the role of both `agent` and `agent.session` for RealEstateTools / RealEstateTurnHandler."""

    def __init__(
        self,
        state: RealEstateState,
        tools: RealEstateTools,
        context,
        injector: SpeechInjector,
        tracker: PlayoutTracker,
        log_dialogue: Callable[[str, str], None],
        tts_provider: str = "sarvam",
    ):
        self.state = state
        self.tools = tools
        self.context = context
        self.injector = injector
        self.tracker = tracker
        self.log_dialogue = log_dialogue
        self.tts_provider = tts_provider
        self.guard: Optional[LLMOutputGuard] = None
        self.task = None  # PipelineTask, set by worker
        self._current_tool_names: set = set()
        self._speak_q: "asyncio.Queue[Optional[Frame]]" = asyncio.Queue()
        self._speaker_task: Optional[asyncio.Task] = None
        self._turn_epoch: int = 0

    def cancel_pending_speech(self):
        """Invalidate in-flight fast-reply closures and flush queued TTS frames on interruption."""
        self._turn_epoch += 1
        while not self._speak_q.empty():
            try:
                self._speak_q.get_nowait()
            except asyncio.QueueEmpty:
                break

    # tools.py reads `self.agent.session`
    @property
    def session(self):
        return self

    # ── lifecycle ──
    def start(self):
        if self._speaker_task is None:
            self._speaker_task = asyncio.create_task(self._speaker_loop())

    async def close(self):
        if self._speaker_task:
            self._speaker_task.cancel()
            try:
                await self._speaker_task
            except (asyncio.CancelledError, Exception):
                pass
            self._speaker_task = None

    async def _speaker_loop(self):
        """Single consumer keeps spoken lines in the order they were requested."""
        while True:
            frame = await self._speak_q.get()
            try:
                await self.injector.inject(frame)
            except Exception as e:
                logger.warning(f"speech injection failed: {e}")

    # ── agent API used by tools.py / agent.py ──
    async def update_instructions(self, text: str):
        msgs = list(self.context.get_messages())
        if msgs and msgs[0].get("role") == "system":
            msgs[0] = {"role": "system", "content": text}
        else:
            msgs.insert(0, {"role": "system", "content": text})
        self.context.set_messages(msgs)

    async def update_tools(self, tool_methods: List[Callable]):
        schemas = [schema_for_tool(t) for t in tool_methods]
        self._current_tool_names = {s.name for s in schemas}
        # An empty list means "no tools" (CLOSING step) -> prevents hallucinated tool calls.
        self.context.set_tools(ToolsSchema(standard_tools=schemas) if schemas else ToolsSchema(standard_tools=[]))

    def say(self, text: str, audio=None, allow_interruptions: bool = True) -> SpeechHandle:
        """Queue a line for TTS sentence-by-sentence so playout & interruption truncation stay accurate."""
        spoken = prep_for_tts(text)
        handle = SpeechHandle(self.tracker, spoken)
        if spoken:
            sentences = [s.strip() for s in re.split(r"(?<=[.!?।])\s+", spoken.strip()) if s.strip()]
            for sent in (sentences or [spoken]):
                frame = TTSSpeakFrame(sent)
                if not allow_interruptions:
                    frame.interruptible = False  # closing line: a "haan haan" backchannel must not cut it off
                self._speak_q.put_nowait(frame)
        return handle

    async def interrupt(self):
        if self.task:
            await self.task.queue_frame(InterruptionFrame())

    # ── language ──
    def set_reply_language(self, lang: str):
        asyncio.create_task(self._apply_language(lang))

    async def _apply_language(self, lang: str):
        from tts_factory import build_language_update_frame

        frame = build_language_update_frame(self.tts_provider, lang, TTS_SPEAKER_EN, TTS_SPEAKER_HI)
        if not frame:
            return
        try:
            await self.injector.inject(frame)
            logger.info(f"🌐 TTS ({self.tts_provider}) switched to {lang}")
        except Exception as e:
            logger.warning(f"TTS language switch failed: {e}")

    # ── tool dispatch (registered on the LLM service for every tool name) ──
    def register_tools_on(self, llm_service, all_tool_methods: List[Callable]):
        for fn in all_tool_methods:
            llm_service.register_function(fn.__name__, self._dispatch)

    async def _dispatch(self, params: FunctionCallParams):
        name = params.function_name
        st = self.state
        fn = getattr(self.tools, name, None)
        args = dict(params.arguments or {})

        if fn is None or (self._current_tool_names and name not in self._current_tool_names):
            logger.warning(f"Tool '{name}' is not available at step {st.step.value}")
            await params.result_callback(
                f"Tool {name} is not available now. Continue the conversation without it.",
                properties=FunctionCallResultProperties(run_llm=True),
            )
            return

        sig = inspect.signature(fn)
        accepts_kwargs = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values())
        kwargs = args if accepts_kwargs else {k: v for k, v in args.items() if k in sig.parameters}
        epoch = self._turn_epoch
        logger.info(f"🔧 Tool call: {name}({kwargs})")
        try:
            result = await fn(**kwargs)
        except Exception as e:
            logger.error(f"Tool {name} failed: {e}", exc_info=True)
            result = "The tool failed. Re-ask the current open question in simple words."

        # Wait for the LLM's own text of this generation to be classified (preface vs. drop).
        if self.guard:
            await self.guard.wait_end()

        if st.closing_spoken:
            # The closing line was already queued by the tool itself; the LLM must stay silent.
            await params.result_callback(result, properties=FunctionCallResultProperties(run_llm=False))
            return

        reply, st.direct_reply = st.direct_reply, None
        if reply:
            pre, st.pending_preface = st.pending_preface, None
            if pre:
                reply = f"{pre} {reply}"
            logger.info(f"⚡ FAST_REPLY (2nd LLM call skipped): '{reply}'")

            async def _speak_after_context_update(text=reply, expected_epoch=epoch):
                if expected_epoch != self._turn_epoch or self.state.user_speaking:
                    logger.info(f"🔇 Dropped stale fast reply (interrupted/user speaking): '{text}'")
                    return
                self.state.last_queued_llm_reply = text
                self.say(text)

            await params.result_callback(
                result,
                properties=FunctionCallResultProperties(run_llm=False, on_context_updated=_speak_after_context_update),
            )
            return

        # No canonical line -> let the LLM phrase the answer from the tool result.
        await params.result_callback(result)