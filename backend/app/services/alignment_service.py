from pathlib import Path


def align_with_whisperx(
    audio_path: Path,
    segments: list[dict],
    language_code: str,
) -> list[dict]:
    """Refines word timestamps with WhisperX; falls back gracefully if unavailable."""
    try:
        import whisperx  # type: ignore

        device = "cpu"
        audio = whisperx.load_audio(str(audio_path))
        align_model, metadata = whisperx.load_align_model(
            language_code=language_code,
            device=device,
        )
        aligned = whisperx.align(
            segments,
            align_model,
            metadata,
            audio,
            device,
            return_char_alignments=False,
        )

        refined: list[dict] = []
        for seg in aligned.get("segments", []):
            words = []
            for w in seg.get("words", []):
                if "start" in w and "end" in w and w.get("word", "").strip():
                    words.append({
                        "text": w["word"].strip(),
                        "start": round(float(w["start"]), 3),
                        "end": round(float(w["end"]), 3),
                    })
            if words:
                refined.append({
                    "text": " ".join(w["text"] for w in words),
                    "start": words[0]["start"],
                    "end": words[-1]["end"],
                    "words": words,
                })
        return refined if refined else segments
    except Exception:
        # Fallback to Faster-Whisper's built-in word timestamps
        return segments


def group_into_captions(segments: list[dict], max_words: int = 6) -> list[dict]:
    """Splits long segments into short, readable caption blocks."""
    grouped: list[dict] = []
    for seg in segments:
        words = seg.get("words", [])
        if not words:
            if seg.get("text"):
                grouped.append({
                    "text": seg["text"],
                    "start": seg["start"],
                    "end": seg["end"],
                    "words": [],
                })
            continue

        for i in range(0, len(words), max_words):
            chunk = words[i : i + max_words]
            grouped.append({
                "text": " ".join(w["text"] for w in chunk),
                "start": chunk[0]["start"],
                "end": chunk[-1]["end"],
                "words": chunk,
            })
    return grouped