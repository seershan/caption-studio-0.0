"""Local, Google Fonts API, and Apple-matched font library."""
import hashlib
import io
import json
import os
import re
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from fontTools.ttLib import TTFont
from pydantic import BaseModel

router = APIRouter(prefix="/api/fonts", tags=["Fonts"])
BACKEND_ROOT = Path(__file__).resolve().parents[2]
ROOT = BACKEND_ROOT / "storage" / "fonts"
ROOT.mkdir(parents=True, exist_ok=True)
META_FILE = ROOT / "_font_meta.json"
CATALOG_CACHE = ROOT / "_google_catalog.json"
CATALOG_TTL = 60 * 60 * 24  # 24 hours
LIMIT = 16 * 1024 * 1024

_catalog_mem: dict | None = None

# Rich fallback catalog used when GOOGLE_FONTS_API_KEY is not configured.
# Any Google Font name can still be installed on demand via Google's TrueType endpoint.
CURATED_GOOGLE_FONTS: list[dict] = [
    {"family": "Inter", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Montserrat", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Poppins", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Plus Jakarta Sans", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "DM Sans", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Space Grotesk", "category": "sans-serif", "variants": ["regular", "600", "700"]},
    {"family": "Outfit", "category": "sans-serif", "variants": ["regular", "600", "700"]},
    {"family": "Sora", "category": "sans-serif", "variants": ["regular", "600", "700"]},
    {"family": "Manrope", "category": "sans-serif", "variants": ["regular", "600", "700"]},
    {"family": "Instrument Sans", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Bricolage Grotesque", "category": "sans-serif", "variants": ["regular", "600", "700"]},
    {"family": "Syne", "category": "sans-serif", "variants": ["regular", "600", "700"]},
    {"family": "Rubik", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Work Sans", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Nunito", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Roboto", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Open Sans", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Lato", "category": "sans-serif", "variants": ["regular", "700", "italic"]},
    {"family": "Raleway", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Mulish", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Figtree", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Onest", "category": "sans-serif", "variants": ["regular", "600", "700"]},
    {"family": "Urbanist", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Lexend", "category": "sans-serif", "variants": ["regular", "600", "700"]},
    {"family": "Geist", "category": "sans-serif", "variants": ["regular", "600", "700"]},
    {"family": "Barlow", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Barlow Condensed", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Oswald", "category": "sans-serif", "variants": ["regular", "600", "700"]},
    {"family": "Archivo Black", "category": "sans-serif", "variants": ["regular"]},
    {"family": "Kanit", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Chakra Petch", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Exo 2", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Josefin Sans", "category": "sans-serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Quicksand", "category": "sans-serif", "variants": ["regular", "600", "700"]},
    {"family": "Fredoka", "category": "sans-serif", "variants": ["regular", "600", "700"]},
    {"family": "Bebas Neue", "category": "display", "variants": ["regular"]},
    {"family": "Anton", "category": "display", "variants": ["regular"]},
    {"family": "Bangers", "category": "display", "variants": ["regular"]},
    {"family": "Righteous", "category": "display", "variants": ["regular"]},
    {"family": "Titan One", "category": "display", "variants": ["regular"]},
    {"family": "Bungee", "category": "display", "variants": ["regular"]},
    {"family": "Luckiest Guy", "category": "display", "variants": ["regular"]},
    {"family": "Unbounded", "category": "display", "variants": ["regular", "600", "700"]},
    {"family": "Climate Crisis", "category": "display", "variants": ["regular"]},
    {"family": "Abril Fatface", "category": "display", "variants": ["regular"]},
    {"family": "Lobster", "category": "display", "variants": ["regular"]},
    {"family": "Lilita One", "category": "display", "variants": ["regular"]},
    {"family": "Bowlby One SC", "category": "display", "variants": ["regular"]},
    {"family": "Black Ops One", "category": "display", "variants": ["regular"]},
    {"family": "Russo One", "category": "display", "variants": ["regular"]},
    {"family": "Cinzel", "category": "serif", "variants": ["regular", "600", "700"]},
    {"family": "Playfair Display", "category": "serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Newsreader", "category": "serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Instrument Serif", "category": "serif", "variants": ["regular", "italic"]},
    {"family": "Fraunces", "category": "serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Cormorant Garamond", "category": "serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "DM Serif Display", "category": "serif", "variants": ["regular", "italic"]},
    {"family": "Libre Baskerville", "category": "serif", "variants": ["regular", "700", "italic"]},
    {"family": "Lora", "category": "serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Merriweather", "category": "serif", "variants": ["regular", "700", "italic"]},
    {"family": "EB Garamond", "category": "serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Bodoni Moda", "category": "serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Spectral", "category": "serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Crimson Pro", "category": "serif", "variants": ["regular", "600", "700", "italic"]},
    {"family": "JetBrains Mono", "category": "monospace", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Fira Code", "category": "monospace", "variants": ["regular", "600", "700"]},
    {"family": "Space Mono", "category": "monospace", "variants": ["regular", "700", "italic"]},
    {"family": "IBM Plex Mono", "category": "monospace", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Source Code Pro", "category": "monospace", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Roboto Mono", "category": "monospace", "variants": ["regular", "600", "700", "italic"]},
    {"family": "Spline Sans Mono", "category": "monospace", "variants": ["regular", "600", "700"]},
    {"family": "Inconsolata", "category": "monospace", "variants": ["regular", "600", "700"]},
    {"family": "Permanent Marker", "category": "handwriting", "variants": ["regular"]},
    {"family": "Caveat", "category": "handwriting", "variants": ["regular", "600", "700"]},
    {"family": "Pacifico", "category": "handwriting", "variants": ["regular"]},
    {"family": "Shadows Into Light", "category": "handwriting", "variants": ["regular"]},
    {"family": "Kalam", "category": "handwriting", "variants": ["regular", "700"]},
    {"family": "Patrick Hand", "category": "handwriting", "variants": ["regular"]},
    {"family": "Dancing Script", "category": "handwriting", "variants": ["regular", "600", "700"]},
    {"family": "Indie Flower", "category": "handwriting", "variants": ["regular"]},
]


class GoogleInstallRequest(BaseModel):
    family: str
    variant: str = "700"
    source: str = "google"
    label: Optional[str] = None


def _get_env_value(key: str) -> str:
    val = os.environ.get(key, "").strip()
    if val:
        return val
    env_path = BACKEND_ROOT / ".env"
    if env_path.is_file():
        try:
            for raw in env_path.read_text(encoding="utf-8").splitlines():
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                if k.strip() == key:
                    return v.strip().strip('"').strip("'")
        except Exception:
            pass
    return ""


def _read_meta() -> dict:
    if META_FILE.is_file():
        try:
            data = json.loads(META_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception:
            pass
    return {}


def _write_meta(meta: dict) -> None:
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=ROOT.parent, delete=False
    ) as temp:
        json.dump(meta, temp, indent=2)
        temp_name = temp.name
    try:
        os.replace(temp_name, META_FILE)
    finally:
        Path(temp_name).unlink(missing_ok=True)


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
        return dict(
            id=hashlib.sha256(data).hexdigest(),
            family=family,
            name=names.getBestFullName() or family,
            weight=os2.usWeightClass,
            italic=bool(os2.fsSelection & 1),
            scale=max(0.7, min(scale, 2.5)),
        )


def _save_font_bytes(data: bytes, suffix: str, meta_entry: dict | None = None) -> dict:
    info = inspect_font(data, suffix)
    target = ROOT / (info["id"] + (".otf" if data.startswith(b"OTTO") else ".ttf"))
    if not target.exists():
        with tempfile.NamedTemporaryFile(dir=ROOT.parent, delete=False) as temp:
            temp.write(data)
            temp_name = temp.name
        try:
            os.replace(temp_name, target)
        finally:
            Path(temp_name).unlink(missing_ok=True)

    meta = _read_meta()
    if meta_entry:
        meta[info["id"]] = meta_entry
        _write_meta(meta)
    stored = meta.get(info["id"], {})
    return {
        **info,
        "source": stored.get("source", "upload"),
        "googleFamily": stored.get("googleFamily"),
        "variant": stored.get("variant"),
        "label": stored.get("label") or info["name"],
    }


def locate(key: str) -> Path:
    if re.fullmatch("[a-f0-9]{64}", key):
        for ext in (".ttf", ".otf"):
            path = ROOT / (key + ext)
            if path.is_file() and not path.is_symlink():
                return path
    raise HTTPException(404, "Font unavailable. Upload it again.")


def _load_google_catalog() -> dict:
    global _catalog_mem
    now = time.time()
    api_key = _get_env_value("GOOGLE_FONTS_API_KEY")

    if _catalog_mem and now - _catalog_mem.get("ts", 0) < CATALOG_TTL:
        if not api_key or _catalog_mem.get("source") == "api":
            return _catalog_mem

    if api_key and CATALOG_CACHE.is_file():
        try:
            cached = json.loads(CATALOG_CACHE.read_text(encoding="utf-8"))
            if cached.get("source") == "api" and now - cached.get("ts", 0) < CATALOG_TTL:
                _catalog_mem = cached
                return cached
        except Exception:
            pass

    if api_key:
        url = (
            "https://www.googleapis.com/webfonts/v1/webfonts?sort=popularity&key="
            + urllib.parse.quote(api_key, safe="")
        )
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "NewCapsStudio/1.0"})
            with urllib.request.urlopen(req, timeout=15) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            items = []
            for item in raw.get("items", []):
                fam = str(item.get("family") or "").strip()
                if not fam:
                    continue
                files = item.get("files") or {}
                safe_files = {
                    k: v.replace("http://", "https://")
                    for k, v in files.items()
                    if isinstance(v, str)
                }
                items.append(
                    {
                        "family": fam,
                        "category": str(item.get("category") or "sans-serif"),
                        "variants": list(item.get("variants") or ["regular"]),
                        "files": safe_files,
                    }
                )
            if items:
                payload = {"ts": now, "source": "api", "items": items}
                _catalog_mem = payload
                try:
                    CATALOG_CACHE.write_text(json.dumps(payload), encoding="utf-8")
                except Exception:
                    pass
                return payload
        except Exception:
            pass

    payload = {"ts": now, "source": "curated", "items": CURATED_GOOGLE_FONTS}
    _catalog_mem = payload
    return payload


def _pick_variant_url(files: dict, variant: str) -> str | None:
    if not files:
        return None
    prefs = [variant]
    if variant == "700":
        prefs += ["600", "800", "500", "regular"]
    elif variant == "600":
        prefs += ["700", "500", "regular"]
    elif variant == "italic":
        prefs += ["400italic", "regular"]
    else:
        prefs += ["regular", "400", "500", "700"]
    for key in prefs:
        if key in files:
            return files[key]
    return next(iter(files.values()), None)


def _resolve_ttf_via_css(family: str, variant: str) -> str | None:
    """Resolve a direct static .ttf URL from Google Fonts CSS without needing an API key."""
    is_italic = "italic" in variant.lower()
    weight_match = re.search(r"\d{3}", variant)
    weight = weight_match.group(0) if weight_match else "400"

    q_fam = urllib.parse.quote_plus(family)
    candidates = []
    if is_italic:
        candidates.append(
            f"https://fonts.googleapis.com/css2?family={q_fam}:ital,wght@1,{weight}"
        )
        candidates.append(f"https://fonts.googleapis.com/css?family={q_fam}:{weight}i")
    else:
        candidates.append(f"https://fonts.googleapis.com/css2?family={q_fam}:wght@{weight}")
        candidates.append(f"https://fonts.googleapis.com/css?family={q_fam}:{weight}")
    candidates.append(f"https://fonts.googleapis.com/css2?family={q_fam}")
    candidates.append(f"https://fonts.googleapis.com/css?family={q_fam}")

    # Legacy User-Agent causes Google Fonts to serve static TrueType (.ttf) URLs
    headers = {"User-Agent": "NewCapsStudio/1.0 (Windows NT 6.1)"}
    ttf_re = re.compile(r"url\((https://fonts\.gstatic\.com/[^)]+\.(?:ttf|otf))\)")

    for css_url in candidates:
        try:
            req = urllib.request.Request(css_url, headers=headers)
            with urllib.request.urlopen(req, timeout=12) as resp:
                css_text = resp.read().decode("utf-8", errors="ignore")
            matches = ttf_re.findall(css_text)
            if matches:
                # Google returns subsets in order; last block is usually Latin
                return matches[-1]
        except Exception:
            continue
    return None


def _download_gstatic_font(url: str) -> bytes:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or parsed.hostname not in (
        "fonts.gstatic.com",
        "fonts.googleapis.com",
    ):
        raise HTTPException(400, "Refused untrusted font download host")
    req = urllib.request.Request(url, headers={"User-Agent": "NewCapsStudio/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = resp.read(LIMIT + 1)
    except urllib.error.URLError as exc:
        raise HTTPException(502, "Could not reach Google Fonts. Check internet connection.") from exc
    if len(data) > LIMIT:
        raise HTTPException(413, "Font exceeds 16 MiB limit")
    return data


@router.get("")
def list_fonts():
    meta = _read_meta()
    result = []
    for path in sorted(ROOT.iterdir()):
        if not re.fullmatch(r"[a-f0-9]{64}\.(ttf|otf)", path.name) or path.is_symlink():
            continue
        try:
            info = inspect_font(path.read_bytes(), path.suffix)
            if info["id"] == path.stem:
                stored = meta.get(info["id"], {})
                result.append(
                    {
                        **info,
                        "source": stored.get("source", "upload"),
                        "googleFamily": stored.get("googleFamily"),
                        "variant": stored.get("variant"),
                        "label": stored.get("label") or info["name"],
                    }
                )
        except Exception:
            continue
    return sorted(result, key=lambda item: item["label"].casefold())


@router.get("/google")
def list_google_fonts(
    q: str = Query(default="", max_length=80),
    category: str = Query(default="all", max_length=32),
):
    catalog = _load_google_catalog()
    meta = _read_meta()

    # Map installed (family, variant) and family -> fontId for instant UI badges
    installed_by_family: dict[str, str] = {}
    for fid, m in meta.items():
        gf = str(m.get("googleFamily") or "").casefold()
        if gf and ((ROOT / f"{fid}.ttf").is_file() or (ROOT / f"{fid}.otf").is_file()):
            installed_by_family[gf] = fid

    q_norm = q.strip().casefold()
    cat_norm = category.strip().casefold()

    filtered = []
    for item in catalog["items"]:
        if cat_norm and cat_norm != "all" and item["category"].casefold() != cat_norm:
            continue
        if q_norm and q_norm not in item["family"].casefold():
            continue
        filtered.append(
            {
                "family": item["family"],
                "category": item["category"],
                "variants": item.get("variants", ["regular"]),
                "installedId": installed_by_family.get(item["family"].casefold()),
            }
        )

    return {
        "source": catalog["source"],
        "hasApiKey": bool(_get_env_value("GOOGLE_FONTS_API_KEY")),
        "total": len(filtered),
        "items": filtered,
    }


@router.post("/google/install")
def install_google_font(req: GoogleInstallRequest):
    family = req.family.strip()
    variant = req.variant.strip() or "700"
    source = req.source if req.source in ("google", "apple") else "google"
    if not family or len(family) > 100 or re.search(r"[,{}\\\x00-\x1f]", family):
        raise HTTPException(422, "Invalid font family name")

    # 1. Reuse existing downloaded file if same family + variant + source is already cached locally
    meta = _read_meta()
    for fid, m in meta.items():
        if (
            str(m.get("googleFamily") or "").casefold() == family.casefold()
            and str(m.get("variant") or "") == variant
            and str(m.get("source") or "google") == source
        ):
            for ext in (".ttf", ".otf"):
                path = ROOT / (fid + ext)
                if path.is_file():
                    try:
                        info = inspect_font(path.read_bytes(), ext)
                        return {
                            **info,
                            "source": source,
                            "googleFamily": family,
                            "variant": variant,
                            "label": m.get("label") or info["name"],
                        }
                    except Exception:
                        pass

    # 2. Resolve direct .ttf URL from API catalog or Google Fonts CSS
    ttf_url = None
    catalog = _load_google_catalog()
    for item in catalog["items"]:
        if item["family"].casefold() == family.casefold():
            ttf_url = _pick_variant_url(item.get("files") or {}, variant)
            break

    if not ttf_url:
        ttf_url = _resolve_ttf_via_css(family, variant)

    if not ttf_url:
        raise HTTPException(
            404,
            f"Could not download TrueType font for '{family}'. Check the spelling or internet connection.",
        )

    data = _download_gstatic_font(ttf_url)
    suffix = ".otf" if data.startswith(b"OTTO") else ".ttf"
    try:
        return _save_font_bytes(
            data,
            suffix,
            {
                "source": source,
                "googleFamily": family,
                "variant": variant,
                "label": req.label or f"{family} ({variant})",
            },
        )
    except Exception as exc:
        raise HTTPException(422, f"Downloaded font '{family}' is not valid TTF/OTF") from exc


@router.post("/upload")
def upload_font(file: UploadFile):
    data = file.file.read(LIMIT + 1)
    if len(data) > LIMIT:
        raise HTTPException(413, "Maximum font size is 16 MiB")
    ext = Path(file.filename or "").suffix.lower()
    try:
        return _save_font_bytes(data, ext, {"source": "upload"})
    except Exception as exc:
        raise HTTPException(422, "Use a valid .ttf or .otf with Unicode outlines") from exc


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
    meta = _read_meta()
    if key in meta:
        meta.pop(key, None)
        _write_meta(meta)
    return {"deleted": key}