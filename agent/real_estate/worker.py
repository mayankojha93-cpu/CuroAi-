import asyncio
import re
import statistics
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Any, Dict, List, Optional

import aiohttp
import requests

from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.audio.vad.vad_analyzer import VADParams
from pipecat.frames.frames import EndFrame
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.runner import PipelineRunner
from pipecat.pipeline.task import PipelineParams, PipelineTask
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import LLMContextAggregatorPair
from pipecat.processors.audio.vad_processor import VADProcessor
from pipecat.services.groq.llm import GroqLLMService
from pipecat.services.openrouter.llm import OpenRouterLLMService
from pipecat.services.sarvam.tts import SarvamHttpTTSService
from pipecat.services.soniox.stt import SonioxContextObject, SonioxSTTService
from pipecat.processors.aggregators.llm_response_universal import LLMUserAggregatorParams
from pipecat.transcriptions.language import Language
from pipecat.transports.base_transport import BaseTransport
from pipecat.turns.user_start import VADUserTurnStartStrategy
from pipecat.turns.user_stop import SpeechTimeoutUserTurnStopStrategy
from pipecat.turns.user_turn_strategies import UserTurnStrategies

from .audio_recorder import CallRecorder
from .agent import (  # noqa: F401  (re-exported helpers used by the disposition logic below)
    _DIRECT_NOT_INTERESTED,
    _HUMAN_CALLBACK_RE,
    _STRONG_VM_RE,
    _clean_leaks,
    _is_bare_refusal,
    RealEstateTurnHandler,
)
from .config import (
    AGENT_PERSONA_NAME,
    BACKCHANNEL_IGNORE_WINDOW,
    BACKEND_URL,
    DEFAULT_LANGUAGE,
    ENABLE_NOISE_CANCELLATION,
    GROQ_API_KEY,
    GROQ_MODEL,
    INTERNAL_SECRET,
    LLM_FALLBACK,
    LLM_MAX_TOKENS,
    LLM_MODEL,
    LLM_PROVIDER,
    MAX_CALL_SECONDS,
    MAX_CALL_EXTENSION_SECONDS,
    MAX_SILENCE_PROMPTS,
    OPENROUTER_API_KEY,
    OPENROUTER_PROVIDER_ORDER,
    OPENROUTER_PROVIDER_SORT,
    PIPELINE_IN_SAMPLE_RATE,
    PIPELINE_OUT_SAMPLE_RATE,
    RECORD_CALLS,
    SARVAM_API_KEY,
    SILENCE_HANGUP_SECONDS,
    SILENCE_PROMPT_SECONDS,
    SONIOX_API_KEY,
    SONIOX_MODEL,
    STT_LANGUAGE,
    TTS_MODEL,
    TTS_PACE,
    TTS_SAMPLE_RATE,
    TTS_SPEAKER_EN,
    TTS_SPEAKER_HI,
    TTS_TEMPERATURE,
    USER_SPEECH_TIMEOUT,
    VAD_CONFIDENCE,
    VAD_MIN_SILENCE,
    logger,
)
from .pipecat_adapter import (
    BackchannelAwareUserTurnStartStrategy,
    LLMOutputGuard,
    PipecatSession,
    PlayoutTracker,
    SpeechInjector,
    TurnGate,
    schema_for_tool,
)
from .prompts import _owner_call_name, get_step_instructions
from .state import RealEstateState, RealEstateStep, SilenceGuard
from .tools import RealEstateTools, explicit_refusal

_UUID_RE = re.compile(
    r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
    re.IGNORECASE,
)

# Backend reporting must NEVER block the audio event loop (the old code did a blocking requests.post(timeout=2)
# on every turn, which froze the whole pipeline for up to 2 s each time). One worker keeps turns in order.
_backend_pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="re-backend")


# ── Helpers ────────────────────────────────────────────────────────────────────
def _resolve_call_id(ctx=None, metadata: Optional[dict] = None) -> str:
    """callId from metadata or fallback room name."""
    metadata = metadata or {}
    cid = str(metadata.get("callId") or metadata.get("call_id") or "").strip()
    if cid:
        return cid
    if ctx:
        names = []
        for getter in (
            lambda: getattr(getattr(ctx, "room", None), "name", None),
            lambda: getattr(getattr(getattr(ctx, "job", None), "room", None), "name", None),
        ):
            try:
                n = getter()
                if n:
                    names.append(n)
            except Exception:
                pass
        for n in names:
            m = _UUID_RE.search(n)
            if m:
                return m.group(0)
            if n.startswith("re-call-"):
                return n[8:]
            if n.startswith("call-"):
                return n[5:]
    return ""


def _build_greeting(state: RealEstateState) -> str:
    """Builds the opening greeting line according to customer name, property records, and language."""
    loc = state.initial_property_location
    name_call = _owner_call_name(state)
    salutation_en = f"Hello {name_call} ji" if name_call != "Sir" else "Hello Sir"
    salutation_hi = f"Hello {name_call} ji" if name_call != "Sir" else "Hello Sir"
    if loc:
        clean_loc = loc.split(";")[0].strip()
        raw_parts = [p.strip() for p in clean_loc.split(",") if p.strip()]
        parts = list(dict.fromkeys(raw_parts))
        if len(parts) >= 2:
            has_sub = any(kw in parts[1].lower() for kw in ("sector", "sec", "phase", "block", "pocket", "plot", "flat", "unit"))
            spoken_loc = f"{parts[1]}, {parts[0]}" if has_sub else f"{parts[0]}, {parts[1]}"
        else:
            spoken_loc = parts[0] if parts else clean_loc
        return (
            (
                f"Hi {name_call} ji, this is {AGENT_PERSONA_NAME}, calling about your property in {spoken_loc}."
                if name_call != "Sir"
                else f"Hi Sir, this is {AGENT_PERSONA_NAME}, calling about your property in {spoken_loc}."
            )
            if state.reply_lang == "en"
            else f"Hi {name_call} ji, main {AGENT_PERSONA_NAME} bol rahi hoon, aapki {spoken_loc} wali property ke baare mein call kiya tha."
            if name_call != "Sir"
            else f"Hi Sir, main {AGENT_PERSONA_NAME} bol rahi hoon, aapki {spoken_loc} wali property ke baare mein call kiya tha."
        )
    return (
        f"{salutation_en}, {AGENT_PERSONA_NAME} this side from My Estate Finder."
        if state.reply_lang == "en"
        else f"{salutation_hi}, main {AGENT_PERSONA_NAME} baat kar rahi hoon My Estate Finder se."
    )


