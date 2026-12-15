import asyncio
import logging
import re
import time
from typing import Dict, Optional, Tuple

import aiohttp
from pipecat.frames.frames import ErrorFrame, Frame
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor

logger = logging.getLogger("provider-alerts")

_ALERT_DEBOUNCE_SECS = 30.0
_last_sent: Dict[str, float] = {}

_CREDIT_OR_AUTH_RE = re.compile(
    r"(\b(?:402|403|401)\b|key\s+limit\s+exceeded|insufficient|credit|quota|balance|"
    r"unauthorized|invalid.*api.*key|payment\s+required|billing)",
    re.I,
)


def classify_provider_error(processor_name: str, error_text: str) -> Optional[Tuple[str, str, str]]:
    """Return (provider, code, message) if error_text looks like an API credit/limit/auth failure."""
    msg = (error_text or "").strip()
    if not msg or not _CREDIT_OR_AUTH_RE.search(msg):
        return None

    proc = (processor_name or "").lower()
    if "openrouter" in proc or "openrouter.ai" in msg.lower():
        provider = "openrouter"
    elif "sarvam" in proc:
        provider = "sarvam"
    elif "soniox" in proc:
        provider = "soniox"
    else:
        return None

    code = "API_LIMIT_OR_AUTH"
    if "403" in msg or "limit exceeded" in msg.lower():
        code = "HTTP_403_LIMIT_EXCEEDED"
    elif "402" in msg or "credit" in msg.lower() or "insufficient" in msg.lower():
        code = "HTTP_402_INSUFFICIENT_CREDITS"
    elif "401" in msg or "unauthorized" in msg.lower():
        code = "HTTP_401_UNAUTHORIZED"

    short_msg = msg.split("Manage it using")[0].strip()
    if len(short_msg) > 260:
        short_msg = short_msg[:257] + "..."
    return provider, code, f"{provider.capitalize()} API error: {short_msg}"


async def report_provider_alert(
    backend_url: str,
    internal_secret: str,
    provider: str,
    code: str,
    message: str,
) -> None:
    now = time.monotonic()
    if now - _last_sent.get(provider, 0.0) < _ALERT_DEBOUNCE_SECS:
        return
    _last_sent[provider] = now

    url = f"{backend_url.rstrip('/')}/internal/system/provider-alert"
    headers = {"Content-Type": "application/json"}
    if internal_secret:
        headers["X-Internal-Secret"] = internal_secret

    try:
        async with aiohttp.ClientSession() as session:
            async with session.post(
                url,
                json={
                    "provider": provider,
                    "severity": "critical",
                    "code": code,
                    "message": message,
                    "autoPause": True,
                },
                headers=headers,
                timeout=aiohttp.ClientTimeout(total=4.0),
            ) as resp:
                if resp.status >= 400:
                    logger.warning(f"Failed to post provider alert to backend: HTTP {resp.status}")
    except Exception as exc:
        logger.debug(f"Could not post provider alert to backend: {exc}")


class ProviderErrorMonitor(FrameProcessor):
    """Watches upstream ErrorFrames from STT/LLM/TTS and notifies backend on credit/auth errors."""

    def __init__(self, backend_url: str, internal_secret: str = ""):
        super().__init__()
        self.backend_url = backend_url
        self.internal_secret = internal_secret

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, ErrorFrame):
            proc_name = str(getattr(frame, "processor", "") or "")
            err_text = str(getattr(frame, "error", "") or "")
            classified = classify_provider_error(proc_name, err_text)
            if classified:
                provider, code, message = classified
                asyncio.create_task(
                    report_provider_alert(self.backend_url, self.internal_secret, provider, code, message)
                )
        await self.push_frame(frame, direction)
