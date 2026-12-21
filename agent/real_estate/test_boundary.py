"""Regex-vs-LLM boundary tests (pure Python, no network, no audio, no LLM calls).
Run from the project root:  python -m pytest <path-to-this-folder>/test_boundary.py -q"""
import os
os.environ.setdefault("INTERNAL_SECRET", "test")   # config.py only logs a warning without it

# Place this file in the SAME folder as agent.py / tools.py / fastpath.py (the folder with __init__.py),
# so these relative imports resolve with no package name to configure.
from . import agent as A
from . import tools as T
from . import fastpath as F

# ---- 1. Hard refusals: regex may close the call without the LLM ------------------------------------
HARD = ["not interested", "nahi bechna", "no thanks", "nahi chahiye", "already sold", "bech diya",
        "Usko beche hue 5 saal ho gaye", "Arre baba maine bola na usko beche hue 5 saal ho gaye",
        "mujhe interest nahi hai", "call kaat do"]
# ---- 2. Soft refusals: NEVER closed by regex, the LLM must offer a callback ------------------------
SOFT = ["nothing", "nothing at the moment", "no plans", "no plans right now", "not right now",
        "not at the moment", "kuch nahi", "abhi kuch nahi", "abhi nahi", "abhi koi plan nahi"]

def test_hard_refusals_still_deterministic():
    for t in HARD:
        # every hard refusal is recognised by at least one deterministic layer, and the tool guard accepts it
        assert A._CLEAR_REFUSAL_SHORT.match(t) or A._DIRECT_NOT_INTERESTED.search(t) or T.explicit_refusal(t), t
        assert T.explicit_refusal(t), t

def test_soft_refusals_go_to_llm():
    for t in SOFT:
        assert not A._CLEAR_REFUSAL_SHORT.match(t), ("short-refusal shortcut", t)
        assert not A._DIRECT_NOT_INTERESTED.search(t), ("direct-not-interested", t)
        assert not A._is_bare_refusal(t), ("bare refusal", t)
        assert not T.explicit_refusal(t), ("tools.explicit_refusal", t)
        assert A._is_soft_refusal(t), ("soft refusal detector", t)

def test_soft_detector_does_not_swallow_hard():
    for t in HARD:
        assert not A._is_soft_refusal(t), t

def test_bare_nahi_still_confirm_flow():
    assert A._is_bare_refusal("nahi")
    assert A._is_bare_refusal("no sir")

# ---- 3. fastpath: values only, any extra meaning -> None (LLM) -------------------------------------
def test_fastpath_values():
    assert F.extract("bhk_config", "3 BHK") == {"bhk_config": "3 BHK"}
    assert F.extract("approx_area", "1200 sq ft") == {"approx_area_sqft": 1200.0}
    assert F.extract("furnishing", "semi furnished") == {"furnishing_status": "semi-furnished"}
    assert F.extract("sale_price", "50 lakh") == {"expected_sale_price": "50 lakh"}
    assert F.extract("sale_price", "one crore") == {"expected_sale_price": "1 crore"}
    assert F.extract("sale_price", "two crore") == {"expected_sale_price": "2 crore"}
    assert F.extract("monthly_rent", "twenty thousand") == {"expected_monthly_rent": "20 thousand"}
    assert F.extract("monthly_rent", "twenty five thousand") == {"expected_monthly_rent": "25 thousand"}
    assert F.extract("bhk_config", "3 bed") == {"bhk_config": "3 BHK"}
    assert F.extract("unit_floor", "407 on 4th floor") == {"unit_number": "407", "floor_number": "4th"}
    assert F.extract("unit_floor", "second floor and third unit") == {"unit_number": "3", "floor_number": "2nd"}
    assert F.extract("unit_floor", "third unit second floor") == {"unit_number": "3", "floor_number": "2nd"}
    assert F.extract("unit_floor", "unit 3 and second floor") == {"unit_number": "3", "floor_number": "2nd"}
    assert F.extract("unit_floor", "3rd unit on 2nd floor") == {"unit_number": "3", "floor_number": "2nd"}
    assert F.extract("unit_floor", "flat 302 on 4th floor") == {"unit_number": "302", "floor_number": "4th"}

def test_fastpath_defers_to_llm():
    assert F.extract("furnishing", "furnished nahi hai") is None or F.extract("furnishing", "furnished nahi hai") == {"furnishing_status": "unfurnished"}
    assert F.extract("sale_price", "50 lakh se kam nahi dunga") is None
    assert F.extract("sale_price", "50 lakh se kam nahi dunga", allow_bare=False) is None
    assert F.extract("sale_price", "1 crore 20 lakh") is None
    assert F.extract("approx_area", "area pata nahi but 3 BHK hai") is None
    assert F.extract("approx_area", "2 bigha") is None
    assert F.extract("unit_floor", "flat 12 floor 3 but broker nahi chahiye") is None
    assert F.extract("bhk_config", "3 BHK hai lekin price kya milega") is None

def test_fastpath_no_bare_cross_field():
    assert F.extract("sale_price", "407", allow_bare=False) is None
    assert F.extract("monthly_rent", "1200", allow_bare=False) is None
    assert F.extract("bhk_config", "3", allow_bare=False) is None

# ---- 4. IVR long-turn: a long turn containing a question is a human, not a menu ---------------------
def test_ivr_long_turn_question_guard():
    assert A._ivr_long_turn_counts("press one for sales press two for support please stay on the line for the next available agent in the queue thank you for calling our office today we value your time")
    assert not A._ivr_long_turn_counts("this property was bought by my father long ago and now there is a dispute with the relatives about the registry so can you tell me what exactly is the process you follow?")


