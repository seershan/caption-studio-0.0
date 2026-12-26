from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from pydantic import BaseModel, Field
from app.database import CURRENT_USER_ID, get_db
from app.models.models import Project, Preset, Template, EditState
from app.schemas.render import CaptionStyleSchema

router = APIRouter(prefix="/api", tags=["Studio"])


class StyleEntry(BaseModel):
    name: str = Field(min_length=1, max_length=90)
    config: CaptionStyleSchema


class TemplateCreate(BaseModel):
    name: str = Field(min_length=1, max_length=90)
    description: str = Field(default="", max_length=240)
    config: dict


class TemplateUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=90)
    description: Optional[str] = Field(default=None, max_length=240)
    config: Optional[dict] = None


class ProjectTemplateSave(BaseModel):
    name: str = Field(min_length=1, max_length=90)
    description: str = Field(default="", max_length=240)


def _assert_owned(owner_id: str | None) -> None:
    uid = CURRENT_USER_ID.get()
    if owner_id is not None and owner_id != uid:
        raise HTTPException(403, "This item belongs to another account.")


def _clean_template_config(raw: dict) -> dict:
    style = dict(raw.get("style") or {})
    style.pop("layouts", None)
    return {
        "style": style,
        "grade": dict(raw.get("grade") or {}),
        "tracks": list(raw.get("tracks") or []),
        "normalize": bool(raw.get("normalize", False)),
        "aspect": str(raw.get("aspect") or "original"),
        "resolution": str(raw.get("resolution") or "1080p"),
        "fps": int(raw.get("fps") or 30),
        "quality": str(raw.get("quality") or "standard"),
    }


def _serialize_template(row: Template) -> dict:
    return {
        "id": row.id,
        "name": row.name,
        "description": row.description or "",
        "aspect_ratio": row.aspect_ratio,
        "resolution": row.resolution,
        "fps": row.fps,
        "quality": row.quality,
        "config": row.config,
        "created_at": row.created_at,
        "updated_at": row.updated_at,
    }


@router.get("/presets")
def options(db: Session = Depends(get_db)):
    uid = CURRENT_USER_ID.get()
    q = db.query(Preset)
    if uid:
        q = q.filter(or_(Preset.owner_id == uid, Preset.owner_id.is_(None)))
    else:
        q = q.filter(Preset.owner_id.is_(None))
    return q.order_by(Preset.name).all()


@router.post("/presets")
def create(data: StyleEntry, db: Session = Depends(get_db)):
    return store(data, Preset(owner_id=CURRENT_USER_ID.get()), db)


def existing(key, db):
    row = db.get(Preset, key)
    if not row:
        raise HTTPException(404, "Preset unavailable")
    _assert_owned(row.owner_id)
    return row


def store(data, row, db):
    row.name = data.name.strip()
    if not row.name:
        raise HTTPException(422, "Enter a name")
    row.config = data.config.model_dump(exclude={"layouts"})
    row.animation_type = data.config.preset
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Use a different preset name")
    db.refresh(row)
    return row


@router.put("/presets/{key}")
def update(key: str, data: StyleEntry, db: Session = Depends(get_db)):
    return store(data, existing(key, db), db)


@router.delete("/presets/{key}")
def remove(key: str, db: Session = Depends(get_db)):
    db.delete(existing(key, db))
    db.commit()
    return {"deleted": key}


# =========================================================================
# Reusable Studio Templates
# =========================================================================
@router.get("/templates")
def list_templates(db: Session = Depends(get_db)):
    uid = CURRENT_USER_ID.get()
    q = db.query(Template)
    if uid:
        q = q.filter(Template.owner_id == uid)
    else:
        q = q.filter(Template.owner_id.is_(None))
    rows = q.order_by(Template.updated_at.desc()).all()
    return [_serialize_template(r) for r in rows]


@router.post("/templates")
def create_template(payload: TemplateCreate, db: Session = Depends(get_db)):
    name = payload.name.strip()
    if not name:
        raise HTTPException(422, "Template name cannot be empty")
    cfg = _clean_template_config(payload.config)
    row = Template(
        owner_id=CURRENT_USER_ID.get(),
        name=name,
        description=payload.description.strip(),
        aspect_ratio=cfg["aspect"],
        resolution=cfg["resolution"],
        fps=cfg["fps"],
        quality=cfg["quality"],
        config=cfg,
    )
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "A template with this name already exists")
    db.refresh(row)
    return _serialize_template(row)


@router.patch("/templates/{key}")
def update_template(key: str, payload: TemplateUpdate, db: Session = Depends(get_db)):
    row = db.get(Template, key)
    if not row:
        raise HTTPException(404, "Template not found")
    _assert_owned(row.owner_id)
    if payload.name is not None:
        clean = payload.name.strip()
        if not clean:
            raise HTTPException(422, "Template name cannot be empty")
        row.name = clean
    if payload.description is not None:
        row.description = payload.description.strip()
    if payload.config is not None:
        cfg = _clean_template_config(payload.config)
        row.config = cfg
        row.aspect_ratio = cfg["aspect"]
        row.resolution = cfg["resolution"]
        row.fps = cfg["fps"]
        row.quality = cfg["quality"]
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "A template with this name already exists")
    db.refresh(row)
    return _serialize_template(row)


@router.delete("/templates/{key}")
def delete_template(key: str, db: Session = Depends(get_db)):
    row = db.get(Template, key)
    if not row:
        raise HTTPException(404, "Template not found")
    _assert_owned(row.owner_id)
    db.delete(row)
    db.commit()
    return {"deleted": key}


@router.post("/projects/{key}/save-as-template")
def save_project_as_template(
    key: str, payload: ProjectTemplateSave, db: Session = Depends(get_db)
):
    project = db.get(Project, key)
    if not project:
        raise HTTPException(404, "Project missing")
    _assert_owned(project.owner_id)
    state_row = db.get(EditState, key)
    raw = dict(state_row.data) if state_row and isinstance(state_row.data, dict) else {}
    if not raw.get("aspect") and project.aspect_ratio:
        raw["aspect"] = project.aspect_ratio
    if not raw.get("fps") and project.fps:
        raw["fps"] = int(round(project.fps))
    return create_template(
        TemplateCreate(
            name=payload.name,
            description=payload.description,
            config=raw,
        ),
        db,
    )


# =========================================================================
# Project Edit State
# =========================================================================
@router.get("/projects/{key}/state")
def load(key: str, db: Session = Depends(get_db)):
    project = db.get(Project, key)
    if not project:
        raise HTTPException(404, "Project missing")
    _assert_owned(project.owner_id)
    row = db.get(EditState, key)
    return (
        {"revision": row.revision, "data": row.data}
        if row
        else {"revision": 0, "data": None}
    )


@router.put("/projects/{key}/state")
def save(key: str, body: dict, db: Session = Depends(get_db)):
    project = db.get(Project, key)
    if not project:
        raise HTTPException(404, "Project missing")
    _assert_owned(project.owner_id)
    data = body.get("data")
    revision = body.get("revision")
    if not isinstance(data, dict) or not isinstance(revision, int):
        raise HTTPException(422, "Expected data and revision")
    conflict = HTTPException(
        409, "Another editor saved this project. Reload before editing."
    )
    if revision == 0:
        db.add(EditState(project_id=key, data=data))
    elif (
        not db.query(EditState)
        .filter_by(project_id=key, revision=revision)
        .update({"data": data, "revision": revision + 1})
    ):
        raise conflict
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise conflict
    return {"revision": revision + 1}