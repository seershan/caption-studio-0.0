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


def rounded_box(width, height, radius):
    w, h = round(width), round(height)
    r = round(min(radius, w / 2, h / 2))
    a = round(r * 0.448)
    return (
        f"m {r} 0 l {w-r} 0 b {w-a} 0 {w} {a} {w} {r} "
        f"l {w} {h-r} b {w} {h-a} {w-a} {h} {w-r} {h} "
        f"l {r} {h} b {a} {h} 0 {h-a} 0 {h-r} "
        f"l 0 {r} b 0 {a} {a} 0 {r} 0"
    )


def generate_ass_file(
    ass_path: Path, captions: list, style: dict, video_w: int, video_h: int
):
    from app.routes.fonts import inspect_font, locate
    from app.schemas.render import CaptionStyleSchema

    s = CaptionStyleSchema(**style)
    family = s.fontFamily.split(",")[0].strip().strip("'\"") or "Arial"
    weight, italic, correction = 400, 0, 1.15
    if s.fontId:
        try:
            path = locate(s.fontId)
            info = inspect_font(path.read_bytes(), path.suffix)
        except Exception as exc:
            raise ValueError("Selected font unavailable. Upload it again.") from exc
        family, weight = info["family"], info["weight"]
        italic, correction = -int(info["italic"]), info["scale"]

    unit = min(video_w, video_h) / 480
    y = (
        s.y
        if s.y is not None
        else {"top": 0.15, "center": 0.5, "bottom": 0.82}[s.placement]
    )

    def color(rgb, opacity):
        return hex_to_ass_color(rgb, 1 - opacity)

    primary = color(s.textColor, s.textOpacity)
    outline = color(s.strokeColor, s.strokeOpacity * s.textOpacity)
    shadow = color(s.shadowColor, s.shadowOpacity * s.textOpacity)
    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {video_w}
PlayResY: {video_h}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,{family},32,{primary},{primary},{outline},{shadow},0,{italic},0,0,100,100,0,0,1,0,0,5,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    events = []

    def emit(layer, start, end, tags, content):
        if end > start:
            events.append(
                f"Dialogue: {layer},{format_ass_time(start)},{format_ass_time(end)},Default,,0,0,0,,{{{tags}}}{content}"
            )

    for i, cap in enumerate(captions):
        start, end = cap["start"], cap["end"]
        words = cap.get("words") or [dict(text=cap["text"], start=start, end=end)]
        layout = s.layouts[i] if i < len(s.layouts) else None
        if layout and len(layout.points) != len(words):
            raise ValueError("Caption changed while exporting. Save and retry.")
        if layout:
            width, height, fit = layout.width, layout.height, layout.fit
            points = layout.points
        else:
            # Older clients have no canvas metrics. Approximate advances but keep word timing.
            advances = [
                max(1, len(word["text"].strip())) * (s.fontSize * 0.62 + s.spacing)
                for word in words
            ]
            gap = s.fontSize * 0.35
            total = sum(advances) + gap * (len(words) - 1)
            fit = min(1, 0.95 * video_w / unit / (total + 2 * s.padding))
            width = (total + 2 * s.padding) * fit
            height = (s.fontSize * 1.25 + s.padding) * fit
            points = []
            left = -total / 2
            for advance in advances:
                points.append(((left + advance / 2) * fit, 0))
                left += advance + gap
        width, height = width * unit, height * unit
        cx = max(width / 2, min(video_w - width / 2, s.x * video_w))
        cy = max(height / 2, min(video_h - height / 2, y * video_h))
        k = unit * fit
        fade = r"\fad(250,250)" if s.preset == "cinematic" else ""
        if s.showBackground and s.bgOpacity:
            bg = color(s.bgColor, s.bgOpacity)
            tags = (
                rf"\an7\pos({cx-width/2:.2f},{cy-height/2:.2f})\bord0\shad0"
                rf"\1c&H{bg[4:]}&\1a&H{bg[2:4]}&{fade}\p1"
            )
            emit(0, start, end, tags, rounded_box(width, height, s.radius * k))

        for w, (dx, dy) in zip(words, points):
            token = (
                w["text"]
                .strip()
                .replace("\\", "\\\u200b")
                .replace("{", "｛")
                .replace("}", "｝")
            )
            token = " ".join(token.splitlines())
            if s.uppercase:
                token = token.upper()
            a = max(start, min(end, w["start"]))
            b = max(a, min(end, w["end"]))
            base = (
                rf"\an5\pos({cx+dx*unit:.2f},{cy+dy*unit:.2f})\b{weight}"
                rf"\fs{s.fontSize*k*correction:.3f}\fsp{s.spacing*k:.3f}"
                rf"\bord{s.strokeWidth*k:.3f}\shad{s.shadow*k:.3f}"
            )
            if w.get("emphasis"):
                base += (
                    r"\1c&H"
                    + color(s.emphasisColor, 1)[4:]
                    + f"&\\fscx{s.emphasisScale*100}\\fscy{s.emphasisScale*100}"
                )
                emit(
                    1,
                    a if s.preset == "bold_kinetic" else start,
                    end,
                    base + fade,
                    token,
                )
                continue
            if s.preset == "cinematic" or not cap.get("words"):
                emit(1, start, end, base + fade, token)
                continue
            if s.preset != "bold_kinetic":
                emit(1, start, a, base, token)
            motion = {
                "pop": r"\fscx80\fscy80\t(0,110,\fscx118\fscy118)\t(110,200,\fscx100\fscy100)",
                "bold_kinetic": r"\fscx88\fscy88\t(0,150,\fscx100\fscy100)",
                "karaoke": r"\fscx112\fscy112",
            }[s.preset]
            emit(
                1,
                a,
                b,
                base + r"\1c&H" + color(s.highlightColor, 1)[4:] + "&" + motion,
                token,
            )
            emit(1, b, end, base, token)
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
    sequence=None,
) -> None:
    if job_id in _CANCELLED_JOBS:
        raise RuntimeError("CANCELLED")

    vf_chain = (
        f"scale={target_w}:{target_h}:force_original_aspect_ratio=increase,"
        f"crop={target_w}:{target_h},"
        f"setsar=1,ass={ass_path.name}:fontsdir=../fonts"
    )

    graph = ["-vf", vf_chain]
    crf = "20"
    if sequence:
        from app.services.sequence import build

        graph, duration = build(sequence, input_video, ass_path, target_w, target_h)
        crf = {"draft": "26", "standard": "20", "master": "16"}[sequence.quality]

    cmd = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-i",
        str(input_video.resolve()),
        *graph,
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        crf,
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        "-progress",
        "pipe:1",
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
                        pct = min(
                            99.0, round((int(val) / 1_000_000.0) / duration * 100.0, 1)
                        )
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