# ---- 5. AI / automotive disclosure: exact wording, mirrors the caller's word -------------------------
def test_ai_disclosure_wording_en():
    auto = "Yes, it is an automotive call and I'm an AI agent calling on behalf of My Estate Finder."
    ai = "Yes, I'm an AI agent calling on behalf of My Estate Finder."
    assert A.ai_disclosure_reply("Is this an automotive call?", "en") == auto
    assert A.ai_disclosure_reply("is this an automotive call", "en") == auto
    assert A.ai_disclosure_reply("Are you an AI agent?", "en") == ai
    assert A.ai_disclosure_reply("Are you a robot?", "en") == ai
    assert A.ai_disclosure_reply("Is this an automated call?", "en").startswith("Yes, it is an automated call")

def test_ai_disclosure_wording_hi():
    assert "automotive call hai" in A.ai_disclosure_reply("ye automotive call hai kya", "hi")
    assert "AI agent" in A.ai_disclosure_reply("kya aap ai ho", "hi")

def test_ai_questions_are_detected():
    for q in ["Is this an automotive call?", "Are you an AI agent?", "Are you an AI Agent", "is this an automated call",
              "are you a robot", "ye automotive call hai"]:
        assert A._asks_if_ai_or_automated(q), q
    for q in ["3 BHK", "nahi bechna", "price kitna milega"]:
        assert not A._asks_if_ai_or_automated(q), q

# ---- 6. Regression tests for the fixes ---------------------------------------------------------------
def test_refusing_brokers_is_not_refusing_the_call():
    for t in ["broker nahi chahiye", "flat 12 floor 3 but broker nahi chahiye", "no brokers please", "dalal nahi chahiye"]:
        assert not T.explicit_refusal(t), t
        assert not A._DIRECT_NOT_INTERESTED.search(t), t
    # a real refusal that also mentions brokers is still a refusal
    assert T.explicit_refusal("not interested, no brokers")
    assert T.explicit_refusal("nahi bechna, broker nahi chahiye")

def test_polite_not_at_all_is_not_a_refusal():
    assert not T.explicit_refusal("not at all")
    assert not T.explicit_refusal("not at all, go ahead")
    assert T.explicit_refusal("not at all interested")

def test_not_planning_right_now_is_soft():
    for t in ["not planning right now", "not selling at the moment", "not looking to sell right now", "not planning currently"]:
        assert not T.explicit_refusal(t), ("must not close the call", t)
        assert A._is_soft_refusal(t), ("must be offered a callback", t)
    # hard versions stay hard
    for t in ["not planning", "not selling", "not interested right now"]:
        assert T.explicit_refusal(t), t

def test_machine_announcements_with_human_words_are_caught():
    machine = [
        "The subscriber you are calling is not available, please try again later",
        "the number you have dialed is switched off",
        "jis vyakti se aap baat karna chahte hain woh abhi available nahi hai kripya baad mein try karein",
        "Please leave a message after the beep",
        "Hi, Manya, I assistant recording this call for the person you're trying to reach.",
        "Please say who you are and why you're calling.",
        "The person you're calling is busy now.",
        "I'll let them know you called.",
    ]
    for t in machine:
        assert A._MACHINE_ANNOUNCE_RE.search(t) or A._STRONG_VM_RE.search(t), t

def test_humans_are_not_flagged_as_voicemail():
    human = ["mera phone switched off tha isliye call nahi uthaya", "leave a message with my son", "please try later sir, I am busy",
             "my phone was not reachable yesterday", "main later baat karta hoon"]
    for t in human:
        assert not A._STRONG_VM_RE.search(t), ("strong-vm", t)
        assert not A._MACHINE_ANNOUNCE_RE.search(t), ("machine-announce", t)

# ---- 7. Silence policy -------------------------------------------------------------------------------
from .state import SilenceGuard

def _tick(g, now, **kw):
    base = dict(bot_speaking=False, hold_until=0.0, caller_activity_at=0.0, agent_speech_end_at=0.0, answered_at=0.0)
    base.update(kw)
    return g.tick(now, **base)

def test_silence_counter_resets_when_caller_answers():
    g = SilenceGuard(8, 3)
    assert _tick(g, 10) == "prompt" and g.prompts == 1
    assert _tick(g, 20) == "prompt" and g.prompts == 2
    # caller speaks at t=22 -> counter must restart, so 3 more pauses do NOT hang up
    assert _tick(g, 31, caller_activity_at=22) == "prompt" and g.prompts == 1
    assert _tick(g, 40, caller_activity_at=22) == "prompt" and g.prompts == 2
    assert _tick(g, 49, caller_activity_at=22) == "prompt" and g.prompts == 3

def test_silence_hangs_up_after_unanswered_prompts():
    g = SilenceGuard(8, 3)
    out = [_tick(g, t) for t in (10, 20, 30, 40)]
    assert out == ["prompt", "prompt", "prompt", "hangup"]

def test_silence_quiet_while_someone_is_busy():
    g = SilenceGuard(8, 3)
    assert _tick(g, 50, bot_speaking=True) is None
    assert _tick(g, 50, user_speaking=True, caller_activity_at=45) is None      # long caller answer
    assert _tick(g, 50, hold_until=90) is None                                  # "ek minute"
    assert _tick(g, 50, llm_busy_since=45) is None                              # LLM still generating
    assert _tick(g, 70, llm_busy_since=45) == "prompt"                          # ...but a hung LLM is capped
    assert _tick(SilenceGuard(8, 3), 100, user_speaking=True, caller_activity_at=10) == "prompt"  # stale flag ignored

