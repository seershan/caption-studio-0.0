from typing import Annotated, Literal
from pydantic import BaseModel, Field

Color = Annotated[str, Field(pattern=r"^#[0-9A-Fa-f]{6}$")]
Unit = Annotated[float, Field(ge=0, le=1)]
Metric = Annotated[float, Field(ge=-100000, le=100000)]


class Layout(BaseModel):
    width: Metric
    height: Metric
    fit: Annotated[float, Field(gt=0, le=1)]
    points: list[tuple[Metric, Metric]]


class CaptionStyleSchema(BaseModel):
    preset: Literal["bold_kinetic", "karaoke", "cinematic", "pop"] = "bold_kinetic"
    fontFamily: str = Field(
        default="Arial Black", max_length=200, pattern=r"^[^{}\\\r\n]+$"
    )
    fontId: str | None = Field(default=None, pattern="^[a-f0-9]{64}$")
    fontSize: float = Field(default=34, ge=8, le=120)
    textColor: Color = "#FFFFFF"
    highlightColor: Color = "#FACC15"
    strokeColor: Color = "#000000"
    strokeWidth: float = Field(default=3, ge=0, le=12)
    textOpacity: Unit = 1
    strokeOpacity: Unit = 1
    spacing: float = Field(default=0, ge=-2, le=16)
    shadow: float = Field(default=2, ge=0, le=20)
    shadowColor: Color = "#000000"
    shadowOpacity: Unit = 0.6
    showBackground: bool = False
    bgColor: Color = "#000000"
    bgOpacity: Unit = 0.6
    padding: float = Field(default=10, ge=0, le=40)
    radius: float = Field(default=16, ge=0, le=100)
    placement: Literal["bottom", "center", "top"] = "bottom"
    x: Unit = 0.5
    y: Unit | None = None
    uppercase: bool = True
    layouts: list[Layout] = Field(default_factory=list)

    keywords: str = ""
    auto: bool = False
    emoji: bool = False
    mapping: str = ""
    emphasisColor: Color = "#FFCB45"
    emphasisScale: float = Field(default=1.12, ge=1, le=1.5)


from app.schemas.caption import WordSchema, CaptionSchema
from pydantic import model_validator, ConfigDict
from uuid import UUID


class PaintedWord(WordSchema):
    emphasis: bool = False


class Cue(CaptionSchema):
    words: list[PaintedWord] = Field(default_factory=list)


Seconds = Annotated[float, Field(ge=0, le=86400)]


class Clip(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    start: Seconds
    end: Seconds
    at: Seconds = 0
    asset: UUID | None = None
    track: Literal[1, 2, 3] = 1
    speed: float = Field(default=1, ge=0.25, le=4)
    zoom: float = Field(default=1, ge=1, le=3)
    rotate: float = Field(default=0, ge=-180, le=180)
    flipH: bool = False
    flipV: bool = False
    opacity: Unit = 1
    dissolve: Seconds = 0
    fadeIn: Seconds = 0
    fadeOut: Seconds = 0
    gain: float = Field(default=1, ge=0, le=2)
    muted: bool = False
    audioIn: Seconds = 0
    audioOut: Seconds = 0

    @property
    def length(self):
        return (self.end - self.start) / self.speed

    @model_validator(mode="after")
    def valid(self):
        if self.end <= self.start:
            raise ValueError("Empty clip")
        return self


class Mix(BaseModel):
    gain: float = Field(default=1, ge=0, le=2)
    mute: bool = False
    solo: bool = False


class Sequence(BaseModel):
    video: list[Clip] = Field(min_length=1)
    audio: list[Clip] = Field(default_factory=list)
    tracks: list[Mix] = Field(min_length=3, max_length=3)
    fps: int = Field(ge=12, le=120)
    quality: Literal["draft", "standard", "master"] = "standard"
    normalize: bool = False
    cube: list[Unit] | None = Field(default=None, min_length=14739, max_length=14739)
    vignette: Unit = 0
    sharpen: Unit = 0
    grain: Unit = 0
    captions: list[Cue]


class RenderRequest(BaseModel):
    sequence: Sequence | None = None
    resolution: Literal["720p", "1080p", "1440p", "4k"] = "1080p"
    aspect_ratio: Literal["original", "16:9", "9:16", "1:1"] = "original"
    style: CaptionStyleSchema = Field(default_factory=CaptionStyleSchema)
