from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import CURRENT_USER_ID, get_db
from app.models.models import Project, EditState

router = APIRouter(prefix="/api", tags=["Projects"])


class ProjectRenameRequest(BaseModel):
    name: str


def _assert_access(project: Project) -> None:
    uid = CURRENT_USER_ID.get()
    if project.owner_id is not None and project.owner_id != uid:
        raise HTTPException(
            status_code=403,
            detail="Sign in with the account that owns this project.",
        )


def serialize_project(project: Project) -> dict:
    video_url = None
    if project.video_path:
        filename = Path(project.video_path).name
        video_url = f"http://localhost:8000/storage/uploads/{filename}"

    return {
        "id": project.id,
        "owner_id": project.owner_id,
        "name": project.name,
        "original_filename": project.original_filename,
        "video_path": project.video_path,
        "video_url": video_url,
        "duration": project.duration,
        "width": project.width,
        "fps": project.fps,
        "height": project.height,
        "aspect_ratio": project.aspect_ratio,
        "file_size": project.file_size,
        "language": project.language,
        "status": project.status,
        "created_at": project.created_at,
    }


@router.get("/projects")
def list_projects(db: Session = Depends(get_db)):
    uid = CURRENT_USER_ID.get()
    query = db.query(Project)
    if uid:
        query = query.filter(Project.owner_id == uid)
    else:
        query = query.filter(Project.owner_id.is_(None))
    projects = query.order_by(Project.created_at.desc()).all()
    return [serialize_project(p) for p in projects]


@router.get("/video/{project_id}")
def get_project(project_id: str, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    _assert_access(project)
    return serialize_project(project)


@router.patch("/projects/{project_id}")
def rename_project(
    project_id: str,
    payload: ProjectRenameRequest,
    db: Session = Depends(get_db),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    _assert_access(project)

    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Project name cannot be empty.")

    project.name = clean_name
    db.commit()
    db.refresh(project)
    return serialize_project(project)


@router.delete("/projects/{project_id}")
def delete_project(project_id: str, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    _assert_access(project)

    if project.video_path:
        file_path = Path(project.video_path)
        if file_path.exists():
            try:
                file_path.unlink()
            except PermissionError:
                pass  # Windows file lock from browser <video> stream

    db.query(EditState).filter_by(project_id=project_id).delete()
    db.delete(project)
    db.commit()
    return {"status": "deleted", "id": project_id}