# ---- 8. TurnGate must keep recognising NEW caller turns after the context is trimmed ------------------
class _Ctx:
    def __init__(self, msgs): self.msgs = msgs
    def get_messages(self): return list(self.msgs)
    def set_messages(self, m): self.msgs = list(m)

def test_turn_counter_survives_context_trim():
    try:
        import pytest
        pytest.importorskip("pipecat")
    except ImportError:
        pass
    from . import pipecat_adapter as PA
    gate = PA.TurnGate.__new__(PA.TurnGate)
    gate._seen_user_msgs = 0
    gate._dropped_users = 0
    gate.context = _Ctx([{"role": "system", "content": "s"}])
    PA.CHAT_CTX_MAX_ITEMS = 8
    new_turns = 0
    for i in range(30):
        gate.context.msgs.append({"role": "user", "content": f"u{i}"})
        msgs = gate.context.get_messages()
        n_user = gate._count_users(msgs) + gate._dropped_users
        if n_user > gate._seen_user_msgs:       # exact check TurnGate.process_frame performs
            gate._seen_user_msgs = n_user
            new_turns += 1
        gate._trim_context()
        gate.context.msgs.append({"role": "assistant", "content": "a"})
        gate.context.msgs.append({"role": "assistant", "content": "tool-call"})
        gate.context.msgs.append({"role": "tool", "content": "r"})
    assert new_turns == 30


# ---- 9. Backchannel strategy tests -------------------------------------------------------------------
def test_backchannel_strategy():
    import asyncio
    try:
        import pytest
        pytest.importorskip("pipecat")
    except ImportError:
        pass
    from pipecat.frames.frames import BotStartedSpeakingFrame, BotStoppedSpeakingFrame, TranscriptionFrame
    from . import pipecat_adapter as PA

    async def _run():
        strat = PA.BackchannelAwareUserTurnStartStrategy(min_words=2, backchannel_window=0.0, use_interim=True)
        started, reset = [], []
        strat.report_user_turn_started = lambda: asyncio.sleep(0, result=started.append(True))
        strat.trigger_reset_aggregation = lambda: asyncio.sleep(0, result=reset.append(True))

        await strat.process_frame(BotStartedSpeakingFrame())
        # Neutral backchannels are ignored
        await strat.process_frame(TranscriptionFrame(text="haan", user_id="u1", timestamp="0"))
        await strat.process_frame(TranscriptionFrame(text="okay", user_id="u1", timestamp="1"))
        assert len(started) == 0 and len(reset) == 2

        # 1-word stop words, mid-pitch "hello", & multi-word real speech interrupt
        await strat.process_frame(TranscriptionFrame(text="ruko", user_id="u1", timestamp="3"))
        await strat.process_frame(TranscriptionFrame(text="Hello", user_id="u1", timestamp="3b"))
        await strat.process_frame(TranscriptionFrame(text="Wait which property", user_id="u1", timestamp="4"))
        assert len(started) == 3

        # Inside backchannel_window, pickup "Hello" is still ignored so greeting isn't cut off
        strat_win = PA.BackchannelAwareUserTurnStartStrategy(min_words=2, backchannel_window=10.0, use_interim=True)
        w_started, w_reset = [], []
        strat_win.report_user_turn_started = lambda: asyncio.sleep(0, result=w_started.append(True))
        strat_win.trigger_reset_aggregation = lambda: asyncio.sleep(0, result=w_reset.append(True))
        await strat_win.process_frame(BotStartedSpeakingFrame())
        await strat_win.process_frame(TranscriptionFrame(text="Hello", user_id="u1", timestamp="4b"))
        assert len(w_started) == 0 and len(w_reset) == 1

        # When bot is silent, 1-word answers work
        await strat.process_frame(BotStoppedSpeakingFrame())
        await strat.process_frame(TranscriptionFrame(text="Yes", user_id="u1", timestamp="5"))
        assert len(started) == 4

    asyncio.run(_run())


def test_already_sold_closes_as_not_interested_without_whatsapp_offer():
    import asyncio
    from agent.real_estate import state as S, tools as T

    async def _run():
        st = S.RealEstateState()
        st.initial_property_location = "M3M Merlin"
        st.step = S.RealEstateStep.INTRODUCTION
        st.last_user_text = "I've already sold this."
        async def _noop(*args, **kwargs):
            return None

        tools = T.RealEstateTools(st, _noop, _noop)
        res = await tools.mark_not_interested(caller_words="I've already sold this.")
        assert st.final_disposition == "Not Interested"
        assert st.step == S.RealEstateStep.CLOSING
        assert st.whatsapp_offered is False
        assert "WhatsApp" not in res
        assert "Do NOT say anything else" in res

    asyncio.run(_run())


