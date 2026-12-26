import json
import math
import subprocess
from pathlib import Path


ALLOWED_EXTENSIONS = {".mp4", ".mov", ".mkv", ".webm"}
MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024 * 1024  # 2 GB local limit


def compute_aspect_ratio(width: int, height: int) -> str:
    if not width or not height:
        return "Unknown"
    ratio = width / height
    # Snap common social/standard ratios cleanly
    if abs(ratio - 16 / 9) < 0.05:
        return "16:9"
    if abs(ratio - 9 / 16) < 0.05:
        return "9:16"
    if abs(ratio - 1.0) < 0.05:
        return "1:1"
    if abs(ratio - 4 / 5) < 0.05:
        return "4:5"
    divisor = math.gcd(width, height)
    return f"{width // divisor}:{height // divisor}"


def extract_video_metadata(video_path: Path) -> dict:
    cmd = [
        "ffprobe",
        "-v", "error",
        "-print_format", "json",
        "-show_format",
        "-show_streams",
        str(video_path),
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {result.stderr.strip()}")

    data = json.loads(result.stdout)
    video_stream = next(
        (s for s in data.get("streams", []) if s.get("codec_type") == "video"),
        None,
    )
    if not video_stream:
        raise RuntimeError("No video stream found in file.")

    width = int(video_stream.get("width", 0))
    height = int(video_stream.get("height", 0))
    duration = float(data.get("format", {}).get("duration", 0.0))

    # Parse frame rate like "30000/1001" or "30/1"
    fps = 30.0
    r_frame_rate = video_stream.get("r_frame_rate", "30/1")
    if "/" in r_frame_rate:
        num, den = r_frame_rate.split("/")
        if float(den) != 0:
            fps = round(float(num) / float(den), 2)

    return {
        "width": width,
        "height": height,
        "duration": round(duration, 2),
        "fps": fps,
        "aspect_ratio": compute_aspect_ratio(width, height),
        "file_size": video_path.stat().st_size,
    }