def _apply_ivr_disposition(state: RealEstateState):
    """IVR / voicemail was detected and no human took over."""
    if (
        getattr(state, "ivr_detected", False)
        or state.final_disposition == "Voicemail or IVR Detected"
        or (state.agent_summary and ("carrier announcement" in state.agent_summary.lower() or "ivr" in state.agent_summary.lower() or "voicemail" in state.agent_summary.lower()))
    ):
        state.final_disposition = "Voicemail or IVR Detected"
        state.agent_summary = state.agent_summary or "Carrier announcement / voicemail / IVR detected; no human answered"


def _apply_disconnect_disposition(state: RealEstateState):
    if (
        getattr(state, "ivr_detected", False)
        or state.final_disposition == "Voicemail or IVR Detected"
    ):
        _apply_ivr_disposition(state)
        return

    is_answered = getattr(state, "answered_at", None) is not None or getattr(state, "callee_connected", False)
    has_customer_speech = any(t.get("role") in ("customer", "user") for t in state.transcript)

    if not is_answered and not has_customer_speech:
        state.final_disposition = "Not Connected (No Answer)"
        state.agent_summary = state.agent_summary or "Call unanswered by recipient within timeout period"
        return

    state.callee_connected = True
    details_captured = []
    if state.unit_number and state.unit_number != "Standalone":
        details_captured.append(f"unit {state.unit_number}")
    if state.floor_number and state.floor_number != "Ground":
        details_captured.append(f"floor {state.floor_number}")
    if state.bhk_config:
        details_captured.append(state.bhk_config)
    if state.commercial_type:
        details_captured.append(state.commercial_type)
    if state.approx_area_sqft:
        details_captured.append(f"{state.approx_area_sqft} sq ft")
    if state.furnishing_status:
        details_captured.append(state.furnishing_status)
    if state.expected_sale_price:
        details_captured.append(f"price {state.expected_sale_price}")
    if state.expected_monthly_rent:
        details_captured.append(f"rent {state.expected_monthly_rent}")

    if state.final_disposition in (
        "Abruptly Disconnected Call",
        "Not Connected (No Answer)",
        "Interested (Disconnected)",
        "Partial Details Captured (Disconnected)",
    ):
        callee_asked_valuation = getattr(state, "valuation_requested", False)
        advisor_mentioned = False
        is_already_interested = (state.is_interested is True) or (state.intent in ("sale", "sell", "rent", "lease"))

        caller_refused = False
        for turn in state.transcript:
            t_text = (turn.get("text") or "").strip()
            if not t_text:
                continue
            if turn.get("role") in ("assistant", "agent"):
                t_low = t_text.lower()
                if (
                    "samajh gayi, koi baat nahi" in t_low
                    or "samajh gayi, koi baat nahi" in t_low
                    or "understood sir, no problem at all" in t_low
                    or "understood, no problem at all" in t_low
                ):
                    caller_refused = True
                    break
                continue
            if turn.get("role") in ("customer", "user"):
                if is_already_interested:
                    if _DIRECT_NOT_INTERESTED.search(t_text):
                        caller_refused = True
                        break
                else:
                    if explicit_refusal(t_text) or _is_bare_refusal(t_text) or _DIRECT_NOT_INTERESTED.search(t_text):
                        caller_refused = True
                        break

        if caller_refused and not (details_captured and len(details_captured) >= 3):
            state.is_interested = False
            state.final_disposition = "Not Interested"
            state.agent_summary = "Customer not interested in selling or renting property"
            return

        is_interested = bool(state.is_interested) or (state.intent in ("sale", "sell", "rent", "lease"))

        if is_interested:
            state.final_disposition = "Hot Intent Confirmed"
            desc_parts = []
            if state.intent:
                desc_parts.append(f"to {state.intent}")
            if details_captured:
                desc_parts.append(", ".join(details_captured[:4]))
            summary_desc = " | ".join(desc_parts) if desc_parts else "owner stated sell/rent intent"
            state.agent_summary = f"Owner confirmed sell/rent intent ({summary_desc})"
        elif details_captured or callee_asked_valuation or advisor_mentioned:
            state.final_disposition = "Engaged Intent Unclear"
            summary_desc = ", ".join(details_captured[:4]) if details_captured else "asked price/valuation"
            state.agent_summary = f"Owner engaged ({summary_desc}) without stating sell or rent; queued for follow-up"
        else:
            state.final_disposition = "Abruptly Disconnected Call"
            if not has_customer_speech:
                state.agent_summary = state.agent_summary or "Customer answered the call but hung up during introduction"
            else:
                state.agent_summary = state.agent_summary or "Customer hung up abruptly during the call"


