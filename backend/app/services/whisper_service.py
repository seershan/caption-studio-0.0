import subprocess
import wave
from pathlib import Path
from typing import Optional
import numpy as np
from faster_whisper import WhisperModel

# Cache loaded model in memory so repeated runs don't reload from disk
_MODEL_CACHE: dict[str, WhisperModel] = {}


def get_whisper_model(model_size: str = "small") -> WhisperModel:
    if model_size not in _MODEL_CACHE:
        _MODEL_CACHE[model_size] = WhisperModel(
            model_size,
            device="cpu",
            compute_type="int8",
            cpu_threads=6,
        )
    return _MODEL_CACHE[model_size]


def extract_audio_wav(video_path: Path, output_wav: Path) -> Path:
    cmd = [
        "ffmpeg",
        "-y",
        "-i", str(video_path),
        "-vn",
        "-acodec", "pcm_s16le",
        "-ar", "16000",
        "-ac", "1",
        str(output_wav),
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise RuntimeError(f"Audio extraction failed: {result.stderr.strip()}")
    return output_wav


def load_wav_as_float32(wav_path: Path) -> np.ndarray:
    """Reads 16kHz mono 16-bit PCM WAV into float32 numpy array (bypasses PyAV)."""
    with wave.open(str(wav_path), "rb") as wf:
        frames = wf.readframes(wf.getnframes())
    return np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0


def transcribe_audio(
    audio_path: Path,
    language: Optional[str] = None,
    model_size: str = "small",
) -> tuple[str, list[dict]]:
    model = get_whisper_model(model_size)
    audio_array = load_wav_as_float32(audio_path)

    segments_gen, info = model.transcribe(
        audio_array,
        language=language or None,
        beam_size=5,
        vad_filter=True,
        word_timestamps=True,
    )

    segments: list[dict] = []
    for seg in segments_gen:
        words = []
        if seg.words:
            for w in seg.words:
                text = w.word.strip()
                if text:
                    words.append({
                        "text": text,
                        "start": round(float(w.start), 3),
                        "end": round(float(w.end), 3),
                    })
        segments.append({
            "text": seg.text.strip(),
            "start": round(float(seg.start), 3),
            "end": round(float(seg.end), 3),
            "words": words,
        })

    return info.language, segments