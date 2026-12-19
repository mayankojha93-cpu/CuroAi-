import re
import time
from enum import Enum
from typing import Optional, List, Dict, Any

try:
    from src.lang import detect_language
except ImportError:
    try:
        from ..src.lang import detect_language
    except Exception:
        def detect_language(text: Optional[str]) -> Optional[str]:
            return None


class RealEstateStep(str, Enum):
    INTRODUCTION = "INTRODUCTION"
    CHECK_OTHER_PROPERTY = "CHECK_OTHER_PROPERTY"
    ASK_NEW_LOCATION = "ASK_NEW_LOCATION"
    OWNER_NAME = "OWNER_NAME"
    CATEGORY_SELECT = "CATEGORY_SELECT"
    ASK_SHARE_DETAILS = "ASK_SHARE_DETAILS"
    RESIDENTIAL_SALE = "RESIDENTIAL_SALE"
    RESIDENTIAL_LEASE = "RESIDENTIAL_LEASE"
    COMMERCIAL_SALE = "COMMERCIAL_SALE"
    COMMERCIAL_LEASE = "COMMERCIAL_LEASE"
    CLOSING = "CLOSING"
    NOT_INTERESTED = "NOT_INTERESTED"
    WRONG_PERSON = "WRONG_PERSON"
    CALLBACK_REQUESTED = "CALLBACK_REQUESTED"
    TERMINATED = "TERMINATED"