def test_already_leased_or_rented_out_closes_and_blocks_interest():
    import asyncio
    from agent.real_estate import state as S, tools as T

    phrases = [
        "No, lease/rent already done.",
        "I'm not... it has already been rented out.",
        "No, no, call is not required because the leasing is already done.",
        "It is already leased out.",
    ]

    async def _run():
        async def _noop(*args, **kwargs):
            return None

        for phrase in phrases:
            assert T.explicit_refusal(phrase) is True, phrase

            st = S.RealEstateState()
            st.initial_property_location = "M3M Skywalk"
            st.step = S.RealEstateStep.INTRODUCTION
            st.intro_completed = True
            st.intro_question_spoken = True
            st.last_user_text = phrase

            tools = T.RealEstateTools(st, _noop, _noop)
            bad = await tools.customer_interested(intent="rent")
            assert bad.startswith("REJECTED:"), f"{phrase}: {bad}"
            assert st.is_interested is not True

            res = await tools.mark_not_interested(caller_words=phrase)
            assert st.is_interested is False
            assert st.final_disposition == "Not Interested"
            assert st.step == S.RealEstateStep.CLOSING
            assert st.whatsapp_offered is False
            assert st.closing_spoken is True
            assert "Do NOT say anything else" in res

    asyncio.run(_run())


def test_bare_yes_at_intro_cannot_trigger_handoff_or_callback():
    import asyncio
    from agent.real_estate import state as S, tools as T

    async def _run():
        async def _noop(*args, **kwargs):
            return None

        for ack in ("Yes.", "Hello", "Haan ji"):
            st = S.RealEstateState()
            st.initial_property_location = "Palm Terraces"
            st.step = S.RealEstateStep.INTRODUCTION
            st.intro_completed = False
            st.last_user_text = ack

            tools = T.RealEstateTools(st, _noop, _noop)
            res_handoff = await tools.book_advisor_handoff(reason="caller said yes")
            assert res_handoff.startswith("REJECTED:"), res_handoff
            assert st.step == S.RealEstateStep.INTRODUCTION
            assert st.closing_spoken is False
            assert st.final_disposition != "Engaged Intent Unclear"

            res_cb = await tools.schedule_callback(preferred_day="Today")
            assert res_cb.startswith("REJECTED:"), res_cb
            assert st.step == S.RealEstateStep.INTRODUCTION
            assert st.closing_spoken is False

            res_int = await tools.customer_interested()
            assert res_int.startswith("REJECTED:"), res_int
            assert st.step == S.RealEstateStep.INTRODUCTION

    asyncio.run(_run())


def test_interrupted_dual_demand_hook_allows_retry():
    import asyncio
    from agent.real_estate import state as S, pipecat_adapter as PA

    hook = (
        "We have buyers and tenants looking in M Three M Merlin at My Estate Finder. "
        "Would you consider selling or renting your flat for a good offer?"
    )

    async def _run():
        st = S.RealEstateState()
        st.step = S.RealEstateStep.INTRODUCTION
        st.intro_completed = True

        guard = PA.LLMOutputGuard(st, handler=None, log_dialogue=lambda *_: None)
        tracker = PA.PlayoutTracker(st, context=None, log_dialogue=lambda *_: None)

        queued = await guard._finalize(hook)
        assert queued is not None
        assert st.intro_question_spoken is True

        tracker._spoken_chunks.append("We have buyers and ten")
        tracker._flush_spoken_turn(interrupted=True)
        assert st.intro_question_spoken is False

        retried = await guard._finalize(hook)
        assert retried is not None
        assert st.intro_question_spoken is True

    asyncio.run(_run())


def test_new_caller_turn_never_dropped_to_silence_on_repeat():
    import asyncio
    from agent.real_estate import state as S, pipecat_adapter as PA

    hook_hi = (
        "My Estate Finder par abhi Palm Drive ke liye buyers aur tenants hain. "
        "Achha offer mile toh kya aap flat sell ya rent par dena chahenge?"
    )

    async def _run():
        st = S.RealEstateState()
        st.step = S.RealEstateStep.INTRODUCTION
        st.intro_completed = True
        st.reply_lang = "hi"
        st.turn_count = 1
        st.last_user_text = "Hello?"

        guard = PA.LLMOutputGuard(st, handler=None, log_dialogue=lambda *_: None)

        first = await guard._finalize(hook_hi)
        assert first is not None

        # Same user turn duplicate -> still suppressed
        dup_same_turn = await guard._finalize(hook_hi)
        assert dup_same_turn is None

        # New caller turn -> must NOT drop to dead silence; shortens repeated hook instead
        st.turn_count = 2
        st.last_user_text = "Kya aap apna number de sakti hain?"
        second = await guard._finalize(hook_hi)
        assert second is not None
        assert "sell ya rent" in second.lower()

        # New caller turn repeating exact same reply -> allowed, not dropped to silence
        st.turn_count = 3
        st.last_user_text = "Jee haan, main sun rahi hoon."
        third = await guard._finalize(second)
        assert third is not None

    asyncio.run(_run())


