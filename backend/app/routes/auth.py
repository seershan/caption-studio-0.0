"""Authentication: Email/Password (scrypt) + Google OAuth 2.0 + HttpOnly JWT cookies."""
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import CURRENT_USER_ID, get_db
from app.models.models import Preset, Project, Template, User

router = APIRouter(prefix="/api/auth", tags=["Auth"])

BACKEND_ROOT = Path(__file__).resolve().parents[2]
SECRET_FILE = BACKEND_ROOT / "storage" / ".jwt_secret"
COOKIE_NAME = "nc_session"
SESSION_TTL = 60 * 60 * 24 * 14  # 14 days

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_rate_buckets: dict[str, list[float]] = defaultdict(list)
_jwt_secret_cache: str | None = None


class SignupRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(min_length=3, max_length=160)
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=160)
    password: str = Field(min_length=1, max_length=128)


class GoogleAuthRequest(BaseModel):
    credential: str = Field(min_length=20)


class ProfileUpdateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class PasswordChangeRequest(BaseModel):
    current_password: Optional[str] = None
    new_password: str = Field(min_length=8, max_length=128)


def _get_env(key: str) -> str:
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


def _jwt_secret() -> str:
    global _jwt_secret_cache
    env_secret = _get_env("JWT_SECRET")
    if env_secret and len(env_secret) >= 24 and "generate_a_long_random" not in env_secret:
        return env_secret
    if _jwt_secret_cache:
        return _jwt_secret_cache
    SECRET_FILE.parent.mkdir(parents=True, exist_ok=True)
    if SECRET_FILE.is_file():
        saved = SECRET_FILE.read_text(encoding="utf-8").strip()
        if len(saved) >= 32:
            _jwt_secret_cache = saved
            return saved
    generated = secrets.token_hex(32)
    SECRET_FILE.write_text(generated, encoding="utf-8")
    _jwt_secret_cache = generated
    return generated


def _b64u_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64u_decode(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def create_session_token(user: User) -> str:
    now = int(time.time())
    header = _b64u_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    payload = _b64u_encode(
        json.dumps(
            {"sub": user.id, "email": user.email, "iat": now, "exp": now + SESSION_TTL},
            separators=(",", ":"),
        ).encode()
    )
    signing_input = f"{header}.{payload}".encode("ascii")
    sig = hmac.new(_jwt_secret().encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header}.{payload}.{_b64u_encode(sig)}"


def decode_session_token(token: str) -> str | None:
    if not token or token.count(".") != 2:
        return None
    try:
        header_b64, payload_b64, sig_b64 = token.split(".")
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(
            _jwt_secret().encode("utf-8"), signing_input, hashlib.sha256
        ).digest()
        if not hmac.compare_digest(_b64u_decode(sig_b64), expected_sig):
            return None
        payload = json.loads(_b64u_decode(payload_b64).decode("utf-8"))
        if int(payload.get("exp", 0)) <= int(time.time()):
            return None
        sub = payload.get("sub")
        return str(sub) if isinstance(sub, str) and sub else None
    except Exception:
        return None


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1, dklen=32
    )
    return f"scrypt${_b64u_encode(salt)}${_b64u_encode(dk)}"


def verify_password(password: str, stored_hash: str | None) -> bool:
    if not stored_hash or not stored_hash.startswith("scrypt$"):
        return False
    try:
        _, salt_b64, dk_b64 = stored_hash.split("$", 2)
        salt = _b64u_decode(salt_b64)
        expected = _b64u_decode(dk_b64)
        actual = hashlib.scrypt(
            password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1, dklen=len(expected)
        )
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def _enforce_rate_limit(request: Request, bucket: str, limit: int = 25, window: int = 300) -> None:
    ip = request.client.host if request.client else "local"
    key = f"{bucket}:{ip}"
    now = time.time()
    recent = [t for t in _rate_buckets[key] if now - t < window]
    if len(recent) >= limit:
        raise HTTPException(429, "Too many authentication attempts. Wait a few minutes and retry.")
    recent.append(now)
    _rate_buckets[key] = recent


def _set_session_cookie(response: Response, user: User) -> None:
    token = create_session_token(user)
    is_https = _get_env("FRONTEND_URL").lower().startswith("https://")
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        max_age=SESSION_TTL,
        httponly=True,
        samesite="lax",
        secure=is_https,
        path="/",
    )


def _clear_session_cookie(response: Response) -> None:
    response.delete_cookie(key=COOKIE_NAME, path="/", samesite="lax")


def _serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "avatar_url": user.avatar_url,
        "has_password": bool(user.password_hash),
        "google_linked": bool(user.google_sub),
        "created_at": user.created_at,
    }


def _unclaimed_count(db: Session) -> int:
    return db.query(Project).filter(Project.owner_id.is_(None)).count()


def get_optional_user(db: Session = Depends(get_db)) -> User | None:
    uid = CURRENT_USER_ID.get()
    if not uid:
        return None
    return db.get(User, uid)


def require_user(user: User | None = Depends(get_optional_user)) -> User:
    if not user:
        raise HTTPException(401, "Sign in to continue.")
    return user