class RealEstateState:
    def __init__(
        self,
        call_id: str = "",
        lead_id: Optional[str] = None,
        owner_name: str = "Property Owner",
        phone: str = "",
        preferred_language: str = "en",
        direction: str = "outbound",
        property_location: str = "",
        category: Optional[str] = None,
    ):
        self.call_id = call_id
        self.lead_id = lead_id
        self.owner_name = owner_name
        self.phone = phone
        self.preferred_language = preferred_language
        self.direction = direction

        # Property location received from frontend / metadata
        loc = (property_location or "").strip()
        if not loc or loc.lower() in ("delhi, 110011, burari, sant nagar", "none", "null", "undefined"):
            loc = None
        self.initial_property_location: Optional[str] = loc
        self.sector_or_location: Optional[str] = loc
        self.project_or_society: Optional[str] = loc

        # Genuine owner name if known; do NOT fake a default name
        clean_name = (owner_name or "").strip()
        if not clean_name or clean_name.lower() in ("property owner", "test subscriber", "test customer", "none", "null", "undefined", "customer"):
            clean_name = None
        self.owner_name: Optional[str] = clean_name
        self.owner_name_confirmed: Optional[str] = clean_name

        self.has_other_property: Optional[bool] = None

        # Selected language flow: English ('en') default, or Hinglish ('hi')
        clean_pref = "hi" if str(preferred_language or "").strip().lower() in ("hi", "hindi", "hi-in", "hinglish") else "en"
        self.initial_language: str = clean_pref
        self.reply_lang: str = clean_pref
        self.language_switched: bool = False
        self.callee_connected: bool = False
        self.answered_at: Optional[float] = None
        self.start_time: float = time.time()
        self.last_activity_time: float = time.time()
        self.user_speaking_since: float = 0.0
        self.hold_until: float = 0.0
        self.consecutive_silence: int = 0
        self.greeting_acknowledged: bool = False
        self.opening_speech_active: bool = False
        self.opening_speech_interrupted: bool = False
        self.intro_completed: bool = False
        self.intro_question_spoken: bool = False
        self.whatsapp_offered: bool = False
        self.intro_resumed_awaiting_completion: bool = False
        self.intro_sentences: List[str] = []
        self.intro_spoken_count: int = 0
        self.intro_started_at: float = 0.0
        self.last_bot_utterance: str = ""
        self.last_queued_llm_reply: str = ""
        self.intro_queued: bool = False
        self.latency_samples: List[float] = []

        # Current conversation step
        self.step: RealEstateStep = RealEstateStep.INTRODUCTION

        # High-level intent & category
        # intent: 'sale' | 'lease' | None
        self.intent: Optional[str] = None
        # Property detail slots (matching script 4.1 - 4.4)
        self.unit_number: Optional[str] = None
        self.floor_number: Optional[str] = None
        self.bhk_config: Optional[str] = None
        self.commercial_type: Optional[str] = None
        self.approx_area_sqft: Optional[float] = None
        self.furnishing_status: Optional[str] = None
        self.expected_sale_price: Optional[str] = None
        self.expected_monthly_rent: Optional[str] = None
        self.is_currently_leased: Optional[bool] = None
        self.current_rent_received: Optional[str] = None
        self.immediate_occupancy: Optional[bool] = None

        # category: 'residential' | 'commercial' | None (strictly from file or explicit caller confirmation)
        cat_clean = str(category).lower().strip() if category else None
        if cat_clean and cat_clean not in ("none", "null", "undefined", ""):
            if any(k in cat_clean for k in ("comm", "office", "shop", "retail", "showroom", "warehouse", "godown")):
                self.category = "commercial"
                for ct in ("office space", "office", "retail shop", "shop", "showroom", "warehouse", "godown"):
                    if ct in cat_clean:
                        self.commercial_type = ct.title()
                        break
            elif any(k in cat_clean for k in ("res", "flat", "apartment", "house", "villa", "plot", "kothi", "bhk", "studio")):
                self.category = "residential"
            else:
                self.category = cat_clean
        else:
            self.category = None

        # Details the customer said they don't know / can't share (never re-asked)
        self.skipped_fields: set = set()

        # Caller said the property is standalone / independent (own house, own building):
        # there is no separate unit number or floor to ask for, so 'unit_floor' is skipped.
        self.is_standalone: bool = False

        # Call outcome & tracking
        self.is_interested: Optional[bool] = None
        self.final_disposition: str = "Abruptly Disconnected Call"
        self.agent_summary: Optional[str] = None
        self.closing_spoken: bool = False
        # Set by a tool when the next spoken line is already known; llm_node speaks it directly
        # (skips the 2nd LLM call). Cleared at the start of every user turn.
        self.direct_reply: Optional[str] = None
        # Caller asked "what price/rate will I get?" -> closing = valuation line + short thank-you
        self.valuation_requested: bool = False
        # LLM sentence that answered a caller QUESTION in the same generation as a tool call; it is spoken in
        # front of the tool's canonical next question instead of being dropped (see agent.llm_node).
        self.pending_preface: Optional[str] = None
        # A bare "nahi" at the intro is confirmed once (either/or question) before the call is closed.
        self.refusal_confirm_asked: bool = False
        # Set by worker.py when the agent stops speaking (used to ignore overlapping backchannels).
        self.last_agent_speech_end: float = 0.0
        # Raw text of the customer's latest turn (used by tools to reject hallucinated args)
        self.last_user_text: str = ""
        # Rolling recent customer turns (window of last 5 turns) to avoid losing intent/slots
        # during preemptive generation, interruptions, and micro backchannels.
        self.recent_user_texts: List[str] = []
        # The last question the agent actually spoke (for "repeat that" at any step)
        self.last_agent_question: str = ""
        self.hangup_started: bool = False
        self.outcome_posted: bool = False
        self.ivr_detected: bool = False
        self.recording_url: Optional[str] = None
        self.silence_count: int = 0
        # Live-activity flags used by the silence watchdog (set by TurnGate / LLMOutputGuard).
        self.user_speaking: bool = False      # caller is talking right now (VAD start..stop)
        self.llm_busy_since: float = 0.0      # time a turn was handed to the LLM; 0 = LLM idle
        # Same-question loop guard: how many times in a row the SAME open question was re-asked
        self.reask_key: str = ""
        self.reask_count: int = 0
        # Language-switch evidence (one garbled Hindi-looking turn must not flip an English call)
        self._lang_votes: List[str] = []

        # Objections, callbacks & handoff tracking
        self.callback_time_slot: Optional[str] = None
        self.whatsapp_number: Optional[str] = None
        self.collecting_alt_contact: bool = False
        self.alt_contact_name: str = ""
        self.alt_contact_digits: str = ""
        self.is_dnc: bool = False
        self.advisor_handoff_reason: Optional[str] = None
        self.impatient_detected: bool = False

        # Transcript tracking
        self.transcript: List[Dict[str, Any]] = []

        # Pre-synthesised audio frames for fixed lines, keyed by the exact text (see worker.py / tools.say_cached)
        self.audio_cache: Dict[str, list] = {}

    def push_user_text(self, text: str):
        t = (text or "").strip()
        self.last_user_text = t
        if t:
            self.recent_user_texts.append(t)
            if len(self.recent_user_texts) > 5:
                self.recent_user_texts.pop(0)

    def get_recent_speech_context(self, max_turns: int = 3) -> str:
        """Returns concatenated recent user utterances for grounded verification."""
        turns = [t for t in self.recent_user_texts[-max_turns:] if t]
        if self.last_user_text and (not turns or self.last_user_text != turns[-1]):
            turns.append(self.last_user_text)
        return " ".join(turns)

    def delivered_intro_text(self) -> str:
        if not self.intro_sentences or self.intro_spoken_count <= 0:
            return ""
        return " ".join(self.intro_sentences[:self.intro_spoken_count]).strip()

    def remaining_intro_text(self) -> str:
        if not self.intro_sentences:
            return ""
        if self.intro_spoken_count >= len(self.intro_sentences):
            return ""
        return " ".join(self.intro_sentences[self.intro_spoken_count:]).strip()

    def mark_intro_elapsed(self, elapsed_seconds: float) -> None:
        """Advance intro_spoken_count based on how many remaining sentences were heard before interruption."""
        if not self.intro_sentences:
            return
        if elapsed_seconds < 0.35:
            return
        acc = 0.0
        newly_spoken = 0
        for sent in self.intro_sentences[self.intro_spoken_count:]:
            dur = max(0.6, len(sent.split()) * 0.28)
            if elapsed_seconds >= acc + dur * 0.70:
                newly_spoken += 1
                acc += dur
            else:
                break
        self.intro_spoken_count = min(self.intro_spoken_count + newly_spoken, len(self.intro_sentences))
        if self.intro_spoken_count >= len(self.intro_sentences):
            self.intro_completed = True

    def add_transcript(self, role: str, text: str):
        if text and text.strip():
            self.transcript.append({"role": role, "text": text.strip(), "time": time.time()})
            if role in ("customer", "user"):
                self.callee_connected = True
                self.last_activity_time = time.time()

    def get_active_question_key(self) -> str:
        """Unique key identifying the currently active question."""
        if self.step in (
            RealEstateStep.RESIDENTIAL_SALE,
            RealEstateStep.RESIDENTIAL_LEASE,
            RealEstateStep.COMMERCIAL_SALE,
            RealEstateStep.COMMERCIAL_LEASE,
        ):
            missing = self.get_missing_fields()
            if missing:
                return f"{self.step.value}|{missing[0]['id']}"
        return self.step.value

    def update_reply_lang(self, text: Optional[str]) -> bool:
        """Detect and follow the customer's language (Hinglish vs English).
        Can switch only once:
        - If initial is English ('en') and customer speaks Hinglish ('hi'), switch to Hinglish once.
        - If initial is Hinglish ('hi') and customer speaks English ('en'), switch to English once.
        - Once switched, no further language switching is allowed.
        """
        if self.language_switched:
            return False

        lang = detect_language(text)
        if not lang:
            return False
        if lang == self.reply_lang:
            self._lang_votes.clear()  # caller is still in the current language -> reset the streak
            return False

        # A switch needs real evidence: two non-neutral turns in a row in the other language, or one long,
        # clearly-scripted turn (Devanagari for Hindi, 5+ words for English). A single short or garbled
        # utterance (e.g. STT noise like "Ke TV cotton chal raha hai kya?") never flips the call.
        words = re.findall(r"[A-Za-z\u0900-\u097F']+", text or "")
        has_dev = bool(re.search(r"[\u0900-\u097F]", text or ""))
        self._lang_votes.append(lang)
        strong = len(words) >= 5 and (has_dev or lang == "en")
        if strong or (len(self._lang_votes) >= 2 and all(v == lang for v in self._lang_votes[-2:])):
            self.reply_lang = lang
            self.language_switched = True
            self._lang_votes.clear()
            return True
        return False

    def get_captured_summary(self) -> str:
        """Returns a string listing all property details captured so far."""
        captured = []
        if self.category:
            captured.append(f"category='{self.category}'")
        if self.intent:
            captured.append(f"intent='{self.intent}'")
        if self.sector_or_location:
            captured.append(f"location='{self.sector_or_location}'")
        if self.project_or_society and self.project_or_society != self.sector_or_location:
            captured.append(f"society='{self.project_or_society}'")
        if self.unit_number:
            captured.append(f"unit_number='{self.unit_number}'")
        if self.floor_number:
            captured.append(f"floor_number='{self.floor_number}'")
        if self.bhk_config:
            captured.append(f"bhk_config='{self.bhk_config}'")
        if self.commercial_type:
            captured.append(f"commercial_type='{self.commercial_type}'")
        if self.approx_area_sqft:
            captured.append(f"area='{self.approx_area_sqft} sqft'")
        if self.furnishing_status:
            captured.append(f"furnishing='{self.furnishing_status}'")
        if self.expected_sale_price:
            captured.append(f"sale_price='{self.expected_sale_price}'")
        if self.expected_monthly_rent:
            captured.append(f"monthly_rent='{self.expected_monthly_rent}'")
        if self.immediate_occupancy is not None:
            captured.append(f"immediate_occupancy={'Yes' if self.immediate_occupancy else 'No'}")
        if self.is_currently_leased is not None:
            captured.append(f"is_currently_leased={'Yes' if self.is_currently_leased else 'No'}")
        if self.is_standalone:
            captured.append("is_standalone=True")
        return ", ".join(captured)

    def _unit_floor_slot(self) -> Dict[str, str]:
        """Dynamic question for unit and floor depending on whether one, both, or neither is known."""
        if not self.unit_number and not self.floor_number:
            return {
                "id": "unit_floor",
                "label": "Unit number and floor",
                "question_en": "Could you share the unit number, and which floor it's on?",
                "question_hi": "Unit number kya rahega, aur kaun se floor par hai?",
            }
        elif not self.unit_number:
            fl = str(self.floor_number or "").strip()
            fl_clean = fl if "floor" in fl.lower() else f"{fl} floor"
            return {
                "id": "unit_floor",
                "label": "Unit number",
                "question_en": f"Got it, {fl_clean}. And what is the unit or flat number?",
                "question_hi": f"Theek hai, {fl_clean}. Aur unit ya flat number kya hai?",
            }
        else:
            un = str(self.unit_number or "").strip()
            return {
                "id": "unit_floor",
                "label": "Floor number",
                "question_en": f"Got it, unit {un}. And which floor is it on?",
                "question_hi": f"Theek hai, flat {un}. Aur kaun se floor par hai?",
            }

    def get_missing_fields(self) -> List[Dict[str, str]]:
        """
        Return the list of missing fields for the active branch in strict script order.
        Each item includes field id, descriptive label, and canonical question in EN & HI.
        """
        missing: List[Dict[str, str]] = []
        has_known_loc = bool(
            (self.initial_property_location and self.initial_property_location.strip())
            or (self.sector_or_location and self.sector_or_location.strip())
            or (self.project_or_society and self.project_or_society.strip())
        )

        if self.step == RealEstateStep.RESIDENTIAL_SALE:
            # 4.1 In case of Sale of Residential Premises
            if not has_known_loc:
                if not self.sector_or_location:
                    missing.append({
                        "id": "location",
                        "label": "Location or sector",
                        "question_en": "Which area or sector is the property located in?",
                        "question_hi": "Ye property kis area ya sector mein hai?",
                    })
                if not self.project_or_society:
                    missing.append({
                        "id": "society_sector",
                        "label": "Society or project name",
                        "question_en": "And which society or project name is it?",
                        "question_hi": "Aur society ya project ka naam kya hai?",
                    })
            if not (self.unit_number and self.floor_number):
                missing.append(self._unit_floor_slot())
            if not self.bhk_config:
                missing.append({
                    "id": "bhk_config",
                    "label": "2, 3 BHK, or another configuration",
                    "question_en": "And is it a 2 BHK, 3 BHK, or another configuration?",
                    "question_hi": "Aur ye 2 BHK hai, 3 BHK... ya koi aur configuration?",
                })
            if not self.approx_area_sqft:
                missing.append({
                    "id": "approx_area",
                    "label": "Approximate area in square feet",
                    "question_en": "And roughly how much super area would that be, in square feet?",
                    "question_hi": "Aur lagbhag kitna area hoga... square feet mein?",
                })
            if not self.furnishing_status:
                missing.append({
                    "id": "furnishing",
                    "label": "Unfurnished, semi-furnished, or fully furnished",
                    "question_en": "And what about the furnishing... is it semi-furnished, or fully furnished?",
                    "question_hi": "Waise furnishing kaisi hai... semi-furnished hai, ya fully furnished?",
                })
            if not self.expected_sale_price:
                missing.append({
                    "id": "sale_price",
                    "label": "Expected sale price",
                    "question_en": "Right, and what kind of price are you expecting for it?",
                    "question_hi": "Aur price ke baare mein... kitna expect kar rahe hain aap?",
                })

        elif self.step == RealEstateStep.RESIDENTIAL_LEASE:
            # 4.2 In case of Lease of Residential Premises
            if not has_known_loc:
                if not self.sector_or_location:
                    missing.append({
                        "id": "location",
                        "label": "Location or sector",
                        "question_en": "Which area or sector is the property located in?",
                        "question_hi": "Ye property kis area ya sector mein hai?",
                    })
                if not self.project_or_society:
                    missing.append({
                        "id": "society_sector",
                        "label": "Society or project name",
                        "question_en": "And which society or project name is it?",
                        "question_hi": "Aur society ya project ka naam kya hai?",
                    })
            if not (self.unit_number and self.floor_number):
                missing.append(self._unit_floor_slot())
            if not self.bhk_config:
                missing.append({
                    "id": "bhk_config",
                    "label": "2, 3 BHK, or another configuration",
                    "question_en": "And is it a 2 BHK, 3 BHK, or another configuration?",
                    "question_hi": "Aur ye 2 BHK hai, 3 BHK... ya koi aur configuration?",
                })
            if not self.approx_area_sqft:
                missing.append({
                    "id": "approx_area",
                    "label": "Approximate area in square feet",
                    "question_en": "And roughly how much super area would that be, in square feet?",
                    "question_hi": "Aur lagbhag kitna area hoga... square feet mein?",
                })
            if not self.furnishing_status:
                missing.append({
                    "id": "furnishing",
                    "label": "Unfurnished, semi-furnished, or fully furnished",
                    "question_en": "And what about the furnishing... is it semi-furnished, or fully furnished?",
                    "question_hi": "Waise furnishing kaisi hai... semi-furnished hai, ya fully furnished?",
                })
            if not self.expected_monthly_rent:
                missing.append({
                    "id": "monthly_rent",
                    "label": "Expected monthly rent",
                    "question_en": "Right, and what monthly rent are you expecting for it?",
                    "question_hi": "Aur monthly rent kitna expect kar rahe hain aap?",
                })
            if self.immediate_occupancy is None:
                missing.append({
                    "id": "immediate_occupancy",
                    "label": "Available for immediate occupancy",
                    "question_en": "And is it available right away, or is there a notice period?",
                    "question_hi": "Aur property turant available hai, ya koi notice period rahega?",
                })

        elif self.step == RealEstateStep.COMMERCIAL_SALE:
            # 4.3 In case of Sale of Commercial Premises
            if not has_known_loc:
                if not self.sector_or_location:
                    missing.append({
                        "id": "location",
                        "label": "Location or sector",
                        "question_en": "Which area or sector is the property located in?",
                        "question_hi": "Ye property kis area ya sector mein hai?",
                    })
                if not self.project_or_society:
                    missing.append({
                        "id": "project_sector",
                        "label": "Project or building name",
                        "question_en": "And which commercial project or building name is it in?",
                        "question_hi": "Aur kaun se project ya building mein hai?",
                    })
            # Asked right after the category, BEFORE unit/floor (never skipped, never assumed)
            if not self.commercial_type:
                missing.append({
                    "id": "commercial_type",
                    "label": "Office space, retail shop, or another commercial unit",
                    "question_en": "Is it an office space, retail shop, or another commercial unit?",
                    "question_hi": "Ye office space hai, retail shop, ya koi aur commercial unit?",
                })
            if not (self.unit_number and self.floor_number):
                missing.append(self._unit_floor_slot())
            if self.is_currently_leased is None:
                missing.append({
                    "id": "leased_status",
                    "label": "Already leased out or vacant",
                    "question_en": "And is the property currently leased out, or is it vacant?",
                    "question_hi": "Aur abhi property rented out hai, ya vacant hai?",
                })
            elif self.is_currently_leased is True and not self.current_rent_received:
                missing.append({
                    "id": "current_rent",
                    "label": "Current rent received (if leased)",
                    "question_en": "And how much monthly rent is it generating currently?",
                    "question_hi": "Aur abhi isse lagbhag kitna monthly rent aa raha hai?",
                })
            if not self.approx_area_sqft:
                missing.append({
                    "id": "approx_area",
                    "label": "Approximate area in square feet",
                    "question_en": "And roughly how much super area would that be, in square feet?",
                    "question_hi": "Aur lagbhag kitna area hoga... square feet mein?",
                })
            if not self.furnishing_status:
                missing.append({
                    "id": "furnishing",
                    "label": "Unfurnished, semi-furnished, or fully furnished",
                    "question_en": "Is the property bare-shell, semi-fitted, or fully furnished?",
                    "question_hi": "Ye bare-shell hai, semi-fitted, ya fully furnished?",
                })
            if not self.expected_sale_price:
                missing.append({
                    "id": "sale_price",
                    "label": "Expected sale price",
                    "question_en": "Right, and what price are you expecting for this commercial unit?",
                    "question_hi": "Aur price ke baare mein... kitna expect kar rahe hain aap?",
                })

        elif self.step == RealEstateStep.COMMERCIAL_LEASE:
            # 4.4 In case of Lease of Commercial Premises
            if not has_known_loc:
                if not self.sector_or_location:
                    missing.append({
                        "id": "location",
                        "label": "Location or sector",
                        "question_en": "Which area or sector is the property located in?",
                        "question_hi": "Ye property kis area ya sector mein hai?",
                    })
                if not self.project_or_society:
                    missing.append({
                        "id": "project_sector",
                        "label": "Project or building name",
                        "question_en": "And which commercial project or building name is it in?",
                        "question_hi": "Aur kaun se project ya building mein hai?",
                    })
            # Asked right after the category, BEFORE unit/floor (never skipped, never assumed)
            if not self.commercial_type:
                missing.append({
                    "id": "commercial_type",
                    "label": "Office space, retail shop, or another commercial unit",
                    "question_en": "Is it an office space, retail shop, or another commercial unit?",
                    "question_hi": "Ye office space hai, retail shop, ya koi aur commercial unit?",
                })
            if not (self.unit_number and self.floor_number):
                missing.append(self._unit_floor_slot())
            if not self.approx_area_sqft:
                missing.append({
                    "id": "approx_area",
                    "label": "Approximate area in square feet",
                    "question_en": "And roughly how much super area would that be, in square feet?",
                    "question_hi": "Aur lagbhag kitna area hoga... square feet mein?",
                })
            if not self.furnishing_status:
                missing.append({
                    "id": "furnishing",
                    "label": "Unfurnished, semi-furnished, or fully furnished",
                    "question_en": "Is the property bare-shell, semi-fitted, or fully furnished?",
                    "question_hi": "Ye bare-shell hai, semi-fitted, ya fully furnished?",
                })
            if not self.expected_monthly_rent:
                missing.append({
                    "id": "monthly_rent",
                    "label": "Expected monthly rent",
                    "question_en": "Right, and what monthly rent are you expecting for it?",
                    "question_hi": "Aur monthly rent kitna expect kar rahe hain aap?",
                })
            if self.immediate_occupancy is None:
                missing.append({
                    "id": "immediate_occupancy",
                    "label": "Available for immediate occupancy",
                    "question_en": "And is it available for immediate occupancy, or is there a notice period?",
                    "question_hi": "Aur ye turant available hai, ya koi notice period rahega?",
                })

        return [
            m for m in missing
            if m["id"] not in self.skipped_fields
            and not (self.is_standalone and m["id"] == "unit_floor")
        ]

    def is_branch_complete(self) -> bool:
        """Check if all essential fields for the current branch have been collected."""
        if self.step in (
            RealEstateStep.RESIDENTIAL_SALE,
            RealEstateStep.RESIDENTIAL_LEASE,
            RealEstateStep.COMMERCIAL_SALE,
            RealEstateStep.COMMERCIAL_LEASE,
        ):
            return len(self.get_missing_fields()) == 0
        return False
        


