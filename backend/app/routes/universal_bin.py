"""Universal Local Bin: persistent studio-wide folder for evergreen assets."""
import json
import os
import re
import shutil
import subprocess
import tempfile
import urllib.parse
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.models import Sound
from app.routes import audio as audio_routes
from app.routes import fonts as font_routes

router = APIRouter(prefix="/api/universal-bin", tags=["Universal Bin"])

STORAGE_DIR = Path(__file__).resolve().parents[2] / "storage"
DEFAULT_BIN = STORAGE_DIR / "universal_bin"
CONFIG_FILE = STORAGE_DIR / "universal_bin_config.json"

STARTER_FOLDERS = ("Music", "SFX", "B-Roll", "Logos", "Fonts")
IGNORED_NAMES = {"desktop.ini", "thumbs.db", ".ds_store"}
MAX_UPLOAD_BYTES = 1024 * 1024 * 1024  # 1 GiB

AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"}
VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm", ".avi"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"}
FONT_EXTS = {".ttf", ".otf"}
LUT_EXTS = {".cube"}

BLOCKED_WINDOWS_ROOTS = {
    "c:\\windows",
    "c:\\program files",
    "c:\\program files (x86)",
    "c:\\programdata",
}


class BinConfigRequest(BaseModel):
    path: str = ""
    create_if_missing: bool = True


class FolderCreateRequest(BaseModel):
    parent: str = ""
    name: str


class RenameItemRequest(BaseModel):
    path: str
    new_name: str


class MoveItemRequest(BaseModel):
    path: str
    dest_folder: str = ""


class PathRequest(BaseModel):
    path: str


def _ensure_default_bin() -> Path:
    created_fresh = not DEFAULT_BIN.exists()
    DEFAULT_BIN.mkdir(parents=True, exist_ok=True)
    if created_fresh or not any(DEFAULT_BIN.iterdir()):
        for folder in STARTER_FOLDERS:
            (DEFAULT_BIN / folder).mkdir(exist_ok=True)
    return DEFAULT_BIN.resolve()


def _read_config() -> dict:
    if CONFIG_FILE.is_file():
        try:
            data = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception:
            pass
    return {}


def _write_config(cfg: dict) -> None:
    STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=STORAGE_DIR, delete=False
    ) as tmp:
        json.dump(cfg, tmp, indent=2)
        tmp_name = tmp.name
    try:
        os.replace(tmp_name, CONFIG_FILE)
    finally:
        Path(tmp_name).unlink(missing_ok=True)


def get_bin_root() -> tuple[Path, bool]:
    cfg = _read_config()
    custom = str(cfg.get("root_dir") or "").strip()
    if custom:
        p = Path(custom)
        if p.is_dir():
            return p.resolve(), True
    return _ensure_default_bin(), False


def _clean_name(name: str) -> str:
    clean = name.strip()
    if (
        not clean
        or clean in (".", "..")
        or any(ch in clean for ch in ("/", "\\", "\x00", ":", "*", "?", '"', "<", ">", "|"))
    ):
        raise HTTPException(422, "Invalid file or folder name")
    return clean


def safe_resolve(rel_path: str, must_exist: bool = True) -> tuple[Path, Path]:
    root, _ = get_bin_root()
    cleaned = rel_path.replace("\\", "/").strip("/")
    target = (root / cleaned).resolve() if cleaned else root
    if target != root and root not in target.parents:
        raise HTTPException(400, "Path escapes Universal Bin root")
    if must_exist and not target.exists():
        raise HTTPException(404, "Item not found in Universal Bin")
    return root, target


def _classify(ext: str) -> str:
    e = ext.lower()
    if e in AUDIO_EXTS:
        return "audio"
    if e in VIDEO_EXTS:
        return "video"
    if e in IMAGE_EXTS:
        return "image"
    if e in FONT_EXTS:
        return "font"
    if e in LUT_EXTS:
        return "lut"
    return "other"