def _verify_google_id_token(credential: str, expected_client_id: str) -> dict:
    url = "https://oauth2.googleapis.com/tokeninfo?id_token=" + urllib.parse.quote(
        credential, safe=""
    )
    req = urllib.request.Request(url, headers={"User-Agent": "NewCapsStudio/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            info = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raise HTTPException(401, "Invalid or expired Google Sign-In token.") from exc
    except urllib.error.URLError as exc:
        raise HTTPException(
            502, "Could not reach Google to verify sign-in. Check internet connection."
        ) from exc

    if info.get("aud") != expected_client_id:
        raise HTTPException(401, "Google token audience mismatch.")
    if info.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise HTTPException(401, "Untrusted Google token issuer.")
    if str(info.get("email_verified", "")).lower() != "true":
        raise HTTPException(401, "Google account email is not verified.")
    if int(info.get("exp", 0)) <= int(time.time()):
        raise HTTPException(401, "Google Sign-In token has expired.")
    if not info.get("sub") or not info.get("email"):
        raise HTTPException(401, "Incomplete Google account profile.")
    return info


@router.get("/config")
def auth_config():
    client_id = _get_env("GOOGLE_CLIENT_ID")
    valid = bool(client_id and ".apps.googleusercontent.com" in client_id)
    return {
        "google_client_id": client_id if valid else "",
        "google_enabled": valid,
    }


@router.get("/me")
def me(user: User | None = Depends(get_optional_user), db: Session = Depends(get_db)):
    if not user:
        return {
            "authenticated": False,
            "user": None,
            "unclaimed_projects": _unclaimed_count(db),
        }
    return {
        "authenticated": True,
        "user": _serialize_user(user),
        "unclaimed_projects": _unclaimed_count(db),
    }


@router.post("/signup")
def signup(
    payload: SignupRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    _enforce_rate_limit(request, "signup")
    email = payload.email.strip().lower()
    name = payload.name.strip()
    if not EMAIL_RE.match(email):
        raise HTTPException(422, "Enter a valid email address.")
    if not name:
        raise HTTPException(422, "Enter your display name.")
    if len(payload.password) < 8:
        raise HTTPException(422, "Password must be at least 8 characters.")

    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(409, "An account with this email already exists. Try signing in.")

    user = User(
        email=email,
        name=name,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    _set_session_cookie(response, user)
    return {
        "authenticated": True,
        "user": _serialize_user(user),
        "unclaimed_projects": _unclaimed_count(db),
    }


@router.post("/login")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    _enforce_rate_limit(request, "login")
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        if user and user.google_sub and not user.password_hash:
            raise HTTPException(
                401, "This account uses Google Sign-In. Sign in with Google, then set a password in Account settings."
            )
        raise HTTPException(401, "Incorrect email or password.")

    _set_session_cookie(response, user)
    return {
        "authenticated": True,
        "user": _serialize_user(user),
        "unclaimed_projects": _unclaimed_count(db),
    }


@router.post("/google")
def google_sign_in(
    payload: GoogleAuthRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    _enforce_rate_limit(request, "google")
    client_id = _get_env("GOOGLE_CLIENT_ID")
    if not client_id or ".apps.googleusercontent.com" not in client_id:
        raise HTTPException(
            503, "GOOGLE_CLIENT_ID is not configured in backend/.env yet."
        )

    info = _verify_google_id_token(payload.credential, client_id)
    sub = str(info["sub"])
    email = str(info["email"]).strip().lower()
    name = str(info.get("name") or email.split("@")[0]).strip()
    avatar = info.get("picture")

    user = db.query(User).filter(User.google_sub == sub).first()
    if not user:
        user = db.query(User).filter(User.email == email).first()
        if user:
            user.google_sub = sub
            if avatar and not user.avatar_url:
                user.avatar_url = avatar
        else:
            user = User(
                email=email,
                name=name,
                google_sub=sub,
                avatar_url=avatar,
            )
            db.add(user)
    else:
        if avatar:
            user.avatar_url = avatar

    db.commit()
    db.refresh(user)
    _set_session_cookie(response, user)
    return {
        "authenticated": True,
        "user": _serialize_user(user),
        "unclaimed_projects": _unclaimed_count(db),
    }


@router.post("/logout")
def logout(response: Response):
    _clear_session_cookie(response)
    return {"authenticated": False}


@router.patch("/profile")
def update_profile(
    payload: ProfileUpdateRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    clean = payload.name.strip()
    if not clean:
        raise HTTPException(422, "Display name cannot be empty.")
    user.name = clean
    db.commit()
    db.refresh(user)
    return {"user": _serialize_user(user)}


@router.post("/change-password")
def change_password(
    payload: PasswordChangeRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    if user.password_hash:
        if not payload.current_password or not verify_password(
            payload.current_password, user.password_hash
        ):
            raise HTTPException(401, "Current password is incorrect.")
    if len(payload.new_password) < 8:
        raise HTTPException(422, "New password must be at least 8 characters.")
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    db.refresh(user)
    return {"updated": True, "user": _serialize_user(user)}


@router.post("/claim-local")
def claim_local_workspace(
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    """Move projects, presets, and templates created in Local Guest Mode into this account."""
    p_count = (
        db.query(Project)
        .filter(Project.owner_id.is_(None))
        .update({"owner_id": user.id})
    )
    db.query(Preset).filter(Preset.owner_id.is_(None)).update({"owner_id": user.id})
    db.query(Template).filter(Template.owner_id.is_(None)).update({"owner_id": user.id})
    db.commit()
    return {"claimed_projects": p_count, "unclaimed_projects": 0}