from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict


class ProjectCreate(BaseModel):
    name: str


class ProjectResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    original_filename: Optional[str] = None
    video_path: Optional[str] = None
    video_url: Optional[str] = None
    duration: Optional[float] = None
    width: Optional[int] = None
    height: Optional[int] = None
    fps: Optional[float] = None
    file_size: Optional[int] = None
    aspect_ratio: Optional[str] = None
    language: Optional[str] = None
    status: str
    created_at: datetime