def _is_visible(p: Path) -> bool:
    name = p.name
    if name.startswith(".") or name.lower() in IGNORED_NAMES:
        return False
    return True


def _serialize_file(root: Path, p: Path) -> dict:
    rel = p.relative_to(root).as_posix()
    stat = p.stat()
    ext = p.suffix.lower()
    return {
        "name": p.name,
        "path": rel,
        "kind": _classify(ext),
        "ext": ext,
        "size": stat.st_size,
        "modified": int(stat.st_mtime),
        "abs_path": str(p),
        "stream_url": "/api/universal-bin/file?path=" + urllib.parse.quote(rel, safe="/"),
    }


def _serialize_folder(root: Path, p: Path) -> dict:
    rel = p.relative_to(root).as_posix()
    count = 0
    try:
        for child in p.iterdir():
            if _is_visible(child):
                count += 1
    except PermissionError:
        pass
    return {
        "name": p.name,
        "path": rel,
        "item_count": count,
    }


@router.get("/config")
def get_config():
    root, is_custom = get_bin_root()
    default_root = _ensure_default_bin()
    return {
        "root": str(root),
        "default_root": str(default_root),
        "is_custom": is_custom,
        "exists": root.is_dir(),
    }


@router.put("/config")
def update_config(req: BinConfigRequest):
    raw = req.path.strip().strip('"').strip("'")
    if not raw:
        _write_config({"root_dir": ""})
        return get_config()

    target = Path(raw).expanduser()
    if not target.is_absolute():
        raise HTTPException(
            422, "Enter a full folder path (e.g. D:\\Studio-Assets)."
        )

    resolved = target.resolve()
    norm = str(resolved).rstrip("\\/").lower()
    # Prevent mounting an entire drive root (e.g. C:\) or Windows system directories
    if len(norm) <= 2 or norm in BLOCKED_WINDOWS_ROOTS or any(
        norm.startswith(b + "\\") for b in BLOCKED_WINDOWS_ROOTS
    ):
        raise HTTPException(
            400, "Choose a dedicated asset folder instead of a drive root or system folder."
        )

    if not resolved.exists():
        if req.create_if_missing and resolved.parent.is_dir():
            try:
                resolved.mkdir(parents=True, exist_ok=True)
            except OSError as exc:
                raise HTTPException(400, f"Cannot create folder: {exc}") from exc
        else:
            raise HTTPException(404, f"Folder does not exist: {resolved}")

    if not resolved.is_dir():
        raise HTTPException(400, "Selected path is not a folder.")

    _write_config({"root_dir": str(resolved)})
    return get_config()


