import subprocess
from pathlib import Path
from typing import Callable

# Tracks active FFmpeg processes so users can cancel mid-render
_ACTIVE_PROCESSES: dict[str, subprocess.Popen] = {}
_CANCELLED_JOBS: set[str] = set()


def hex_to_ass_color(hex_color: str, alpha: float = 0.0) -> str:
    """Converts #RRGGBB + alpha (0=opaque, 1=transparent) to ASS &HAABBGGRR."""
    clean = hex_color.lstrip("#")
    if len(clean) != 6:
        clean = "FFFFFF"
    r, g, b = clean[0:2], clean[2:4], clean[4:6]
    a = f"{int(max(0.0, min(1.0, alpha)) * 255):02X}"
    return f"&H{a}{b}{g}{r}"


def format_ass_time(seconds: float) -> str:
    seconds = max(0.0, seconds)
    hrs = int(seconds // 3600)
    mins = int((seconds % 3600) // 60)
    secs = int(seconds % 60)
    cs = int(round((seconds - int(seconds)) * 100))
    if cs >= 100:
        cs = 99
    return f"{hrs}:{mins:02d}:{secs:02d}.{cs:02d}"


def resolve_dimensions(
    orig_w: int, orig_h: int, resolution: str, aspect_ratio: str
) -> tuple[int, int]:
    """Calculates even target width/height for H.264."""
    short_side_map = {"720p": 720, "1080p": 1080, "1440p": 1440, "4k": 2160}
    target_short = short_side_map.get(resolution, 1080)

    if aspect_ratio == "16:9":
        w, h = int(target_short * 16 / 9), target_short
    elif aspect_ratio == "9:16":
        w, h = target_short, int(target_short * 16 / 9)
    elif aspect_ratio == "1:1":
        w, h = target_short, target_short
    else:
        # Preserve original aspect ratio
        if orig_w >= orig_h:
            h = target_short
            w = int(round(orig_w * (h / orig_h)))
        else:
            w = target_short
            h = int(round(orig_h * (w / orig_w)))

    # H.264 requires dimensions divisible by 2
    w = w if w % 2 == 0 else w + 1
    h = h if h % 2 == 0 else h + 1
    return w, h


def clean_font_name(font_family: str) -> str:
    return font_family.split(",")[0].strip().strip("'\"") or "Arial"


def generate_ass_file(
    ass_path: Path,
    captions: list[dict],
    style: dict,
    video_w: int,
    video_h: int,
) -> Path:
    font_name = clean_font_name(style.get("fontFamily", "Arial"))
    # Scale preview px (based on ~540px preview height) to actual output resolution
    scale_factor = video_h / 540.0
    font_size = max(18, int(round(style.get("fontSize", 34) * scale_factor)))

    primary_color = hex_to_ass_color(style.get("textColor", "#FFFFFF"), 0.0)
    highlight_color = hex_to_ass_color(style.get("highlightColor", "#FACC15"), 0.0)
    outline_color = hex_to_ass_color(style.get("strokeColor", "#000000"), 0.0)

    show_bg = style.get("showBackground", False)
    bg_alpha = 1.0 - float(style.get("bgOpacity", 0.6))
    back_color = hex_to_ass_color(style.get("bgColor", "#000000"), bg_alpha if show_bg else 0.4)

    border_style = 3 if show_bg else 1
    outline_width = max(1, int(round(style.get("strokeWidth", 3) * (scale_factor * 0.6))))
    shadow = 0 if show_bg else 2

    placement = style.get("placement", "bottom")
    alignment = {"bottom": 2, "center": 5, "top": 8}.get(placement, 2)
    margin_v = int(video_h * 0.08)

    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {video_w}
PlayResY: {video_h}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,{font_name},{font_size},{primary_color},{highlight_color},{outline_color},{back_color},-1,0,0,0,100,100,0,0,{border_style},{outline_width},{shadow},{alignment},40,40,{margin_v},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

    preset = style.get("preset", "bold_kinetic")
    uppercase = style.get("uppercase", False)
    events: list[str] = []

    def fmt_word(t: str) -> str:
        t = t.replace("{", "").replace("}", "").replace("\n", "\\N")
        return t.upper() if uppercase else t

    for cap in captions:
        words = cap.get("words") or []
        cap_start = float(cap["start"])
        cap_end = float(cap["end"])

        if not words or preset == "cinematic":
            text = fmt_word(cap["text"])
            tag = "{\\fad(250,250)}" if preset == "cinematic" else ""
            events.append(
                f"Dialogue: 0,{format_ass_time(cap_start)},{format_ass_time(cap_end)},Default,,0,0,0,,{tag}{text}"
            )
            continue

        if preset == "karaoke":
            # Highlight each word sequentially using ASS karaoke \k tags
            parts = []
            for w in words:
                dur_cs = max(5, int(round((float(w["end"]) - float(w["start"])) * 100)))
                parts.append(f"{{\\k{dur_cs}}}{fmt_word(w['text'])}")
            # Swap Primary/Secondary so spoken words turn highlightColor
            line_text = f"{{\\1c{highlight_color}\\2c{primary_color}}}" + " ".join(parts)
            events.append(
                f"Dialogue: 0,{format_ass_time(cap_start)},{format_ass_time(cap_end)},Default,,0,0,0,,{line_text}"
            )

        elif preset == "bold_kinetic":
            # Cumulative word-by-word pop-in
            for i, w in enumerate(words):
                w_start = float(w["start"])
                w_end = float(words[i + 1]["start"]) if i + 1 < len(words) else cap_end
                if w_end <= w_start:
                    w_end = w_start + 0.05
                shown = []
                for j in range(i + 1):
                    wt = fmt_word(words[j]["text"])
                    if j == i:
                        shown.append(
                            f"{{\\c{highlight_color}\\fscx85\\fscy85\\t(0,120,\\fscx105\\fscy105)\\t(120,200,\\fscx100\\fscy100)}}{wt}{{\\r}}"
                        )
                    else:
                        shown.append(wt)
                events.append(
                    f"Dialogue: 0,{format_ass_time(w_start)},{format_ass_time(w_end)},Default,,0,0,0,,{' '.join(shown)}"
                )

        elif preset == "pop":
            # Show full phrase, bounce-scale the active spoken word
            for i, w in enumerate(words):
                w_start = float(w["start"])
                w_end = float(words[i + 1]["start"]) if i + 1 < len(words) else cap_end
                if w_end <= w_start:
                    w_end = w_start + 0.05
                parts = []
                for j, token in enumerate(words):
                    wt = fmt_word(token["text"])
                    if j == i:
                        parts.append(
                            f"{{\\c{highlight_color}\\fscx80\\fscy80\\t(0,110,\\fscx118\\fscy118)\\t(110,200,\\fscx100\\fscy100)}}{wt}{{\\r}}"
                        )
                    else:
                        parts.append(wt)
                events.append(
                    f"Dialogue: 0,{format_ass_time(w_start)},{format_ass_time(w_end)},Default,,0,0,0,,{' '.join(parts)}"
                )

    ass_path.write_text(header + "\n".join(events) + "\n", encoding="utf-8")
    return ass_path


def render_video_with_captions(
    job_id: str,
    input_video: Path,
    ass_path: Path,
    output_video: Path,
    target_w: int,
    target_h: int,
    duration: float,
    on_progress: Callable[[float, str], None],
) -> None:
    _CANCELLED_JOBS.discard(job_id)

    vf_chain = (
        f"scale={target_w}:{target_h}:force_original_aspect_ratio=increase,"
        f"crop={target_w}:{target_h},"
        f"ass={ass_path.name}"
    )

    cmd = [
        "ffmpeg",
        "-y",
        "-loglevel", "error",
        "-i", str(input_video.resolve()),
        "-vf", vf_chain,
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "20",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "192k",
        "-movflags", "+faststart",
        "-progress", "pipe:1",
        "-nostats",
        str(output_video.resolve()),
    ]

    proc = subprocess.Popen(
        cmd,
        cwd=str(ass_path.parent.resolve()),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,  # Prevents Windows pipe deadlock
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    _ACTIVE_PROCESSES[job_id] = proc

    error_lines: list[str] = []
    try:
        if proc.stdout:
            for line in proc.stdout:
                line = line.strip()
                if not line:
                    continue
                if line.startswith("out_time_us=") and duration > 0:
                    val = line.split("=", 1)[1]
                    if val.isdigit():
                        pct = min(99.0, round((int(val) / 1_000_000.0) / duration * 100.0, 1))
                        on_progress(pct, f"Rendering video... {pct:.0f}%")
                elif "=" not in line:
                    error_lines.append(line)

        proc.wait()

        if job_id in _CANCELLED_JOBS:
            output_video.unlink(missing_ok=True)
            raise RuntimeError("CANCELLED")

        if proc.returncode != 0:
            err = "\n".join(error_lines[-10:]) or "Unknown FFmpeg error"
            print(f"[FFmpeg ERROR] {err}")
            raise RuntimeError(err[-500:])
    finally:
        _ACTIVE_PROCESSES.pop(job_id, None)


def cancel_render_process(job_id: str) -> bool:
    _CANCELLED_JOBS.add(job_id)
    proc = _ACTIVE_PROCESSES.get(job_id)
    if proc and proc.poll() is None:
        proc.terminate()
        return True
    return False