def test_whatsapp_info_rejected_on_no_property_and_already_disposed_skips_whatsapp():
    import asyncio
    from agent.real_estate import state as S, tools as T

    async def _run():
        async def _noop(*args, **kwargs):
            return None

        # 1. Caller says "No, I don't have any property" -> request_whatsapp_info must reject
        st = S.RealEstateState()
        st.initial_property_location = "Emerald Hills"
        st.step = S.RealEstateStep.INTRODUCTION
        st.whatsapp_offered = True
        st.last_user_text = "No, I don't have any property."
        tools = T.RealEstateTools(st, _noop, _noop)
        rejected = await tools.request_whatsapp_info()
        assert rejected.startswith("REJECTED:"), rejected
        assert st.final_disposition != "WhatsApp Info Requested"
        assert st.closing_spoken is False

        # 2. Caller said "already disposed" earlier in recent context -> mark_not_interested skips WhatsApp offer
        st2 = S.RealEstateState()
        st2.initial_property_location = "Emerald Hills"
        st2.step = S.RealEstateStep.INTRODUCTION
        st2.add_transcript("user", "Emerald Hills I've already disposed off.")
        st2.add_transcript("user", "Yeah, okay.")
        st2.last_user_text = "Yeah, okay."
        tools2 = T.RealEstateTools(st2, _noop, _noop)
        res = await tools2.mark_not_interested(caller_words="already disposed")
        assert st2.final_disposition == "Not Interested"
        assert st2.step == S.RealEstateStep.CLOSING
        assert st2.whatsapp_offered is False
        assert "Do NOT say anything else" in res

        # 3. Caller explicitly says "Yes, send it" after WhatsApp offer -> succeeds
        st3 = S.RealEstateState()
        st3.initial_property_location = "Emerald Hills"
        st3.phone = "+919811112222"
        st3.step = S.RealEstateStep.INTRODUCTION
        st3.whatsapp_offered = True
        st3.last_user_text = "Yes, please send it."
        tools3 = T.RealEstateTools(st3, _noop, _noop)
        ok = await tools3.request_whatsapp_info()
        assert not ok.startswith("REJECTED:"), ok
        assert st3.final_disposition == "WhatsApp Info Requested"
        assert st3.closing_spoken is True

    asyncio.run(_run())


def test_schedule_callback_rejects_ambiguous_stt_like_9_minat():
    import asyncio
    from agent.real_estate import state as S, tools as T

    async def _run():
        async def _noop(*args, **kwargs):
            return None

        # 1. Garbled STT "9 minat." after Dual-Demand Hook -> must reject, not mark Callback Requested
        st = S.RealEstateState()
        st.initial_property_location = "Emerald Hills"
        st.step = S.RealEstateStep.INTRODUCTION
        st.intro_completed = True
        st.last_bot_utterance = "Would you be open to selling or renting out your flat if you received a good offer?"
        st.last_user_text = "9 minat."
        tools = T.RealEstateTools(st, _noop, _noop)
        rejected = await tools.schedule_callback(time_slot="9 minutes")
        assert rejected.startswith("REJECTED:"), rejected
        assert st.final_disposition != "Callback Requested"
        assert st.closing_spoken is False

        # 2. Real callback request -> succeeds
        st2 = S.RealEstateState()
        st2.step = S.RealEstateStep.INTRODUCTION
        st2.last_user_text = "Call me tomorrow at 5 PM."
        tools2 = T.RealEstateTools(st2, _noop, _noop)
        ok = await tools2.schedule_callback(preferred_day="Tomorrow", time_slot="5 PM")
        assert not ok.startswith("REJECTED:"), ok
        assert st2.final_disposition == "Callback Requested"

        # 3. Short reply after agent explicitly asked for callback time -> succeeds
        st3 = S.RealEstateState()
        st3.step = S.RealEstateStep.ASK_SHARE_DETAILS
        st3.last_bot_utterance = "What day and time would be convenient for me to call you back?"
        st3.last_user_text = "5"
        tools3 = T.RealEstateTools(st3, _noop, _noop)
        ok2 = await tools3.schedule_callback(time_slot="5")
        assert not ok2.startswith("REJECTED:"), ok2
        assert st3.final_disposition == "Callback Requested"

    asyncio.run(_run())


def test_hindi_ai_call_screener_and_repeat_loop_detected_as_ivr():
    import asyncio
    from agent.real_estate import agent as A, state as S, tools as T

    async def _run():
        async def _noop(*args, **kwargs):
            return None

        # 1. Hindi AI personal assistant / call screener -> dropped as Voicemail or IVR Detected
        st = S.RealEstateState()
        tools = T.RealEstateTools(st, _noop, _noop)
        ag = A.RealEstateTurnHandler(st, tools, session=None)
        try:
            await ag.on_user_turn_completed("मैं संतोष का पर्सनल असिस्टेंट हूँ। आप किस बारे में बात कर रही हैं?")
            assert False, "Expected StopResponse"
        except A.StopResponse:
            pass
        assert st.ivr_detected is True
        assert st.final_disposition == "Voicemail or IVR Detected"

        # 2. Looping bot phrase repeated 3 times (even if is_interested was set) -> dropped as IVR
        st2 = S.RealEstateState()
        st2.is_interested = True
        tools2 = T.RealEstateTools(st2, _noop, _noop)
        ag2 = A.RealEstateTurnHandler(st2, tools2, session=None)
        loop_line = "ये संतोष के लिए डिसाइड करना होगा। क्या आप कुछ और बताना चाहती हैं?"
        for _ in range(2):
            try:
                await ag2.on_user_turn_completed(loop_line)
            except Exception:
                pass
        try:
            await ag2.on_user_turn_completed(loop_line)
            assert False, "Expected StopResponse on 3rd repeat"
        except A.StopResponse:
            pass
        assert st2.ivr_detected is True
        assert st2.final_disposition == "Voicemail or IVR Detected"

    asyncio.run(_run())


def test_self_occupied_property_skips_sell_or_rent_reask():
    import asyncio
    from agent.real_estate import agent as A, state as S, tools as T

    async def _run():
        async def _noop(*args, **kwargs):
            return None

        spoken = []
        st = S.RealEstateState()
        st.step = S.RealEstateStep.INTRODUCTION
        tools = T.RealEstateTools(st, _noop, _noop)
        tools.log_dialogue_func = lambda role, msg: spoken.append((role, msg))
        ag = A.RealEstateTurnHandler(st, tools, session=None)

        try:
            await ag.on_user_turn_completed("No, no, I'm staying in this property.")
            assert False, "Expected StopResponse"
        except A.StopResponse:
            pass

        assert st.step == S.RealEstateStep.CHECK_OTHER_PROPERTY
        assert st.is_interested is not True
        assert len(spoken) == 1
        assert "other property" in spoken[0][1].lower()
        assert "sell or rent out your property" not in spoken[0][1].lower()

    asyncio.run(_run())


