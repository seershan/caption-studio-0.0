"""Local font library. Never use a client filename as a disk path."""
import hashlib
import io
import os
import re
import tempfile
from pathlib import Path
from fastapi import APIRouter, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fontTools.ttLib import TTFont

router = APIRouter(prefix="/api/fonts", tags=["Fonts"])
ROOT = Path(__file__).resolve().parents[2] / "storage" / "fonts"
ROOT.mkdir(parents=True, exist_ok=True)
LIMIT = 16 * 1024 * 1024


def inspect_font(data: bytes, suffix: str) -> dict:
    if suffix not in (".ttf", ".otf") or data[:4] not in (b"OTTO", b"\x00\x01\x00\x00", b"true"):
        raise ValueError("Expected a TTF or OTF font")
    with TTFont(io.BytesIO(data), lazy=False) as font:
        names = font["name"]
        family = (names.getBestFamilyName() or "").strip()
        if not family or re.search(r"[,{}\\\x00-\x1f]", family):
            raise ValueError("Invalid ASS font family")
        if not font.getBestCmap() or not any(k in font for k in ("glyf", "CFF ", "CFF2")):
            raise ValueError("Missing glyphs")
        os2 = font["OS/2"]
        scale = (os2.usWinAscent + os2.usWinDescent) / font["head"].unitsPerEm
        return dict(id=hashlib.sha256(data).hexdigest(), family=family,
                    name=names.getBestFullName() or family, weight=os2.usWeightClass,
                    italic=bool(os2.fsSelection & 1), scale=max(0.7, min(scale, 2.5)))


def locate(key: str) -> Path:
    if re.fullmatch("[a-f0-9]{64}", key):
        for ext in (".ttf", ".otf"):
            path = ROOT / (key + ext)
            if path.is_file() and not path.is_symlink():
                return path
    raise HTTPException(404, "Font unavailable. Upload it again.")


@router.get("")
def list_fonts():
    result = []
    for path in sorted(ROOT.iterdir()):
        if not re.fullmatch(r"[a-f0-9]{64}\.(ttf|otf)", path.name) or path.is_symlink():
            continue
        try:
            info = inspect_font(path.read_bytes(), path.suffix)
            if info["id"] == path.stem:
                result.append(info)
        except Exception:
            continue
    return sorted(result, key=lambda item: item["name"].casefold())


@router.post("/upload")
def upload_font(file: UploadFile):
    data = file.file.read(LIMIT + 1)
    if len(data) > LIMIT:
        raise HTTPException(413, "Maximum font size is 16 MiB")
    ext = Path(file.filename or "").suffix.lower()
    try:
        info = inspect_font(data, ext)
    except Exception as exc:
        raise HTTPException(422, "Use a valid .ttf or .otf with Unicode outlines") from exc
    target = ROOT / (info["id"] + (".otf" if data.startswith(b"OTTO") else ".ttf"))
    if not target.exists():
        with tempfile.NamedTemporaryFile(dir=ROOT.parent, delete=False) as temp:
            temp.write(data)
        try:
            os.replace(temp.name, target)
        finally:
            Path(temp.name).unlink(missing_ok=True)
    return info


@router.get("/{key}/file")
def get_font(key: str):
    path = locate(key)
    return FileResponse(path, media_type="font/" + path.suffix[1:])


@router.delete("/{key}")
def delete_font(key: str):
    try:
        locate(key).unlink()
    except PermissionError as exc:
        raise HTTPException(409, "Font is busy. Wait for rendering to finish.") from exc
    return {"deleted": key}