def post_re_outcome_sync(state: RealEstateState) -> bool:
    if not state.call_id:
        logger.error("post_re_outcome_sync: call_id is empty, nothing can be saved")
        return False

    url = f"{BACKEND_URL}/internal/real-estate/calls/{state.call_id}/outcome"
    headers = {
        "X-Internal-Secret": INTERNAL_SECRET,
        "Content-Type": "application/json",
    }
    has_customer = any(t.get("role") in ("customer", "user") for t in state.transcript)

    if getattr(state, "answered_at", None):
        duration = max(1, int(time.time() - state.answered_at))
    elif has_customer or getattr(state, "callee_connected", False):
        duration = max(1, int(time.time() - state.start_time))
    else:
        duration = 0

    category_val = state.category or "residential"
    bhk_val = state.bhk_config
    comm_val = state.commercial_type

    median_ms = int(statistics.median(state.latency_samples) * 1000) if state.latency_samples else None

    if getattr(state, "ivr_detected", False):
        _apply_ivr_disposition(state)

    payload = {
        "lead_id": state.lead_id,
        "final_disposition": state.final_disposition,
        "is_interested": state.is_interested,
        "owner_name_confirmed": state.owner_name_confirmed or state.owner_name,
        "category": category_val,
        "intent": state.intent,
        "project_or_society": state.project_or_society,
        "sector_or_location": state.sector_or_location,
        "unit_number": state.unit_number,
        "floor_number": state.floor_number,
        "bhk_config": bhk_val,
        "commercial_type": comm_val,
        "approx_area_sqft": state.approx_area_sqft,
        "furnishing_status": state.furnishing_status,
        "expected_sale_price": state.expected_sale_price,
        "expected_monthly_rent": state.expected_monthly_rent,
        "is_currently_leased": state.is_currently_leased,
        "current_rent_received": state.current_rent_received,
        "immediate_occupancy": state.immediate_occupancy,
        "agent_summary": state.agent_summary,
        "transcript": state.transcript,
        "duration_seconds": duration,
        "median_latency_ms": median_ms,
        "language": state.reply_lang,
        "initial_language": state.initial_language,
        "language_switched": state.language_switched,
        "failure_reason": (state.agent_summary or "Dialing timeout: callee did not answer within timeout period") if duration == 0 else None,
        "recording_url": getattr(state, "recording_url", None),
    }

    logger.info(f"📤 Posting RE outcome to {url} (call={state.call_id}, duration={duration}s, disp={state.final_disposition})")
    for attempt in range(1, 6):
        try:
            res = requests.post(url, json=payload, headers=headers, timeout=8.0)
            if res.status_code in (200, 201):
                logger.info(f"✅ Real estate outcome saved for call {state.call_id} (Disp: {state.final_disposition})")
                return True
            logger.error(f"❌ Outcome POST attempt {attempt} -> HTTP {res.status_code}: {res.text[:200]}")
            if res.status_code in (400, 401, 403) or (res.status_code == 404 and attempt >= 3):
                break
        except Exception as e:
            logger.error(f"❌ Exception posting RE outcome (attempt {attempt}): {e}")
        time.sleep(min(4.0, 1.0 * attempt))
    return False


# ── Service factories ─────────────────────────────────────────────────────────
def _stt_languages() -> List[Language]:
    langs: List[Language] = []
    for code in (STT_LANGUAGE or "hi,en").replace(" ", "").split(","):
        try:
            langs.append(Language(code.split("-")[0].lower()))
        except ValueError:
            logger.warning(f"Unknown STT language hint '{code}' ignored")
    return langs or [Language.HI, Language.EN]


def _build_llm_services() -> list:
    """Groq (fast LPU endpoint) first when keyed, OpenRouter as fallback / sole provider."""
    services = []
    provider = LLM_PROVIDER
    use_groq = bool(GROQ_API_KEY) and provider in ("auto", "groq")
    use_or = bool(OPENROUTER_API_KEY) and (provider in ("auto", "openrouter") or (use_groq and LLM_FALLBACK))

    if use_groq:
        services.append(
            GroqLLMService(
                api_key=GROQ_API_KEY,
                settings=GroqLLMService.Settings(model=GROQ_MODEL, temperature=0.05, max_tokens=LLM_MAX_TOKENS),
            )
        )
    if use_or:
        is_lpu_model = any(k in LLM_MODEL.lower() for k in ("llama", "mistral", "mixtral", "qwen"))
        if OPENROUTER_PROVIDER_ORDER and is_lpu_model:
            prov: Any = {"order": OPENROUTER_PROVIDER_ORDER, "allow_fallbacks": True}
        elif OPENROUTER_PROVIDER_SORT and OPENROUTER_PROVIDER_SORT.lower() != "none":
            prov = {"sort": OPENROUTER_PROVIDER_SORT}
        else:
            prov = None
        or_kwargs: Dict[str, Any] = dict(model=LLM_MODEL, temperature=0.05, max_tokens=LLM_MAX_TOKENS)
        if prov:
            or_kwargs["provider"] = prov
        services.append(
            OpenRouterLLMService(api_key=OPENROUTER_API_KEY, settings=OpenRouterLLMService.Settings(**or_kwargs))
        )
    if not services:
        raise RuntimeError("No LLM configured: set GROQ_API_KEY and/or OPENROUTER_API_KEY")
    if not LLM_FALLBACK:
        services = services[:1]
    return services


def _wrap_llm(services: list):
    """One service -> use it directly. Several -> ServiceSwitcher with automatic failover."""
    if len(services) == 1:
        return services[0]
    from pipecat.pipeline.service_switcher import ServiceSwitcher, ServiceSwitcherStrategyFailover

    return ServiceSwitcher(services=services, strategy_type=ServiceSwitcherStrategyFailover)


from tts_factory import build_tts_service, extract_tts_provider