def test_alt_contact_multi_chunk_number_collection_and_close():
    import asyncio
    from agent.real_estate import agent as A, state as S, tools as T

    async def _run():
        async def _noop(*args, **kwargs):
            return None

        spoken = []
        st = S.RealEstateState()
        st.step = S.RealEstateStep.INTRODUCTION
        tools = T.RealEstateTools(st, _noop, _noop)
        tools.log_dialogue_func = lambda role, msg: spoken.append((role, msg))
        ag = A.RealEstateTurnHandler(st, tools, session=None)

        for turn in (
            "Yeah, you can talk regarding this with my husband, his name is Varun.",
            "I can share his number.",
            "9871",
            "99",
        ):
            try:
                await ag.on_user_turn_completed(turn)
                assert False, f"Expected StopResponse on {turn!r}"
            except A.StopResponse:
                pass

        assert st.collecting_alt_contact is True
        assert st.alt_contact_name == "Varun"
        assert st.alt_contact_digits == "987199"
        assert "4 digits" in spoken[-1][1]
        assert all("sell or rent" not in msg.lower() for _, msg in spoken)

        try:
            await ag.on_user_turn_completed("6756")
            assert False, "Expected StopResponse on final 4 digits"
        except A.StopResponse:
            pass

        assert st.step == S.RealEstateStep.CLOSING
        assert st.final_disposition == "Callback Requested"
        assert "Varun (+919871996756)" in (st.agent_summary or "")

    asyncio.run(_run())


def test_interrupted_intro_bare_hello_resumes_instantly_without_llm():
    import asyncio
    from agent.real_estate import agent as A, state as S, tools as T

    async def _run():
        async def _noop(*args, **kwargs):
            return None

        spoken = []
        st = S.RealEstateState(owner_name="Mukhtar")
        st.initial_property_location = "Marbella"
        st.step = S.RealEstateStep.INTRODUCTION
        st.intro_completed = False
        st.opening_speech_interrupted = True
        st.intro_sentences = ["Hi Mukhtar ji, this is Kavitha, calling about your property in Marbella."]
        st.intro_spoken_count = 0

        tools = T.RealEstateTools(st, _noop, _noop)
        tools.log_dialogue_func = lambda role, msg: spoken.append((role, msg))
        ag = A.RealEstateTurnHandler(st, tools, session=None)

        try:
            await ag.on_user_turn_completed("Hello?")
            assert False, "Expected StopResponse (0ms LLM skip)"
        except A.StopResponse:
            pass

        assert st.intro_resumed_awaiting_completion is True
        assert len(spoken) == 1
        assert "Kavitha" in spoken[0][1] and "Marbella" in spoken[0][1]

    asyncio.run(_run())


def test_confirmed_intent_disconnect_stays_hot_intent_confirmed():
    import asyncio
    from agent.real_estate import state as S, worker as W

    async def _run():
        st = S.RealEstateState(owner_name="Jogita")
        st.initial_property_location = "Palm Drive"
        st.is_interested = True
        st.intent = "lease"
        st.final_disposition = "Abruptly Disconnected Call"
        st.add_transcript("customer", "Depends on the offer. Lease.")
        st.add_transcript("assistant", "All right, would you like to share your property details with us right now?")
        st.add_transcript("customer", "No.")
        st.outcome_posted = True  # skip HTTP POST in unit test

        await W._finish_call(st, recorder=None)
        assert st.final_disposition == "Hot Intent Confirmed"

    asyncio.run(_run())


def test_self_echo_from_speakerphone_is_dropped_by_turn_gate():
    import asyncio
    from agent.real_estate import pipecat_adapter as PA, state as S

    async def _run():
        st = S.RealEstateState(owner_name="Mohit")
        initial_ts = st.last_activity_time
        st.last_bot_utterance = (
            "We have buyers and tenants looking in Palm Drive at My Estate Finder. "
            "Would you consider selling or renting your flat for a good offer?"
        )
        logged = []
        pushed = []

        class _DummyHandler:
            async def handle_turn(self, text):
                return False

        class _DummyCtx:
            def get_messages(self):
                return []

        gate = PA.TurnGate(st, _DummyHandler(), _DummyCtx(), lambda r, t: logged.append((r, t)))
        async def _fake_push(f, d=None):
            pushed.append(f)
        gate.push_frame = _fake_push

        # Echoed substrings of Kavitha's own voice must be dropped
        await gate._dispatch_user_turn(object(), None, "buyers and tenants looking in Palm Drive", 1)
        await gate._dispatch_user_turn(object(), None, "your flat for a good offer", 2)
        await gate._dispatch_user_turn(object(), None, "consider selling or renting your flat", 3)
        assert logged == []
        assert pushed == []
        assert st.last_activity_time == initial_ts

        # Genuine human replies must NOT be dropped
        await gate._dispatch_user_turn(object(), None, "Yes I want to sell", 4)
        assert len(logged) == 1 and logged[0][1] == "Yes I want to sell"
        assert len(pushed) == 1

    asyncio.run(_run())