class SilenceGuard:
    """Dead-air policy for the silence watchdog (pure logic, unit-testable).

    * Never fires while the bot or the caller is speaking, during a hold, or while the LLM is still working on a
      turn (bounded by `llm_busy_grace`, so a hung LLM cannot mute the watchdog forever).
    * The prompt counter RESETS as soon as the caller does anything after our last prompt, so MAX_SILENCE_PROMPTS
      means "that many unanswered prompts in a row", not "that many pauses in the whole call".
    """

    def __init__(self, prompt_seconds: float, max_prompts: int, llm_busy_grace: float = 15.0, hangup_seconds: Optional[float] = None):
        self.prompt_seconds = prompt_seconds
        self.hangup_seconds = hangup_seconds if hangup_seconds is not None else prompt_seconds
        self.max_prompts = max_prompts
        self.llm_busy_grace = llm_busy_grace
        self.prompts = 0
        self.last_prompt_at = 0.0

    def tick(self, now: float, *, bot_speaking: bool, hold_until: float, caller_activity_at: float,
             agent_speech_end_at: float, answered_at: float, user_speaking: bool = False,
             llm_busy_since: float = 0.0, user_speaking_since: float = 0.0):
        """Returns None (do nothing), "prompt" (say the next 'are you there?' line) or "hangup"."""
        if bot_speaking:
            return None
        # a stale flag (missed STOP frame) must not silence the watchdog for the whole call
        speaking_ref = user_speaking_since or caller_activity_at
        if user_speaking and now - speaking_ref < 30.0:
            return None
        if now < hold_until:
            return None
        if llm_busy_since and now - llm_busy_since < self.llm_busy_grace:
            return None
        if self.prompts and caller_activity_at > self.last_prompt_at:
            self.prompts = 0                      # caller answered -> start counting from zero again
        ref = max(caller_activity_at, agent_speech_end_at, answered_at or 0.0, self.last_prompt_at)
        wait_secs = self.hangup_seconds if self.prompts >= self.max_prompts else self.prompt_seconds
        if now - ref < wait_secs:
            return None
        self.prompts += 1
        self.last_prompt_at = now
        if self.prompts > self.max_prompts:
            return "hangup"
        return "prompt"