def _build_tts(session: aiohttp.ClientSession, lang: str, tts_provider: str = "sarvam"):
    return build_tts_service(
        tts_provider,
        session,
        lang=lang,
        speaker_en=TTS_SPEAKER_EN,
        speaker_hi=TTS_SPEAKER_HI,
        model=TTS_MODEL,
        sample_rate=TTS_SAMPLE_RATE,
        pace=TTS_PACE,
        temperature=TTS_TEMPERATURE,
    )


# ── Pipecat Real Estate Pipeline ─────────────────────────────────────────────
def _build_soniox_context(state: RealEstateState) -> SonioxContextObject:
    """Provide Indian real-estate domain terms to Soniox to avoid mis-transcriptions like 'Tribute credit'."""
    terms = [
        "semi-furnished",
        "fully furnished",
        "unfurnished",
        "bare shell",
        "warm shell",
        "BHK",
        "2 BHK",
        "3 BHK",
        "3.5 BHK",
        "4 BHK",
        "penthouse",
        "duplex",
        "super area",
        "square feet",
        "gaj",
        "ground floor",
        "first floor",
        "top floor",
        "lakh",
        "lakhs",
        "crore",
        "crores",
        "market rate",
        "leased",
        "rented",
        "vacant",
        "My Estate Finder",
        "Kavitha",
    ]
    if state.initial_property_location:
        terms.append(state.initial_property_location)
    if state.owner_name:
        terms.append(state.owner_name)
    return SonioxContextObject(
        text="Indian real estate property qualification phone call in English and Hindi.",
        terms=terms,
    )


async def run_real_estate_pipeline(
    transport: BaseTransport,
    call_id: Optional[str] = None,
    phone: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
):
    """Safety wrapper: whatever goes wrong while the pipeline is being BUILT or run (bad API key, service init
    error, ...), the outcome (disposition, transcript so far, duration, recording) is still posted to the backend.
    Before this, an exception before runner.run() skipped _finish_call(), the backend never got an outcome and
    showed its own default ("Completed" + "Abruptly Disconnected Call", no duration / recording / transcript)."""
    holder: Dict[str, Any] = {}
    try:
        await _run_real_estate_pipeline(transport, call_id, phone, metadata, holder)
    except Exception as e:
        logger.error(f"Real-estate pipeline failed for call {call_id}: {e}", exc_info=True)
        st = holder.get("state")
        if st is not None and not st.outcome_posted:
            # The stream was opened by Exotel, so the callee did pick up: don't report it as "No Answer".
            st.callee_connected = True
            st.agent_summary = st.agent_summary or f"System error during call ({type(e).__name__}: {str(e)[:120]})"
            await asyncio.shield(_finish_call(st, holder.get("recorder")))
        raise