def test_apple_call_screener_phrases_caught_even_if_is_interested_was_set():
    import asyncio
    from agent.real_estate import agent as A, state as S, tools as T

    async def _run():
        async def _noop(*args, **kwargs):
            return None

        for phrase in ("Hi, if you record your", "Thanks. Please stay on"):
            st = S.RealEstateState()
            st.is_interested = True
            tools = T.RealEstateTools(st, _noop, _noop)
            ag = A.RealEstateTurnHandler(st, tools, session=None)
            try:
                await ag.on_user_turn_completed(phrase)
                assert False, f"Expected StopResponse for {phrase!r}"
            except A.StopResponse:
                pass
            assert st.ivr_detected is True
            assert st.final_disposition == "Voicemail or IVR Detected"

    asyncio.run(_run())


def test_hinglish_already_sold_is_explicit_refusal_not_engaged():
    from agent.real_estate import tools as T
    assert T.explicit_refusal("Maine already sell kar diya. Thank you.") is True
    assert T.explicit_refusal("मैंने ऑलरेडी सेल कर दिया। थैंक यू।") is True


def test_captured_property_details_never_end_as_abruptly_disconnected():
    import asyncio
    from agent.real_estate import state as S, worker as W

    async def _run():
        # Case 1: Caller gave unit & floor without customer_interested() -> Engaged Intent Unclear (not Abruptly Disconnected)
        st = S.RealEstateState(owner_name="Neha")
        st.unit_number = "55"
        st.floor_number = "3"
        st.add_transcript("customer", "55 third floor")
        st.final_disposition = "Abruptly Disconnected Call"
        st.outcome_posted = True
        await W._finish_call(st, recorder=None)
        assert st.final_disposition == "Engaged Intent Unclear", st.final_disposition

        # Case 2: Caller said Yes (is_interested=True) and gave unit & floor -> Hot Intent Confirmed
        st2 = S.RealEstateState(owner_name="Neha")
        st2.is_interested = True
        st2.unit_number = "55"
        st2.floor_number = "3"
        st2.add_transcript("customer", "Yes 55 third floor")
        st2.final_disposition = "Abruptly Disconnected Call"
        st2.outcome_posted = True
        await W._finish_call(st2, recorder=None)
        assert st2.final_disposition == "Hot Intent Confirmed", st2.final_disposition

    asyncio.run(_run())


def test_clean_leaks_strips_bilingual_devanagari():
    raw = (
        "Yes, hi Narendra ji... I'm Kavitha calling from My Estate Finder, about your property in Signature Global Park. "
        "हैलो, हाँ जी नरेंद्र जी. मैं कविता, माय एस्टेट फाइंडर से बात कर रही हूँ, आपके सिग्नेचर ग्लोबल पार्क वाले प्रॉपर्टी के बारे में।"
    )
    cleaned = A._clean_leaks(raw)
    assert "हैलो" not in cleaned
    assert "Kavitha" in cleaned
    assert cleaned.endswith("Signature Global Park.")


def test_prefilled_category_does_not_trigger_engaged_intent_unclear():
    """Pre-filled category='residential' from CSV must NOT count as captured caller details."""
    import asyncio
    from unittest.mock import patch, MagicMock
    from . import state as S
    from . import worker as W

    async def _run():
        st = S.RealEstateState(owner_name="Sukhjit Singh", category="residential")
        st.add_transcript("customer", "Hello?")
        st.add_transcript("assistant", "Hi Sukhjit ji, this is Kavitha...")
        st.final_disposition = "Abruptly Disconnected Call"

        # Simulate LLM returning "Abruptly Disconnected Call" or "Engaged Intent Unclear"
        for llm_disp in ("Abruptly Disconnected Call", "Engaged Intent Unclear"):
            st.final_disposition = "Abruptly Disconnected Call"
            mock_resp = MagicMock()
            mock_resp.status = 200
            async def _json():
                return {"choices": [{"message": {"content": f'{{"disposition": "{llm_disp}", "is_interested": null, "summary": "Disconnected after intro"}}'}}]}
            mock_resp.json = _json
            mock_resp.__aenter__ = lambda s=mock_resp: asyncio.sleep(0, result=s)
            mock_resp.__aexit__ = lambda *a: asyncio.sleep(0)

            mock_sess = MagicMock()
            mock_sess.post = MagicMock(return_value=mock_resp)
            mock_sess.__aenter__ = lambda s=mock_sess: asyncio.sleep(0, result=s)
            mock_sess.__aexit__ = lambda *a: asyncio.sleep(0)

            with patch.object(W, "OPENROUTER_API_KEY", "test-key"), \
                 patch.object(W, "GROQ_API_KEY", ""), \
                 patch("aiohttp.ClientSession", return_value=mock_sess):
                ok = await W._classify_disconnect_with_llm(st)
            assert ok is True
            assert st.final_disposition == "Abruptly Disconnected Call", f"llm_disp={llm_disp} -> {st.final_disposition}"

    asyncio.run(_run())


def test_garbled_utterance_and_abhi_nahi_kar_rahe_not_interested():
    """Garbled 'Modhna' must not trigger customer_interested, and 'Abhi nahi kar rahe kuch bhi' overrides to Not Interested."""
    import asyncio
    from . import state as S
    from . import tools as T
    from . import worker as W

    async def _run():
        st = S.RealEstateState(owner_name="Sandhya Singhal", category="residential")
        st.intro_completed = True
        st.intro_question_spoken = True
        st.last_user_text = "Modhna"
        st.add_transcript("customer", "Modhna")
        tools = T.RealEstateTools(st, None, None)
        res = await tools.customer_interested(intent="lease")
        assert res.startswith("REJECTED:"), res
        assert st.is_interested is not True

        # Even if is_interested had been set earlier, "Abhi nahi kar rahe kuch bhi" overrides to Not Interested
        st2 = S.RealEstateState(owner_name="Sandhya Singhal", category="residential")
        st2.is_interested = True
        st2.intent = "lease"
        st2.add_transcript("customer", "Modhna")
        st2.add_transcript("customer", "Abhi nahi kar rahe kuch bhi.")
        st2.final_disposition = "Abruptly Disconnected Call"
        st2.outcome_posted = True
        await W._finish_call(st2, recorder=None)
        assert st2.final_disposition == "Not Interested", st2.final_disposition
        assert st2.is_interested is False

    asyncio.run(_run())


