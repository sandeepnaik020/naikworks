from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field


SummaryLength = Literal["short", "medium", "detailed"]
PresentationStyle = Literal["editorial", "minimal", "modern", "cinematic", "luxury"]
PresentationTheme = Literal["sage", "midnight", "sand", "rose"]
AestheticStyle = Literal[
    "minimalist",
    "cinematic",
    "vintage",
    "moody",
    "luxury",
    "pinterest-inspired",
    "film-photography",
    "editorial",
]
InstagramRatio = Literal["1:1", "4:5", "9:16"]


class SummaryResult(BaseModel):
    id: str
    summary: str
    headings: List[str]
    key_takeaways: List[str]
    bullet_points: List[str]
    source_files: List[str]
    length: SummaryLength
    created_at: datetime


class PresentationResult(BaseModel):
    id: str
    topic: str
    slide_count: int
    slide_titles: List[str]
    download_url: str
    created_at: datetime


class ImageGenerationRequest(BaseModel):
    prompt: str = Field(min_length=8, max_length=1200)
    style: AestheticStyle = "editorial"
    aspect_ratio: InstagramRatio = "4:5"


class ImageGenerationResult(BaseModel):
    id: str
    prompt: str
    style: AestheticStyle
    aspect_ratio: InstagramRatio
    preview_url: str
    download_url: str
    created_at: datetime


class HistoryItem(BaseModel):
    id: str
    kind: str
    title: str
    created_at: datetime
    has_download: bool
    download_url: Optional[str] = None
