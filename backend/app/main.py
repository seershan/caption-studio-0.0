from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.database import CURRENT_USER_ID, run_migrations
from app.models import models  # noqa: F401 - ensures tables are registered
from app.routes import projects, upload, transcription, rendering, fonts
from app.routes import presets, audio, universal_bin, auth

# Create SQLite tables and apply non-destructive migrations on startup
run_migrations()

app = FastAPI(
    title="NewCaps - Caption Studio API",
    version="1.0.0",
)


@app.middleware("http")
async def session_and_security_middleware(request: Request, call_next):
    raw_cookie = request.cookies.get(auth.COOKIE_NAME)
    user_id = auth.decode_session_token(raw_cookie) if raw_cookie else None
    token = CURRENT_USER_ID.set(user_id)
    try:
        response = await call_next(request)
    finally:
        CURRENT_USER_ID.reset(token)

    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    return response


# Allow Angular dev server (registered AFTER http middleware so CORS is outermost)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:4200", "http://127.0.0.1:4200"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Ensure storage directories exist and serve uploads for video preview
STORAGE_DIR = Path(__file__).resolve().parent.parent / "storage"
for sub in ("uploads", "projects", "exports", "universal_bin"):
    (STORAGE_DIR / sub).mkdir(parents=True, exist_ok=True)

app.mount("/storage", StaticFiles(directory=str(STORAGE_DIR)), name="storage")

# Register API routes AFTER app is created
app.include_router(auth.router)
app.include_router(projects.router)
app.include_router(upload.router)
app.include_router(transcription.router)
app.include_router(rendering.router)
app.include_router(fonts.router)
app.include_router(presets.router)
app.include_router(audio.router)
app.include_router(universal_bin.router)


@app.get("/api/health")
def health_check():
    return {"status": "ok", "app": "NewCaps API", "version": "1.0.0"}