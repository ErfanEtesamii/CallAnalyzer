import asyncio
import json
import wave

import httpx

from app.stt.base import Segment, Transcript
from app.stt.providers.chat_audio_provider import ChatAudioSTT


def _wav(p, secs=3):
    with wave.open(str(p), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000)
        w.writeframes(b"\x01\x00" * 8000 * secs)


def _resp(turns):
    return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({"turns": turns}, ensure_ascii=False)}}],
                                     "usage": {"prompt_tokens": 10, "completion_tokens": 5}})


def test_chat_audio_parses_roles_and_streams(tmp_path):
    seen = {}

    def handler(req: httpx.Request):
        seen["body"] = json.loads(req.content)
        seen["auth"] = req.headers["authorization"]
        return _resp([{"speaker": "customer", "start": 0, "end": 1, "text": "بله جانم."},
                      {"speaker": "seller", "start": 1, "end": 3, "text": "سلام آقای کشاور."}])

    wav = tmp_path / "a.wav"; _wav(wav)
    stt = ChatAudioSTT("k", "https://x/v1", "gem", "واژه", transport=httpx.MockTransport(handler), compress_bitrate="")
    got = []

    async def on(part):
        got.extend(part)

    tr = asyncio.run(stt.transcribe(str(wav), on_segments=on))
    assert [s.speaker for s in tr.segments] == ["customer", "seller"] and len(got) == 2
    assert seen["auth"] == "Bearer k" and seen["body"]["model"] == "gem"
    parts = seen["body"]["messages"][1]["content"]
    assert parts[1]["type"] == "input_audio" and parts[1]["input_audio"]["format"] == "wav"


def test_chat_audio_falls_back_to_whisper_on_http_error(tmp_path):
    class FB:
        async def transcribe(self, path, *, language="fa"):
            return Transcript([Segment(0, 1, "متن ویسپر")], provider="groq")

    wav = tmp_path / "a.wav"; _wav(wav)
    stt = ChatAudioSTT("k", "https://x/v1", "gem", fallback=FB(), compress_bitrate="",
                       transport=httpx.MockTransport(lambda r: httpx.Response(500)))
    tr = asyncio.run(stt.transcribe(str(wav)))
    assert tr.segments[0].text == "متن ویسپر" and tr.segments[0].speaker is None


def test_chat_audio_bad_json_twice_without_fallback_raises(tmp_path):
    import pytest

    from app.stt.base import ProviderUnavailable
    wav = tmp_path / "a.wav"; _wav(wav)
    stt = ChatAudioSTT("k", "https://x/v1", "gem", compress_bitrate="",
                       transport=httpx.MockTransport(lambda r: httpx.Response(200, json={"choices": [{"message": {"content": "نه json"}}]})))
    with pytest.raises(ProviderUnavailable):
        asyncio.run(stt.transcribe(str(wav)))
