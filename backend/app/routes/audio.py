import re
import subprocess
import uuid
from pathlib import Path
import numpy as np
from fastapi import APIRouter, Depends, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.models import Project, Sound, EditState

router = APIRouter(prefix="/api", tags=["Sound"])
ROOT = Path(__file__).resolve().parents[2] / "storage" / "audio"
ROOT.mkdir(exist_ok=True, parents=True)


class SilenceDetectRequest(BaseModel):
    noise_db: float = Field(default=-35.0, ge=-70.0, le=-5.0)
    min_duration: float = Field(default=0.45, ge=0.1, le=10.0)
    padding: float = Field(default=0.08, ge=0.0, le=1.0)


def asset(key):
    return ROOT / (str(uuid.UUID(str(key))) + ".m4a")


def probe(path):
    return subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "a:0",
            "-show_entries",
            "stream=index",
            "-of",
            "csv=p=0",
            str(path),
        ]
    ).strip()


@router.get("/audio")
def library(db: Session = Depends(get_db)):
    return db.query(Sound).order_by(Sound.name).all()


@router.post("/audio")
def upload(file: UploadFile, db: Session = Depends(get_db)):
    name = Path(file.filename or "").name
    ext = Path(name).suffix.lower()
    if ext not in {".mp3", ".wav", ".aac", ".m4a", ".ogg"}:
        raise HTTPException(422, "Unsupported audio type")
    key = str(uuid.uuid4())
    raw = ROOT / (key + ".input" + ext)
    path = asset(key)
    try:
        with raw.open("wb") as out:
            while chunk := file.file.read(1024 * 1024):
                if out.tell() + len(chunk) > 512 * 1024**2:
                    raise HTTPException(413, "Maximum audio size is 512 MiB")
                out.write(chunk)
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-nostdin",
                "-protocol_whitelist",
                "file",
                "-f",
                {
                    ".mp3": "mp3",
                    ".wav": "wav",
                    ".aac": "aac",
                    ".m4a": "mov",
                    ".ogg": "ogg",
                }[ext],
                "-i",
                str(raw),
                "-map",
                "0:a:0",
                "-ac",
                "2",
                "-ar",
                "48000",
                "-c:a",
                "aac",
                "-b:a",
                "256k",
                str(path),
            ],
            check=True,
        )
        duration = float(
            subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-show_entries",
                    "format=duration",
                    "-of",
                    "csv=p=0",
                    str(path),
                ]
            )
        )
        sound = Sound(id=key, name=name, duration=duration)
        db.add(sound)
        db.commit()
        db.refresh(sound)
        return sound
    except (subprocess.CalledProcessError, ValueError):
        path.unlink(missing_ok=True)
        raise HTTPException(422, "Cannot decode audio")
    finally:
        raw.unlink(missing_ok=True)


@router.delete("/audio/{key}")
def delete(key: str, db: Session = Depends(get_db)):
    row = db.get(Sound, key)
    if not row:
        raise HTTPException(404, "Missing audio")
    for state in db.query(EditState):
        if any(c.get("asset") == key for c in state.data.get("audio", [])):
            raise HTTPException(
                409, "Remove clips referencing this asset and save first"
            )
    try:
        asset(key).unlink(missing_ok=True)
    except PermissionError:
        raise HTTPException(409, "Close audio preview and retry")
    db.delete(row)
    db.commit()
    return {"deleted": key}


def peaks(path):
    if not probe(path):
        return []
    result = []
    with subprocess.Popen(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(path),
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "f32le",
            "-",
        ],
        stdout=subprocess.PIPE,
    ) as proc:
        while data := proc.stdout.read(64000):
            samples = np.frombuffer(data, dtype="<f4")
            result.extend(
                np.abs(np.pad(samples, (0, -len(samples) % 160)))
                .reshape(-1, 160)
                .max(1)
                .round(4)
                .tolist()
            )
    return result


@router.get("/audio/{key}/waveform")
def sound_wave(key: str, db: Session = Depends(get_db)):
    if not db.get(Sound, key):
        raise HTTPException(404, "Missing audio")
    return peaks(asset(key))


