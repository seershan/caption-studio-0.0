from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.database import Base, engine
from app.models import models  # noqa: F401 - ensures tables are registered
from app.routes import projects, upload, transcription, rendering, fonts
from app.routes import presets, audio, universal_bin

# Create SQLite tables on startup
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="NewCaps - Caption Studio API",
    version="1.0.0",
)

# Allow Angular dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:4200"],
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