async def _run_real_estate_pipeline(
    transport: BaseTransport,
    call_id: Optional[str],
    phone: Optional[str],
    metadata: Optional[Dict[str, Any]],
    holder: Dict[str, Any],
):
    metadata = metadata or {}
    resolved_call_id = call_id or _resolve_call_id(metadata=metadata)
    resolved_phone = phone or metadata.get("phone", "")
    owner_name = metadata.get("customerName") or metadata.get("ownerName", "")
    raw_loc = (metadata.get("propertyLocation") or metadata.get("address") or metadata.get("location") or metadata.get("customerAddress") or "").strip()
    raw_category = (metadata.get("category") or metadata.get("propertyCategory") or "").strip()

    if not raw_category or raw_category.lower() in ("none", "null", "undefined", ""):
        raw_category = "residential"

    clean_owner = (owner_name or "").strip()
    if not clean_owner or clean_owner.lower() in ("property owner", "test subscriber", "test customer", "none", "null", "undefined", "customer"):
        owner_name = None
    else:
        owner_name = clean_owner

    raw_pref = (metadata.get("preferredLanguage") or metadata.get("language") or DEFAULT_LANGUAGE).strip().lower()
    preferred_language = "hi" if raw_pref in ("hi", "hindi", "hi-in", "hinglish") else "en"
    lead_id = metadata.get("leadId")
    direction = metadata.get("direction", "outbound")
    property_location = None if not raw_loc or raw_loc.lower() in ("none", "null", "undefined", "n/a") else raw_loc

    state = RealEstateState(
        call_id=resolved_call_id,
        lead_id=lead_id,
        owner_name=owner_name,
        phone=resolved_phone,
        preferred_language=preferred_language,
        direction=direction,
        property_location=property_location,
        category=raw_category,
    )

    # Real-time transcript reporting. Fire-and-forget on a worker thread: never blocks the audio loop.
    def _post_turn(role: str, text: str, ts: str):
        try:
            requests.post(
                f"{BACKEND_URL}/internal/real-estate/calls/{resolved_call_id}/turn",
                headers={"X-Internal-Secret": INTERNAL_SECRET},
                json={"role": role, "text": text, "timestamp": ts},
                timeout=3.0,
            )
        except Exception as ex:
            logger.debug(f"Incremental turn save note: {ex}")

    def log_dialogue(role: str, text: str):
        clean = (text or "").strip()
        if not clean:
            return
        is_agent = role in ("assistant", "agent")
        clean = _clean_leaks(clean).strip() if is_agent else clean
        if not clean:
            return
        now_str = datetime.now().strftime("%H:%M:%S")
        prefix = f"[{now_str}] 🤖 [Agent ({AGENT_PERSONA_NAME})]:" if is_agent else f"[{now_str}] 🗣️ [Customer]:"
        logger.info(f"{prefix} {clean}")
        state.add_transcript("assistant" if is_agent else "customer", clean)
        if resolved_call_id:
            _backend_pool.submit(_post_turn, "assistant" if is_agent else "customer", clean, datetime.now().isoformat())

    def _post_state(payload: dict):
        if not resolved_call_id:
            return
        try:
            requests.post(
                f"{BACKEND_URL}/internal/real-estate/calls/{resolved_call_id}/state",
                json=payload,
                headers={"x-internal-secret": INTERNAL_SECRET},
                timeout=3.0,
            )
        except Exception as ex:
            logger.debug(f"Incremental state sync note: {ex}")

    def sync_state():
        if not resolved_call_id:
            return
        missing = state.get_missing_fields()
        pending_q = (missing[0]["question_en"] if state.reply_lang == "en" else missing[0]["question_hi"]) if missing else state.last_agent_question
        payload = {
            "step": state.step.value,
            "is_interested": state.is_interested,
            "pending_question": pending_q,
            "category": state.category,
            "intent": state.intent,
            "project_or_society": state.project_or_society,
            "sector_or_location": state.sector_or_location,
            "unit_number": state.unit_number,
            "floor_number": state.floor_number,
            "bhk_config": state.bhk_config,
            "commercial_type": state.commercial_type,
            "approx_area_sqft": state.approx_area_sqft,
            "furnishing_status": state.furnishing_status,
            "expected_sale_price": state.expected_sale_price,
            "expected_monthly_rent": state.expected_monthly_rent,
            "is_currently_leased": state.is_currently_leased,
            "current_rent_received": state.current_rent_received,
            "immediate_occupancy": state.immediate_occupancy,
        }
        _backend_pool.submit(_post_state, payload)

    tools = RealEstateTools(state, None, None)
    tools.log_dialogue_func = log_dialogue
    tools.sync_state_func = sync_state
    holder["state"] = state

    recorder: Optional[CallRecorder] = None
    if RECORD_CALLS and resolved_call_id:
        recorder = CallRecorder(resolved_call_id, sample_rate=PIPELINE_IN_SAMPLE_RATE)
    holder["recorder"] = recorder

    async with aiohttp.ClientSession() as aiohttp_session:
        vad = VADProcessor(
            vad_analyzer=SileroVADAnalyzer(
                params=VADParams(stop_secs=VAD_MIN_SILENCE, confidence=VAD_CONFIDENCE)
            )
        )
        stt = SonioxSTTService(
            api_key=SONIOX_API_KEY,
            settings=SonioxSTTService.Settings(
                model=SONIOX_MODEL,
                language_hints=_stt_languages(),
                enable_language_identification=True,
                context=_build_soniox_context(state),
            ),
        )
        llm_services = _build_llm_services()
        llm = _wrap_llm(llm_services)
        tts_provider = extract_tts_provider(metadata)
        logger.info(f"🔊 Using TTS provider: {tts_provider}")
        tts = _build_tts(aiohttp_session, state.reply_lang, tts_provider)

        # System prompt + tools for the FIRST step. Both are refreshed by PipecatSession on every step change.
        context = LLMContext(messages=[{"role": "system", "content": get_step_instructions(state)}])
        # Explicit end-of-turn: Pipecat's DEFAULT is the Smart-Turn v3 ONNX model, which the Dockerfile never
        # pre-downloaded and which adds its own latency. A plain "VAD silence + short timeout" rule is predictable
        # and tuned by USER_SPEECH_TIMEOUT (VAD_MIN_SILENCE + this = time from caller's last word to our reply start).
        user_agg, assistant_agg = LLMContextAggregatorPair(
            context,
            user_params=LLMUserAggregatorParams(
                user_turn_strategies=UserTurnStrategies(
                    start=[
                        VADUserTurnStartStrategy(enable_interruptions=False),
                        BackchannelAwareUserTurnStartStrategy(
                            min_words=2,
                            backchannel_window=BACKCHANNEL_IGNORE_WINDOW,
                            use_interim=True,
                        ),
                    ],
                    stop=[SpeechTimeoutUserTurnStopStrategy(user_speech_timeout=USER_SPEECH_TIMEOUT)],
                ),
            ),
        )

        injector = SpeechInjector()

        async def _on_intro_completed():
            if state.closing_spoken or state.hangup_started or state.user_speaking:
                return
            if getattr(state.step, "value", state.step) != "INTRODUCTION":
                return
            if getattr(state, "intro_question_spoken", False) or getattr(state, "llm_busy_since", 0.0) > 0.0:
                return
            prop_word = "property" if (getattr(state, "category", None) or "").lower() == "commercial" else "flat"
            loc = state.initial_property_location
            if loc:
                clean_loc = loc.split(";")[0].strip()
                raw_parts = [p.strip() for p in clean_loc.split(",") if p.strip()]
                parts = list(dict.fromkeys(raw_parts))
                if len(parts) >= 2:
                    has_sub = any(kw in parts[1].lower() for kw in ("sector", "sec", "phase", "block", "pocket", "plot", "flat", "unit"))
                    spoken_loc = f"{parts[1]}, {parts[0]}" if has_sub else f"{parts[0]}, {parts[1]}"
                else:
                    spoken_loc = parts[0] if parts else clean_loc
                q = (
                    f"We at My Estate Finder currently have buyers and tenants looking for properties in {spoken_loc}. Just wanted to check, would you be open to selling or renting out your {prop_word} if you received a good offer?"
                    if state.reply_lang == "en"
                    else f"Humare paas My Estate Finder par abhi {spoken_loc} mein buyers aur tenants dono hain. Bas ye jaan na tha, agar aapko achha offer mile, toh kya aap apna {prop_word} sell ya rent par dene ke liye open hain?"
                )
            else:
                q = (
                    f"We at My Estate Finder currently have buyers and tenants looking for properties in your area. Just wanted to check, would you be open to selling or renting out your {prop_word} if you received a good offer?"
                    if state.reply_lang == "en"
                    else f"Humare paas My Estate Finder par abhi aapke area mein buyers aur tenants dono hain. Bas ye jaan na tha, agar aapko achha offer mile, toh kya aap apna {prop_word} sell ya rent par dene ke liye open hain?"
                )
            state.intro_question_spoken = True
            state.hook_spoken_at_turn = int(getattr(state, "turn_count", 0) or 0)
            state.last_question_asked = q
            state.last_agent_question = q
            await session.update_instructions(get_step_instructions(state))
            session.say(q, allow_interruptions=True)

        tracker = PlayoutTracker(state, on_intro_completed=_on_intro_completed, context=context, log_dialogue=log_dialogue)
        session = PipecatSession(state, tools, context, injector, tracker, log_dialogue, tts_provider=tts_provider)
        tools.agent = session                       # tools.py: update_instructions / update_tools / .session.say
        handler = RealEstateTurnHandler(state, tools, session)
        handler.on_language_change = session.set_reply_language
        gate = TurnGate(state, handler, context, log_dialogue)
        guard = LLMOutputGuard(state, handler, log_dialogue)
        gate.on_interrupt = session.cancel_pending_speech
        guard.on_interrupt = session.cancel_pending_speech
        session.guard = guard

        # Register EVERY tool on every LLM service (the per-step subset is what the LLM is shown; _dispatch also
        # rejects a tool that is not allowed at the current step).
        all_tools = [
            tools.customer_interested, tools.not_interested_in_this_location, tools.has_other_property,
            tools.set_new_property_location, tools.confirm_owner_name, tools.set_category_and_intent,
            tools.confirm_share_details_now, tools.save_property_details, tools.customer_does_not_know,
            tools.finish_property_intake, tools.mark_not_interested, tools.schedule_callback,
            tools.book_advisor_handoff, tools.request_whatsapp_info, tools.suppress_contact_dnc,
            tools.mark_wrong_number,
        ]
        for svc in llm_services:
            session.register_tools_on(svc, all_tools)
        await session.update_tools(tools.tools_for_step(state.step))

        t_in = transport.input()
        if ENABLE_NOISE_CANCELLATION and hasattr(t_in, "_params") and getattr(t_in._params, "audio_in_filter", None) is None:
            try:
                from pipecat.audio.filters.rnnoise_filter import RNNoiseFilter
                t_in._params.audio_in_filter = RNNoiseFilter()
                logger.info("🛡️ RNNoise noise suppression enabled on RealEstate input transport")
            except Exception as exc:
                logger.warning(f"RNNoiseFilter unavailable: {exc}")

        error_monitor = None
        try:
            from provider_alerts import ProviderErrorMonitor
            error_monitor = ProviderErrorMonitor(BACKEND_URL, INTERNAL_SECRET)
        except Exception as exc:
            logger.debug(f"ProviderErrorMonitor unavailable: {exc}")

        processors = [
            t_in,
            *([error_monitor] if error_monitor else []),
            vad,
            stt,
            user_agg,
            gate,
            llm,
            guard,
            injector,
            tts,
            transport.output(),
        ]
        if recorder:
            processors.append(recorder.processor)
        processors += [tracker, assistant_agg]

        task = PipelineTask(
            Pipeline(processors),
            params=PipelineParams(
                audio_in_sample_rate=PIPELINE_IN_SAMPLE_RATE,
                audio_out_sample_rate=PIPELINE_OUT_SAMPLE_RATE,
                allow_interruptions=True,
            ),
        )
        session.task = task

        async def _hangup():
            if state.hangup_started:
                return
            state.hangup_started = True
            logger.info("📞 Hanging up (EndFrame queued).")
            await task.queue_frame(EndFrame())

        tools.hangup_func = _hangup

        @transport.event_handler("on_client_disconnected")
        async def _on_disconnect(_transport, _ws):
            logger.info("🔌 Caller side closed the stream -> cancelling pipeline")
            state.hangup_started = True
            await task.cancel()

        greeting = _build_greeting(state)
        state.intro_sentences = [s.strip() for s in re.split(r"(?<=[.!?।])\s+", greeting.strip()) if s.strip()]

        @task.event_handler("on_pipeline_started")
        async def _on_started(_task, _frame):
            session.start()
            state.callee_connected = True
            state.opening_speech_active = True
            state.intro_completed = False
            state.intro_resumed_awaiting_completion = False
            state.intro_spoken_count = 0
            state.intro_started_at = 0.0
            state.answered_at = time.time()
            state.last_activity_time = time.time()
            # PlayoutTracker records greeting to transcript & context once actually played out.
            session.say(greeting, allow_interruptions=True)

        # ── watchdogs ──
        async def _max_duration_watchdog():
            try:
                await asyncio.sleep(MAX_CALL_SECONDS)
                if state.closing_spoken or state.hangup_started:
                    return
                # Intake almost finished: give it one short extension instead of cutting off the last question.
                try:
                    _left = len(state.get_missing_fields())
                    _in_intake = state.step.value in ("RESIDENTIAL_SALE", "RESIDENTIAL_LEASE", "COMMERCIAL_SALE", "COMMERCIAL_LEASE")
                except Exception:
                    _left, _in_intake = 99, False
                if _in_intake and 0 < _left <= 3 and MAX_CALL_EXTENSION_SECONDS > 0:
                    logger.info(f"⏰ [Watchdog] {_left} field(s) left at the limit -> extending by {MAX_CALL_EXTENSION_SECONDS}s")
                    await asyncio.sleep(MAX_CALL_EXTENSION_SECONDS)
                    if state.closing_spoken or state.hangup_started:
                        return
                # Never cut the caller / agent off mid-sentence: wait (max 10s) for the line to go quiet.
                _w = 0.0
                while tracker.speaking and _w < 10.0:
                    await asyncio.sleep(0.5)
                    _w += 0.5
                logger.info(f"⏰ [Watchdog] Call {state.call_id} reached {MAX_CALL_SECONDS}s limit -> closing.")
                tools._speak_closing_and_hangup()
            except asyncio.CancelledError:
                pass

        async def _silence_watchdog():
            """Dead-air handling. Policy lives in state.SilenceGuard (unit-tested): counter resets when the caller
            responds, and it stays quiet while anyone is speaking or the LLM is still working on a turn."""
            silence = SilenceGuard(SILENCE_PROMPT_SECONDS, MAX_SILENCE_PROMPTS, hangup_seconds=SILENCE_HANGUP_SECONDS)
            try:
                while True:
                    await asyncio.sleep(1.0)
                    if state.closing_spoken or state.hangup_started:
                        continue
                    action = silence.tick(
                        time.time(),
                        bot_speaking=tracker.speaking,
                        hold_until=state.hold_until,                 # caller asked us to wait ("ek minute")
                        caller_activity_at=state.last_activity_time,
                        agent_speech_end_at=state.last_agent_speech_end,
                        answered_at=state.answered_at or 0.0,
                        user_speaking=getattr(state, "user_speaking", False),
                        llm_busy_since=getattr(state, "llm_busy_since", 0.0),
                    )
                    if action is None:
                        continue
                    state.silence_count = silence.prompts
                    if action == "hangup":
                        logger.info("🔇 No response after repeated prompts -> ending call")
                        await _hangup()
                        return
                    en = state.reply_lang == "en"
                    if silence.prompts == 1:
                        line = "Hello, are you still there?" if en else "Hello, kya aap line par hain?"
                    else:
                        line = ("If this is a bad time, I can call you back later." if en
                                else "Agar abhi busy hain toh main baad mein call kar sakti hoon.")
                    # PlayoutTracker logs the line to transcript once it plays out.
                    session.say(line)
            except asyncio.CancelledError:
                pass

        watchdogs = [asyncio.create_task(_max_duration_watchdog()), asyncio.create_task(_silence_watchdog())]

        runner = PipelineRunner(handle_sigint=False)
        try:
            logger.info(f"▶️ Running Pipecat Real Estate Pipeline for call {state.call_id}...")
            logger.info(
                f"⚙️ Audio/VAD config: vad_min_silence={VAD_MIN_SILENCE}s, "
                f"user_speech_timeout={USER_SPEECH_TIMEOUT}s, vad_confidence={VAD_CONFIDENCE}, "
                f"rnnoise={ENABLE_NOISE_CANCELLATION}"
            )
            await runner.run(task)
        finally:
            for w in watchdogs:
                w.cancel()
            await session.close()
            # Everything below must finish even if this coroutine is being cancelled.
            await asyncio.shield(_finish_call(state, recorder))

    logger.info(f"🏁 Finished call {state.call_id}. Disposition: {state.final_disposition}")


