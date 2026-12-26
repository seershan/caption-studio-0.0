from typing import Optional
from pydantic import BaseModel, ConfigDict


class WordSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: Optional[str] = None
    text: str
    start: float
    end: float


class CaptionSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: Optional[str] = None
    text: str
    start: float
    end: float
    words: list[WordSchema] = []


class TranscribeRequest(BaseModel):
    language: Optional[str] = None       # None = auto-detect; or "en", "hi", "bn", "mr"
    model_size: str = "small"            # "tiny", "base", "small", "medium"
    max_words_per_caption: int = 6


class JobStatusResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    project_id: str
    job_type: str
    status: str
    progress: float
    message: Optional[str] = None
    output_path: Optional[str] = None