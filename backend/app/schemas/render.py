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
    fontFamily: str = Field(default="Arial Black", max_length=200, pattern=r"^[^{}\\\r\n]+$")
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


class RenderRequest(BaseModel):
    resolution: Literal["720p", "1080p", "1440p", "4k"] = "1080p"
    aspect_ratio: Literal["original", "16:9", "9:16", "1:1"] = "original"
    style: CaptionStyleSchema = Field(default_factory=CaptionStyleSchema)