_UNRESOLVED_DISPOSITIONS = (
    "Abruptly Disconnected Call",
    "Not Connected (No Answer)",
    "Interested (Disconnected)",
    "Partial Details Captured (Disconnected)",
)

_ALLOWED_LLM_DISPOSITIONS = {
    "Hot Intent Confirmed",
    "Engaged Intent Unclear",
    "Callback Requested",
    "Not Interested",
    "Wrong Number",
    "Do Not Call",
    "WhatsApp Info Requested",
    "Abruptly Disconnected Call",
}


async def _classify_disconnect_with_llm(state: RealEstateState) -> bool:
    """When a call disconnects (e.g., user hung up) before a closing tool ran, ask the LLM to classify the transcript."""
    has_customer_speech = any(t.get("role") in ("customer", "user") and (t.get("text") or "").strip() for t in state.transcript)
    if not has_customer_speech:
        return False

    transcript_lines = []
    for t in state.transcript[-20:]:
        role = "Agent" if t.get("role") in ("assistant", "agent") else "Customer"
        txt = (t.get("text") or "").strip()
        if txt:
            transcript_lines.append(f"{role}: {txt}")
    if not transcript_lines:
        return False

    captured = {
        k: getattr(state, k, None)
        for k in ("intent", "category", "unit_number", "floor_number", "bhk_config", "commercial_type",
                  "approx_area_sqft", "furnishing_status", "expected_sale_price", "expected_monthly_rent")
        if getattr(state, k, None) not in (None, "")
    }
    prompt = (
        "Classify the final call disposition from this real estate call transcript where the call ended/disconnected.\n"
        "Allowed dispositions:\n"
        "- Hot Intent Confirmed: ONLY if the owner explicitly said sell or rent in their own words (or confirmed Yes/No on sell/rent intent) or completed intake. NEVER use this if the caller only said 'Hello', 'Got it', 'Okay', or 'Yes'.\n"
        "- Engaged Intent Unclear: ONLY if the CALLER/OWNER clearly engaged (asked a price/valuation/market-rate question, asked for an advisor, or gave clear property details like BHK/area/floor/price) without stating sell or rent. NEVER use this for bare greetings, background noise, or garbled/unclear speech.\n"
        "- Callback Requested: Owner was busy or asked to call back later.\n"
        "- Not Interested: Customer refused, said they don't want to sell/rent, already sold/rented, or have no property.\n"
        "- Wrong Number: Wrong person or wrong number.\n"
        "- Do Not Call: Customer asked not to call again / remove number.\n"
        "- WhatsApp Info Requested: Customer asked for details on WhatsApp.\n"
        "- Abruptly Disconnected Call: Caller hung up early or only said a bare greeting (like 'Hello') before expressing clear interest, property details, valuation question, refusal, or callback.\n\n"
        f"Captured slots: {captured}\n"
        "Transcript:\n" + "\n".join(transcript_lines) + "\n\n"
        'Return strict JSON: {"disposition": "...", "is_interested": true|false|null, "summary": "1 short sentence"}'
    )

    endpoints = []
    if GROQ_API_KEY:
        endpoints.append(("https://api.groq.com/openai/v1/chat/completions", GROQ_API_KEY, GROQ_MODEL))
    if OPENROUTER_API_KEY:
        endpoints.append(("https://openrouter.ai/api/v1/chat/completions", OPENROUTER_API_KEY, LLM_MODEL))

    import json as _json
    for url, key, model in endpoints:
        try:
            async with aiohttp.ClientSession() as http:
                async with http.post(
                    url,
                    headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                    json={
                        "model": model,
                        "messages": [{"role": "user", "content": prompt}],
                        "temperature": 0.0,
                        "max_tokens": 120,
                        "response_format": {"type": "json_object"},
                    },
                    timeout=aiohttp.ClientTimeout(total=4.0),
                ) as resp:
                    if resp.status != 200:
                        continue
                    body = await resp.json()
                    content = body["choices"][0]["message"]["content"]
                    parsed = _json.loads(content)
                    disp = str(parsed.get("disposition", "")).strip()
                    cust_text = " ".join(
                        (t.get("text") or "").lower()
                        for t in state.transcript
                        if t.get("role") in ("customer", "user")
                    )
                    if disp == "Hot Intent Confirmed" and not captured and not state.intent:
                        _intent_kw = (
                            "sell", "sale", "rent", "lease", "bech", "kiray", "bhada", "bhaada",
                            "बेच", "किरा", "लीज", "रेंट",
                        )
                        if explicit_refusal(cust_text) or _is_bare_refusal(cust_text) or _DIRECT_NOT_INTERESTED.search(cust_text):
                            logger.info("🛡️ Overriding false Hot Intent Confirmed (caller refused) -> Not Interested")
                            disp = "Not Interested"
                            parsed["is_interested"] = False
                        elif not state.is_interested and not any(kw in cust_text for kw in _intent_kw):
                            logger.info("🛡️ Overriding false Hot Intent Confirmed (no sell/rent intent or captured slots) -> Abruptly Disconnected Call")
                            disp = "Abruptly Disconnected Call"
                    if disp == "Engaged Intent Unclear" and not captured and not getattr(state, "valuation_requested", False):
                        if explicit_refusal(cust_text) or _is_bare_refusal(cust_text) or _DIRECT_NOT_INTERESTED.search(cust_text):
                            logger.info("🛡️ Overriding false Engaged Intent Unclear (caller refused/already sold) -> Not Interested")
                            disp = "Not Interested"
                            parsed["is_interested"] = False
                        else:
                            _engaged_kw = (
                                "price", "rate", "value", "valuation", "worth", "bhk", "sqft", "sq ft",
                                "gaj", "marla", "yard", "floor", "unit", "flat", "plot", "shop", "office",
                                "advisor", "human", "agent", "kitna", "kitne", "kimat", "keemat", "daam",
                                "bhaav", "bhav", "crore", "lakh", "lac", "furnished", "unfurnished", "rent", "sell",
                            )
                            if not any(kw in cust_text for kw in _engaged_kw):
                                logger.info("🛡️ Overriding false Engaged Intent Unclear (no captured slots or engagement keywords) -> Abruptly Disconnected Call")
                                disp = "Abruptly Disconnected Call"
                    if disp == "Abruptly Disconnected Call" and captured:
                        if state.is_interested or (state.intent or "").lower() in ("sale", "sell", "rent", "lease"):
                            logger.info(f"🛡️ Overriding false Abruptly Disconnected Call (captured={list(captured.keys())}) -> Hot Intent Confirmed")
                            disp = "Hot Intent Confirmed"
                            parsed["is_interested"] = True
                        else:
                            logger.info(f"🛡️ Overriding false Abruptly Disconnected Call (captured={list(captured.keys())}) -> Engaged Intent Unclear")
                            disp = "Engaged Intent Unclear"
                    if disp in _ALLOWED_LLM_DISPOSITIONS:
                        state.final_disposition = disp
                        if parsed.get("is_interested") in (True, False):
                            state.is_interested = parsed["is_interested"]
                        if parsed.get("summary"):
                            state.agent_summary = str(parsed["summary"]).strip()
                        logger.info(f"🧠 Post-call LLM classified disconnect -> {disp} ({state.agent_summary})")
                        return True
        except Exception as e:
            logger.warning(f"Post-call LLM disposition fallback failed ({url}): {e}")
    return False


async def _finish_call(state: RealEstateState, recorder: Optional[CallRecorder]):
    """Recording first (so the URL goes into the outcome), then disposition + outcome POST (off the event loop)."""
    if recorder:
        try:
            state.recording_url = await recorder.finalize()
        except Exception as e:
            logger.warning(f"Recording finalize failed: {e}")
    already_confirmed_intent = (state.is_interested is True) or (
        (state.intent or "").lower() in ("sale", "sell", "rent", "lease")
    )
    if (
        not getattr(state, "ivr_detected", False)
        and state.final_disposition in _UNRESOLVED_DISPOSITIONS
        and not already_confirmed_intent
    ):
        classified = await _classify_disconnect_with_llm(state)
        if not classified:
            _apply_disconnect_disposition(state)
    else:
        _apply_disconnect_disposition(state)
    if state.outcome_posted:
        return
    state.outcome_posted = True
    await asyncio.to_thread(post_re_outcome_sync, state)


# Compatibility alias
entrypoint = run_real_estate_pipeline