@router.get("/items")
def list_items(
    path: str = Query(default=""),
    q: str = Query(default="", max_length=100),
    kind: str = Query(default="all", max_length=20),
):
    root, target = safe_resolve(path, must_exist=True)
    if not target.is_dir():
        raise HTTPException(400, "Target path is not a folder")

    q_norm = q.strip().casefold()
    kind_norm = kind.strip().casefold()

    folders: list[dict] = []
    files: list[dict] = []

    if q_norm or (kind_norm and kind_norm != "all"):
        # Search recursively inside the current folder when filtering or searching
        for dirpath, dirnames, filenames in os.walk(target):
            dirnames[:] = sorted(
                d for d in dirnames if not d.startswith(".") and d.lower() not in IGNORED_NAMES
            )
            base = Path(dirpath)
            if not kind_norm or kind_norm == "all":
                for d in dirnames:
                    if q_norm and q_norm in d.casefold():
                        folders.append(_serialize_folder(root, base / d))
            for fn in sorted(filenames):
                fp = base / fn
                if not _is_visible(fp):
                    continue
                if q_norm and q_norm not in fn.casefold():
                    continue
                item_kind = _classify(fp.suffix)
                if kind_norm and kind_norm != "all" and item_kind != kind_norm:
                    continue
                try:
                    files.append(_serialize_file(root, fp))
                except OSError:
                    continue
                if len(files) >= 300:
                    break
            if len(files) >= 300:
                break
    else:
        try:
            entries = sorted(target.iterdir(), key=lambda p: p.name.casefold())
        except PermissionError as exc:
            raise HTTPException(403, "Cannot read folder permissions") from exc

        for entry in entries:
            if not _is_visible(entry):
                continue
            try:
                if entry.is_dir():
                    folders.append(_serialize_folder(root, entry))
                elif entry.is_file():
                    files.append(_serialize_file(root, entry))
            except OSError:
                continue

    rel_cur = "" if target == root else target.relative_to(root).as_posix()
    breadcrumbs = [{"name": "Universal Bin", "path": ""}]
    if rel_cur:
        acc = []
        for part in rel_cur.split("/"):
            acc.append(part)
            breadcrumbs.append({"name": part, "path": "/".join(acc)})

    # Also return top-level + current subfolders as quick move targets
    all_folders = [{"name": "Universal Bin (Root)", "path": ""}]
    for dirpath, dirnames, _ in os.walk(root):
        dirnames[:] = sorted(
            d for d in dirnames if not d.startswith(".") and d.lower() not in IGNORED_NAMES
        )
        base = Path(dirpath)
        for d in dirnames:
            rel_d = (base / d).relative_to(root).as_posix()
            all_folders.append({"name": rel_d, "path": rel_d})
            if len(all_folders) >= 80:
                break
        if len(all_folders) >= 80:
            break

    return {
        "root": str(root),
        "current_path": rel_cur,
        "breadcrumbs": breadcrumbs,
        "folders": folders,
        "files": files,
        "all_folders": all_folders,
    }


@router.post("/folder")
def create_folder(req: FolderCreateRequest):
    root, parent = safe_resolve(req.parent, must_exist=True)
    if not parent.is_dir():
        raise HTTPException(400, "Parent is not a folder")
    name = _clean_name(req.name)
    dest = parent / name
    if dest.exists():
        raise HTTPException(409, "A folder or file with that name already exists")
    dest.mkdir(parents=False, exist_ok=False)
    return _serialize_folder(root, dest)


@router.post("/upload")
def upload_file(
    file: UploadFile = File(...),
    path: str = Form(default=""),
):
    root, folder = safe_resolve(path, must_exist=True)
    if not folder.is_dir():
        raise HTTPException(400, "Destination is not a folder")

    raw_name = Path(file.filename or "asset").name
    clean = _clean_name(raw_name)
    dest = folder / clean

    # Avoid overwriting existing files silently
    stem, ext = dest.stem, dest.suffix
    idx = 1
    while dest.exists():
        dest = folder / f"{stem}_{idx}{ext}"
        idx += 1

    written = 0
    try:
        with dest.open("wb") as out:
            while chunk := file.file.read(1024 * 1024):
                written += len(chunk)
                if written > MAX_UPLOAD_BYTES:
                    raise HTTPException(413, "Maximum file size is 1 GiB")
                out.write(chunk)
    except HTTPException:
        dest.unlink(missing_ok=True)
        raise
    except OSError as exc:
        dest.unlink(missing_ok=True)
        raise HTTPException(500, f"Could not save file: {exc}") from exc

    return _serialize_file(root, dest)


@router.patch("/rename")
def rename_item(req: RenameItemRequest):
    root, target = safe_resolve(req.path, must_exist=True)
    if target == root:
        raise HTTPException(400, "Cannot rename the root Universal Bin folder")
    new_name = _clean_name(req.new_name)
    dest = target.parent / new_name
    if dest.exists() and dest != target:
        raise HTTPException(409, "An item with that name already exists")
    try:
        target.rename(dest)
    except PermissionError as exc:
        raise HTTPException(409, "File is in use. Close preview and retry.") from exc
    return (
        _serialize_folder(root, dest)
        if dest.is_dir()
        else _serialize_file(root, dest)
    )