def test_tts_cache_key_normalizes_minor_punctuation():
    import cached_sarvam_tts as C

    k1 = C._cache_key(model="bulbul:v3", voice="kavitha", language="en-IN", sample_rate=8000, pace=1.0, text="Got it...  semi-furnished .")
    k2 = C._cache_key(model="bulbul:v3", voice="kavitha", language="en-IN", sample_rate=8000, pace=1.0, text="Got it. semi-furnished.")
    assert k1 == k2


def test_vad_echo_does_not_reset_silence_guard_loop():
    """VAD start/stop on acoustic echo must NOT reset SilenceGuard.prompts (prevents 18x 'are you still there?')."""
    import asyncio
    from pipecat.frames.frames import UserStartedSpeakingFrame, UserStoppedSpeakingFrame
    from agent.real_estate import pipecat_adapter as PA, state as S

    async def _run():
        st = S.RealEstateState(owner_name="Sudarshan")
        st.answered_at = 100.0
        st.last_activity_time = 100.0
        st.last_bot_utterance = "Hello, are you still there?"

        gate = PA.TurnGate(st, handler=None, context=None, log_dialogue=lambda *_: None)
        async def _fake_push(f, d=None):
            return None
        gate.push_frame = _fake_push

        silence = S.SilenceGuard(prompt_seconds=7.0, max_prompts=2, hangup_seconds=7.0)
        assert silence.tick(108.0, bot_speaking=False, hold_until=0.0,
                            caller_activity_at=st.last_activity_time, agent_speech_end_at=101.0,
                            answered_at=100.0) == "prompt"

        # Simulate echo triggering VAD start/stop + dropped self-echo transcript
        await gate.process_frame(UserStartedSpeakingFrame(), PA.FrameDirection.DOWNSTREAM)
        await gate.process_frame(UserStoppedSpeakingFrame(), PA.FrameDirection.DOWNSTREAM)
        await gate._dispatch_user_turn(object(), None, "Hello, are you still there?", 1)

        # Must advance to 2nd prompt and then hangup (NOT reset to 1st prompt again)
        assert silence.tick(116.0, bot_speaking=False, hold_until=0.0,
                            caller_activity_at=st.last_activity_time, agent_speech_end_at=109.0,
                            answered_at=100.0, user_speaking=st.user_speaking,
                            user_speaking_since=st.user_speaking_since) == "prompt"
        assert silence.prompts == 2
        assert silence.tick(124.0, bot_speaking=False, hold_until=0.0,
                            caller_activity_at=st.last_activity_time, agent_speech_end_at=117.0,
                            answered_at=100.0, user_speaking=st.user_speaking,
                            user_speaking_since=st.user_speaking_since) == "hangup"

    asyncio.run(_run())


def test_clarifying_selling_or_buying_does_not_confirm_interest():
    """'Regarding what? Property what? Selling or buying?' must NOT trigger customer_interested."""
    import asyncio
    from . import state as S, tools as T

    assert T.classify_intent("Haanji boliye, regarding what? Property what? Selling or buying?") is None

    async def _run():
        st = S.RealEstateState(owner_name="Vipin", category="residential")
        st.intro_completed = True
        st.last_user_text = "Haanji boliye, regarding what? Property what? Selling or buying?"
        st.add_transcript("customer", st.last_user_text)
        tools = T.RealEstateTools(st, None, None)
        res = await tools.customer_interested(intent="sale")
        assert res.startswith("REJECTED:"), res
        assert st.is_interested is not True

    asyncio.run(_run())


def test_relocate_and_profanity_do_not_confirm_interest():
    """'Relocate my property to Dubai' is rejected; profanity overrides to Not Interested."""
    import asyncio
    from . import state as S, tools as T, worker as W

    async def _run():
        st = S.RealEstateState(owner_name="Pragya", category="residential")
        st.intro_completed = True
        st.last_user_text = "I am looking to relocate my property to Dubai."
        st.add_transcript("customer", st.last_user_text)
        tools = T.RealEstateTools(st, None, None)
        res = await tools.customer_interested(intent="sale")
        assert res.startswith("REJECTED:"), res

        st2 = S.RealEstateState(owner_name="Pragya", category="residential")
        st2.is_interested = True
        st2.intent = "sale"
        st2.add_transcript("customer", "Are bhencho")
        st2.final_disposition = "Abruptly Disconnected Call"
        st2.outcome_posted = True
        await W._finish_call(st2, recorder=None)
        assert st2.final_disposition == "Not Interested", st2.final_disposition
        assert st2.is_interested is False

    asyncio.run(_run())


def test_fastpath_furnishing_catches_tribute_credit_stt_mishearing():
    from . import fastpath as FP

    assert FP._x_furnishing("tribute credit") == {"furnishing_status": "semi-furnished"}
    assert FP._x_furnishing("traimi") == {"furnishing_status": "semi-furnished"}
