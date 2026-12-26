from typing import Literal, Optional
from pydantic import BaseModel


class CaptionStyleSchema(BaseModel):
    preset: Literal["bold_kinetic", "karaoke", "cinematic", "pop"] = "bold_kinetic"
    fontFamily: str = "Arial Black"
    fontSize: int = 34
    textColor: str = "#FFFFFF"
    highlightColor: str = "#FACC15"
    strokeColor: str = "#000000"
    strokeWidth: int = 3
    showBackground: bool = False
    bgColor: str = "#000000"
    bgOpacity: float = 0.6
    placement: Literal["bottom", "center", "top"] = "bottom"
    uppercase: bool = True


class RenderRequest(BaseModel):
    resolution: Literal["720p", "1080p", "1440p", "4k"] = "1080p"
    aspect_ratio: Literal["original", "16:9", "9:16", "1:1"] = "original"
    style: CaptionStyleSchema = CaptionStyleSchema()