import logging
from typing import Callable, Optional
from .state import LogisticsState

logger = logging.getLogger("logistics-tools")


class LogisticsTools:
    """Function tools exposed to the LLM during the Mittal Pigments driver call."""

    def __init__(self, state: LogisticsState, hangup_cb: Optional[Callable] = None, say_cb: Optional[Callable] = None):
        self.state = state
        self.hangup_cb = hangup_cb
        self.say_cb = say_cb

    async def record_call_status(
        self,
        call_status: str,
        callback_time: str = "",
    ) -> str:
        """Record call connectivity status when the driver is busy, driving, or wrong person.
        Args:
            call_status: One of 'connected', 'no_answer', 'busy_callback', 'wrong_person'.
            callback_time: When to call back if busy or unavailable.
        """
        norm_status = (call_status or "").strip().lower()
        if norm_status in ("connected", "no_answer", "busy_callback", "wrong_person"):
            self.state.call_status = norm_status
        if callback_time:
            self.state.callback_time = callback_time.strip()
        if norm_status == "wrong_person":
            self.state.escalate_to_human = "yes"
        self.state.advance_state_from_fields()
        logger.info(f"[TOOL] record_call_status: status={self.state.call_status}, callback={self.state.callback_time}")
        return f"Recorded call_status={self.state.call_status}."

    async def record_unloading_status(
        self,
        unloaded: str,
        current_location: str = "",
        unloading_delay_reason: str = "none",
        waiting_hours: str = "",
        pod_signed_received: str = "na",
        shortage_or_damage_reported: str = "no",
        issue_details: str = "",
        money_demanded_amount: str = "",
    ) -> str:
        """Record unloading status, location, documents, delay reason, and issues.
        Args:
            unloaded: 'yes', 'no', 'on_the_way', or 'unknown'.
            current_location: Where the vehicle currently is.
            unloading_delay_reason: 'queue', 'party_closed', 'weighbridge', 'documents', 'shortage_damage', 'union_charges', 'breakdown', 'other', or 'none'.
            waiting_hours: How many hours waiting if in queue.
            pod_signed_received: 'yes', 'no', or 'na'.
            shortage_or_damage_reported: 'yes' or 'no'.
            issue_details: Any problem or shortage/damage details.
            money_demanded_amount: Amount demanded by labour/union if any.
        """
        norm_unloaded = (unloaded or "").strip().lower()
        norm_reason = (unloading_delay_reason or "").strip().lower()
        norm_pod = (pod_signed_received or "").strip().lower()
        norm_shortage = (shortage_or_damage_reported or "").strip().lower()
        if norm_unloaded in ("yes", "no", "on_the_way", "unknown"):
            self.state.unloaded = norm_unloaded
        if current_location:
            self.state.current_location = current_location.strip()
        if norm_reason and norm_reason != "none":
            self.state.unloading_delay_reason = norm_reason
        if waiting_hours:
            self.state.waiting_hours = waiting_hours.strip()
        if norm_pod in ("yes", "no"):
            self.state.pod_signed_received = norm_pod
        if norm_shortage == "yes":
            self.state.shortage_or_damage_reported = "yes"
        if issue_details:
            self.state.issue_details = issue_details.strip()
        if money_demanded_amount:
            self.state.money_demanded_amount = money_demanded_amount.strip()
            self.state.escalate_to_human = "yes"
        if self.state.shortage_or_damage_reported == "yes" or norm_reason in (
            "shortage_damage", "union_charges", "breakdown", "documents"
        ):
            self.state.escalate_to_human = "yes"
        self.state.advance_state_from_fields()
        logger.info(
            f"[TOOL] record_unloading_status: unloaded={self.state.unloaded}, reason={self.state.unloading_delay_reason}"
        )
        return "Unloading status recorded."

    async def record_next_assignment(
        self,
        next_assignment_communicated: str = "yes",
        driver_accepted_next_assignment: str = "yes",
        driver_departure_eta: str = "",
    ) -> str:
        """Record whether the next trip assignment was communicated and accepted, and departure ETA.
        Args:
            next_assignment_communicated: 'yes' or 'no'.
            driver_accepted_next_assignment: 'yes', 'no', or 'needs_discussion'.
            driver_departure_eta: When the driver expects to leave for the next trip.
        """
        norm_comm = (next_assignment_communicated or "").strip().lower()
        norm_acc = (driver_accepted_next_assignment or "").strip().lower()
        if norm_comm in ("yes", "no"):
            self.state.next_assignment_communicated = norm_comm
        if norm_acc in ("yes", "no", "needs_discussion"):
            self.state.driver_accepted_next_assignment = norm_acc
            if norm_acc in ("no", "needs_discussion"):
                self.state.escalate_to_human = "yes"
        if driver_departure_eta:
            self.state.driver_departure_eta = driver_departure_eta.strip()
        if self.state.unloaded == "unknown" and (self.state.next_assignment_communicated == "yes" or self.state.driver_departure_eta):
            self.state.unloaded = "yes"
        self.state.advance_state_from_fields()
        logger.info(
            f"[TOOL] record_next_assignment: accepted={self.state.driver_accepted_next_assignment}, eta={self.state.driver_departure_eta}"
        )
        return "Next assignment status recorded."

    async def flag_safety_or_escalation(
        self,
        priority: str = "high",
        issue_details: str = "",
        driver_questions_for_ops: str = "",
    ) -> str:
        """Flag an emergency, breakdown, RTO/police issue, or driver question for the ops team.
        Args:
            priority: 'normal', 'high', or 'urgent'.
            issue_details: Details of breakdown, accident, RTO, or objection.
            driver_questions_for_ops: Verbatim question from driver about payment, detention, advance, etc.
        """
        if priority in ("normal", "high", "urgent"):
            # Never downgrade an already-higher priority
            rank = {"normal": 0, "high": 1, "urgent": 2}
            if rank.get(priority, 0) >= rank.get(self.state.priority, 0):
                self.state.priority = priority
        self.state.escalate_to_human = "yes"
        if issue_details:
            self.state.issue_details = (
                f"{self.state.issue_details}; {issue_details.strip()}"
                if self.state.issue_details
                else issue_details.strip()
            )
        if driver_questions_for_ops:
            self.state.driver_questions_for_ops = (
                f"{self.state.driver_questions_for_ops}; {driver_questions_for_ops.strip()}"
                if self.state.driver_questions_for_ops
                else driver_questions_for_ops.strip()
            )
        self.state.advance_state_from_fields()
        logger.warning(f"[TOOL] flag_safety_or_escalation: priority={self.state.priority}, details={self.state.issue_details}")
        return f"Escalated to ops with priority={self.state.priority}."

    async def end_logistics_call(self, closing_message: str = "") -> str:
        """End the call politely after delivering the final closing message.
        Args:
            closing_message: Final polite Hindi sentence to speak before hanging up.
        """
        if self.state.unloaded == "unknown" and (self.state.driver_departure_eta or self.state.next_assignment_communicated == "yes"):
            self.state.unloaded = "yes"
            self.state.advance_state_from_fields()
        if (
            self.state.call_status not in ("busy_callback", "wrong_person", "no_answer")
            and self.state.priority != "urgent"
            and self.state.escalate_to_human != "yes"
        ):
            missing = self.state.missing_fields()
            if missing:
                logger.warning(f"🛑 end_logistics_call rejected: still missing {missing}")
                return (
                    f"REJECTED: Do NOT end the call yet! Still missing: {', '.join(missing)}. "
                    "Ask the next missing question politely in simple Hindi now."
                )
        self.state.closing_spoken = True
        msg = (closing_message or "").strip() or "ठीक है भैया, मैं ऑपरेशन टीम को बता देती हूँ। धन्यवाद, सुरक्षित चलाइएगा।"
        if self.say_cb and msg != (self.state.last_bot_utterance or "").strip():
            await self.say_cb(msg)
        if self.hangup_cb:
            await self.hangup_cb()
        return "Call ending."
