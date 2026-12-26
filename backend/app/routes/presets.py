from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from pydantic import BaseModel, Field
from app.database import get_db
from app.models.models import Project, Preset, EditState
from app.schemas.render import CaptionStyleSchema

router = APIRouter(prefix="/api", tags=["Studio"])


class StyleEntry(BaseModel):
    name: str = Field(min_length=1, max_length=90)
    config: CaptionStyleSchema


@router.get("/presets")
def options(db: Session = Depends(get_db)):
    return db.query(Preset).order_by(Preset.name).all()


@router.post("/presets")
def create(data: StyleEntry, db: Session = Depends(get_db)):
    return store(data, Preset(), db)


def existing(key, db):
    row = db.get(Preset, key)
    if not row:
        raise HTTPException(404, "Preset unavailable")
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


@router.get("/projects/{key}/state")
def load(key: str, db: Session = Depends(get_db)):
    if not db.get(Project, key):
        raise HTTPException(404, "Project missing")
    row = db.get(EditState, key)
    return (
        {"revision": row.revision, "data": row.data}
        if row
        else {"revision": 0, "data": None}
    )


@router.put("/projects/{key}/state")
def save(key: str, body: dict, db: Session = Depends(get_db)):
    if not db.get(Project, key):
        raise HTTPException(404, "Project missing")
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
