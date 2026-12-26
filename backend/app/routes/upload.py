from pathlib import Path
from typing import Optional
import aiofiles
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.models import Project, EditState
from app.routes.projects import serialize_project
from app.schemas.project import ProjectResponse
from app.utils.video_utils import (
    ALLOWED_EXTENSIONS,
    MAX_FILE_SIZE_BYTES,
    extract_video_metadata,
)

router = APIRouter(prefix="/api", tags=["Upload"])
UPLOAD_DIR = Path(__file__).resolve().parent.parent.parent / "storage" / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


@router.post("/upload", response_model=ProjectResponse)
async def upload_video(
    file: UploadFile = File(...),
    project_id: Optional[str] = Form(default=None),
    db: Session = Depends(get_db),
):
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing filename.")

    ext = Path(file.filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{ext}'. Allowed: MP4, MOV, MKV, WebM.",
        )

    # Reuse existing project (for Replace Video) or create a new one
    if project_id:
        project = db.query(Project).filter(Project.id == project_id).first()
        if not project:
            raise HTTPException(status_code=404, detail="Project not found.")
        if db.get(EditState, project_id):
            # Preserve the previous edit and its media as a separate library item.
            project = Project(name=Path(file.filename).stem)
            db.add(project)
            db.commit()
            db.refresh(project)
        elif project.video_path and Path(project.video_path).exists():
            Path(project.video_path).unlink()
    else:
        project = Project(name=Path(file.filename).stem)
        db.add(project)
        db.commit()
        db.refresh(project)

    saved_filename = f"{project.id}{ext}"
    saved_path = UPLOAD_DIR / saved_filename

    total_bytes = 0
    try:
        async with aiofiles.open(saved_path, "wb") as out_file:
            while chunk := await file.read(1024 * 1024):  # 1 MB chunks
                total_bytes += len(chunk)
                if total_bytes > MAX_FILE_SIZE_BYTES:
                    await out_file.close()
                    saved_path.unlink(missing_ok=True)
                    raise HTTPException(
                        status_code=413,
                        detail="File exceeds the 2 GB local upload limit.",
                    )
                await out_file.write(chunk)

        metadata = extract_video_metadata(saved_path)
    except HTTPException:
        raise
    except Exception as exc:
        saved_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=f"Invalid video file: {exc}")

    project.original_filename = file.filename
    project.video_path = str(saved_path)
    project.duration = metadata["duration"]
    project.width = metadata["width"]
    project.height = metadata["height"]
    project.fps = metadata["fps"]
    project.file_size = metadata["file_size"]
    project.aspect_ratio = metadata["aspect_ratio"]
    project.status = "uploaded"

    db.commit()
    db.refresh(project)
    return serialize_project(project)
