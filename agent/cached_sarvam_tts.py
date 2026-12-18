import hashlib
import logging
import os
import re
from collections import OrderedDict
from pathlib import Path
from typing import AsyncGenerator, Optional

from pipecat.frames.frames import Frame, TTSAudioRawFrame
from pipecat.services.sarvam.tts import SarvamHttpTTSService

logger = logging.getLogger("cached-sarvam-tts")

_MEM_MAX_ITEMS = int(os.getenv("TTS_CACHE_MEM_ITEMS", "500"))
_DISK_MAX_FILES = int(os.getenv("TTS_CACHE_DISK_FILES", "2000"))
_MAX_CACHE_TEXT_LEN = 400
_CACHE_DIR = Path(os.getenv("TTS_CACHE_DIR", "./tts_cache"))

# Shared across all calls in the process
_mem_cache: "OrderedDict[str, bytes]" = OrderedDict()


def _normalize_cache_text(text: str) -> str:
    s = re.sub(r"\s+", " ", (text or "").strip())
    s = re.sub(r"\.{2,}", ".", s)
    s = re.sub(r"\s+([.,!?।])", r"\1", s)
    return s


def _cache_key(
    *,
    model: Optional[str],
    voice: Optional[str],
    language: object,
    sample_rate: int,
    pace: Optional[float],
    text: str,
) -> str:
    norm = _normalize_cache_text(text)
    raw = f"{model}|{voice}|{language}|{sample_rate}|{pace}|{norm}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _mem_get(key: str) -> Optional[bytes]:
    val = _mem_cache.get(key)
    if val is not None:
        _mem_cache.move_to_end(key)
    return val


def _mem_put(key: str, audio: bytes) -> None:
    if not audio:
        return
    _mem_cache[key] = audio
    _mem_cache.move_to_end(key)
    while len(_mem_cache) > _MEM_MAX_ITEMS:
        _mem_cache.popitem(last=False)


def _disk_get(key: str) -> Optional[bytes]:
    try:
        p = _CACHE_DIR / f"{key}.pcm"
        if p.is_file():
            data = p.read_bytes()
            if data:
                return data
    except Exception:
        pass
    return None


def _disk_put(key: str, audio: bytes) -> None:
    if not audio:
        return
    try:
        _CACHE_DIR.mkdir(parents=True, exist_ok=True)
        p = _CACHE_DIR / f"{key}.pcm"
        if not p.exists():
            # Keep disk cache bounded
            existing = list(_CACHE_DIR.glob("*.pcm"))
            if len(existing) >= _DISK_MAX_FILES:
                return
            p.write_bytes(audio)
    except Exception as exc:
        logger.debug(f"TTS disk cache write skipped: {exc}")


class CachedSarvamHttpTTSService(SarvamHttpTTSService):
    """SarvamHttpTTSService with an in-memory + disk PCM cache for repeated prompts."""

    async def run_tts(self, text: str, context_id: str) -> AsyncGenerator[Frame | None, None]:
        clean = (text or "").strip()
        cacheable = bool(clean) and len(clean) <= _MAX_CACHE_TEXT_LEN and os.getenv("TTS_CACHE_ENABLED", "1") == "1"
        key = ""
        if cacheable:
            key = _cache_key(
                model=getattr(self._settings, "model", None),
                voice=getattr(self._settings, "voice", None),
                language=getattr(self._settings, "language", None),
                sample_rate=self.sample_rate,
                pace=getattr(self._settings, "pace", None),
                text=clean,
            )
            cached = _mem_get(key)
            if cached is None:
                cached = _disk_get(key)
                if cached is not None:
                    _mem_put(key, cached)
            if cached is not None:
                logger.info(f"⚡ TTS cache hit ({len(clean)} chars, {len(cached)}B): {clean[:60]!r}")
                await self.stop_ttfb_metrics()
                yield TTSAudioRawFrame(
                    audio=cached,
                    sample_rate=self.sample_rate,
                    num_channels=1,
                    context_id=context_id,
                )
                return

        async for frame in super().run_tts(text, context_id):
            if cacheable and isinstance(frame, TTSAudioRawFrame) and frame.audio:
                _mem_put(key, frame.audio)
                _disk_put(key, frame.audio)
            yield frame
