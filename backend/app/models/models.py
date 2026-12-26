import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Integer, Float, DateTime, ForeignKey, Text, JSON
from sqlalchemy.orm import relationship
from app.database import Base


def generate_uuid() -> str:
    return str(uuid.uuid4())


def utc_now():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(String, primary_key=True, default=generate_uuid)
    email = Column(String, nullable=False, unique=True, index=True)
    name = Column(String, nullable=False)
    password_hash = Column(String, nullable=True)  # Nullable for Google-only accounts
    google_sub = Column(String, nullable=True, unique=True, index=True)
    avatar_url = Column(String, nullable=True)
    created_at = Column(DateTime, default=utc_now)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now)


class Project(Base):
    __tablename__ = "projects"

    id = Column(String, primary_key=True, default=generate_uuid)
    owner_id = Column(String, ForeignKey("users.id"), nullable=True, index=True)
    name = Column(String, nullable=False)
    original_filename = Column(String, nullable=True)
    video_path = Column(String, nullable=True)

    # Video metadata extracted via ffprobe
    duration = Column(Float, nullable=True)  # seconds
    width = Column(Integer, nullable=True)
    height = Column(Integer, nullable=True)
    fps = Column(Float, nullable=True)
    file_size = Column(Integer, nullable=True)  # bytes
    aspect_ratio = Column(String, nullable=True)  # e.g. "16:9", "9:16"
    language = Column(String, nullable=True)  # detected Whisper language

    status = Column(
        String, default="created"
    )  # created, uploaded, transcribing, ready, error
    created_at = Column(DateTime, default=utc_now)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now)

    captions = relationship(
        "Caption",
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="Caption.order_index",
    )
    render_jobs = relationship(
        "RenderJob", back_populates="project", cascade="all, delete-orphan"
    )


class Caption(Base):
    __tablename__ = "captions"

    id = Column(String, primary_key=True, default=generate_uuid)
    project_id = Column(String, ForeignKey("projects.id"), nullable=False, index=True)
    order_index = Column(Integer, nullable=False, default=0)
    text = Column(Text, nullable=False)
    start = Column(Float, nullable=False)
    end = Column(Float, nullable=False)

    project = relationship("Project", back_populates="captions")
    words = relationship(
        "Word",
        back_populates="caption",
        cascade="all, delete-orphan",
        order_by="Word.order_index",
    )


class Word(Base):
    __tablename__ = "words"

    id = Column(String, primary_key=True, default=generate_uuid)
    caption_id = Column(String, ForeignKey("captions.id"), nullable=False, index=True)
    order_index = Column(Integer, nullable=False, default=0)
    text = Column(String, nullable=False)
    start = Column(Float, nullable=False)
    end = Column(Float, nullable=False)

    caption = relationship("Caption", back_populates="words")


class Preset(Base):
    __tablename__ = "presets"

    id = Column(String, primary_key=True, default=generate_uuid)
    owner_id = Column(String, ForeignKey("users.id"), nullable=True, index=True)
    name = Column(String, nullable=False, unique=True)
    animation_type = Column(
        String, nullable=False
    )  # bold_kinetic, karaoke, cinematic, pop
    config = Column(
        JSON, nullable=False
    )  # font, size, colors, stroke, shadow, bg, position
    is_default = Column(Integer, default=0)
    created_at = Column(DateTime, default=utc_now)


class Template(Base):
    __tablename__ = "templates"

    id = Column(String, primary_key=True, default=generate_uuid)
    owner_id = Column(String, ForeignKey("users.id"), nullable=True, index=True)
    name = Column(String, nullable=False, unique=True)
    description = Column(String, nullable=True, default="")
    aspect_ratio = Column(String, nullable=False, default="original")
    resolution = Column(String, nullable=False, default="1080p")
    fps = Column(Integer, nullable=False, default=30)
    quality = Column(String, nullable=False, default="standard")
    config = Column(
        JSON, nullable=False
    )  # style, grade, tracks, normalize, aspect, resolution, fps, quality
    created_at = Column(DateTime, default=utc_now)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now)


class RenderJob(Base):
    __tablename__ = "render_jobs"

    id = Column(String, primary_key=True, default=generate_uuid)
    project_id = Column(String, ForeignKey("projects.id"), nullable=False, index=True)
    job_type = Column(String, nullable=False)  # "transcription" or "render"
    status = Column(
        String, default="queued"
    )  # queued, processing, completed, failed, cancelled
    progress = Column(Float, default=0.0)  # 0.0 to 100.0
    message = Column(String, nullable=True)
    output_path = Column(String, nullable=True)
    settings = Column(JSON, nullable=True)  # resolution, aspect_ratio, preset_config
    created_at = Column(DateTime, default=utc_now)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now)

    project = relationship("Project", back_populates="render_jobs")


class EditState(Base):
    __tablename__ = "edit_states"
    project_id = Column(String, primary_key=True)
    data = Column(JSON, nullable=False)
    revision = Column(Integer, nullable=False, default=1)


class Sound(Base):
    __tablename__ = "audio_assets"
    id = Column(String, primary_key=True, default=generate_uuid)
    name = Column(String, nullable=False)
    duration = Column(Float, nullable=False)