@router.get("/projects/{key}/waveform")
def video_wave(key: str, db: Session = Depends(get_db)):
    project = db.get(Project, key)
    if not project or not project.video_path:
        raise HTTPException(404, "Missing video")
    return peaks(project.video_path)


@router.post("/projects/{key}/detect-silences")
def detect_silences(
    key: str, req: SilenceDetectRequest, db: Session = Depends(get_db)
):
    project = db.get(Project, key)
    if not project or not project.video_path:
        raise HTTPException(404, "Missing video")

    video_path = Path(project.video_path)
    if not video_path.is_file():
        raise HTTPException(404, "Video file not found on disk")

    if not probe(video_path):
        return {
            "has_audio": False,
            "silences": [],
            "count": 0,
            "total_duration": 0.0,
        }

    duration = float(project.duration or 0.0)
    if duration <= 0:
        try:
            duration = float(
                subprocess.check_output(
                    [
                        "ffprobe",
                        "-v",
                        "error",
                        "-show_entries",
                        "format=duration",
                        "-of",
                        "csv=p=0",
                        str(video_path),
                    ]
                )
            )
        except Exception:
            duration = 0.0

    af = f"silencedetect=noise={req.noise_db:.1f}dB:d={req.min_duration:.3f}"
    proc = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-nostats",
            "-i",
            str(video_path),
            "-vn",
            "-af",
            af,
            "-f",
            "null",
            "-",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="ignore",
    )

    if proc.returncode != 0:
        raise HTTPException(500, "FFmpeg silence detection failed")

    start_re = re.compile(r"silence_start:\s*([0-9.eE+-]+)")
    end_re = re.compile(r"silence_end:\s*([0-9.eE+-]+)")

    raw_spans: list[tuple[float, float]] = []
    cur_start: float | None = None

    for line in proc.stderr.splitlines():
        m_start = start_re.search(line)
        if m_start:
            cur_start = max(0.0, float(m_start.group(1)))
            continue
        m_end = end_re.search(line)
        if m_end and cur_start is not None:
            end_t = float(m_end.group(1))
            if end_t > cur_start:
                raw_spans.append((cur_start, end_t))
            cur_start = None

    # Handle trailing silence running to the end of the file
    if cur_start is not None and duration > cur_start:
        raw_spans.append((cur_start, duration))

    # Apply speech-safe padding on sides adjacent to speech
    pad = req.padding
    padded: list[tuple[float, float]] = []
    for s, e in raw_spans:
        cut_s = 0.0 if s <= 0.02 else s + pad
        cut_e = duration if (duration > 0 and e >= duration - 0.02) else e - pad
        if cut_e - cut_s >= 0.05:
            if padded and cut_s <= padded[-1][1]:
                padded[-1] = (padded[-1][0], max(padded[-1][1], cut_e))
            else:
                padded.append((cut_s, cut_e))

    silences = [
        {"start": round(s, 3), "end": round(e, 3), "duration": round(e - s, 3)}
        for s, e in padded
    ]
    total = round(sum(e - s for s, e in padded), 3)

    return {
        "has_audio": True,
        "silences": silences,
        "count": len(silences),
        "total_duration": total,
    }


@router.get("/projects/{key}/filmstrip")
def filmstrip(key: str, db: Session = Depends(get_db)):
    from fastapi.responses import Response

    project = db.get(Project, key)
    if not project or not project.video_path:
        raise HTTPException(404, "Missing source")
    duration = max(project.duration or 1, 0.01)
    vf = (
        f"fps={24/duration:.9f}:start_time=0:round=up,scale=112:64:force_original_aspect_ratio=increase,"
        "crop=112:64,tile=24x1"
    )
    image = subprocess.check_output(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-threads",
            "2",
            "-i",
            project.video_path,
            "-an",
            "-vf",
            vf,
            "-frames:v",
            "1",
            "-c:v",
            "mjpeg",
            "-f",
            "image2pipe",
            "-",
        ]
    )
    return Response(
        image,
        media_type="image/jpeg",
        headers={"Cache-Control": "private, max-age=86400"},
    )