@router.post("/move")
def move_item(req: MoveItemRequest):
    root, target = safe_resolve(req.path, must_exist=True)
    if target == root:
        raise HTTPException(400, "Cannot move the root folder")
    _, dest_dir = safe_resolve(req.dest_folder, must_exist=True)
    if not dest_dir.is_dir():
        raise HTTPException(400, "Destination must be a folder")
    if target.is_dir() and (dest_dir == target or target in dest_dir.parents):
        raise HTTPException(400, "Cannot move a folder into itself")

    dest = dest_dir / target.name
    if dest.exists():
        raise HTTPException(409, "Destination already contains an item with that name")
    try:
        shutil.move(str(target), str(dest))
    except PermissionError as exc:
        raise HTTPException(409, "Item is currently in use.") from exc
    return (
        _serialize_folder(root, dest)
        if dest.is_dir()
        else _serialize_file(root, dest)
    )


@router.delete("/item")
def delete_item(path: str = Query(...)):
    root, target = safe_resolve(path, must_exist=True)
    if target == root:
        raise HTTPException(400, "Cannot delete the root Universal Bin folder")
    try:
        if target.is_dir():
            shutil.rmtree(target)
        else:
            target.unlink()
    except PermissionError as exc:
        raise HTTPException(409, "Item is currently in use. Close preview and retry.") from exc
    return {"deleted": path}


@router.get("/file")
def stream_file(path: str = Query(...)):
    _, target = safe_resolve(path, must_exist=True)
    if not target.is_file():
        raise HTTPException(404, "File not found")
    return FileResponse(target)


@router.post("/stage-audio")
def stage_audio_for_timeline(req: PathRequest, db: Session = Depends(get_db)):
    """Register a Universal Bin audio file into NewCaps' native audio engine (no duplicates)."""
    _, target = safe_resolve(req.path, must_exist=True)
    if not target.is_file() or target.suffix.lower() not in AUDIO_EXTS:
        raise HTTPException(422, "Select a supported audio file (.mp3, .wav, .m4a, .aac, .ogg, .flac)")

    stat = target.stat()
    fingerprint = f"newcaps-ubin|{target.resolve()}|{stat.st_size}|{stat.st_mtime_ns}"
    key = str(uuid.uuid5(uuid.NAMESPACE_URL, fingerprint))
    out_path = audio_routes.asset(key)

    existing = db.get(Sound, key)
    if existing and out_path.is_file():
        return existing

    try:
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-y",
                "-nostdin",
                "-i",
                str(target),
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
                str(out_path),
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
                    str(out_path),
                ]
            )
        )
    except (subprocess.CalledProcessError, ValueError) as exc:
        out_path.unlink(missing_ok=True)
        raise HTTPException(422, "Could not decode this audio file with FFmpeg") from exc

    if existing:
        existing.name = target.name
        existing.duration = duration
        db.commit()
        db.refresh(existing)
        return existing

    sound = Sound(id=key, name=target.name, duration=duration)
    db.add(sound)
    db.commit()
    db.refresh(sound)
    return sound


@router.post("/install-font")
def install_font_from_bin(req: PathRequest):
    """Install a .ttf/.otf font directly from the Universal Bin into NewCaps' font library."""
    _, target = safe_resolve(req.path, must_exist=True)
    if not target.is_file() or target.suffix.lower() not in FONT_EXTS:
        raise HTTPException(422, "Select a .ttf or .otf font file")

    data = target.read_bytes()
    if len(data) > font_routes.LIMIT:
        raise HTTPException(413, "Maximum font size is 16 MiB")

    try:
        return font_routes._save_font_bytes(
            data,
            target.suffix.lower(),
            {"source": "upload", "label": target.stem},
        )
    except Exception as exc:
        raise HTTPException(422, "Invalid .ttf or .otf font file") from exc