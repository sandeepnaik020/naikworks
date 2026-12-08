import asyncio
import re
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from backend.core.config import settings
from backend.core.database import get_db
from backend.core.security import get_session_id
from backend.schemas import PresentationResult, PresentationStyle, PresentationTheme
from backend.services.ai import generate_presentation_content
from backend.services.file_management import add_generation, get_generation, get_generation_path, save_generated_file
from backend.services.file_processing import collect_reference_text
from backend.services.image_generation import generate_presentation_cover
from backend.services.pptx_generation import build_presentation

router = APIRouter(prefix="/presentations", tags=["presentations"])
PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation"


def _clean_topic(topic: str) -> str:
    return re.sub(r"\s+", " ", topic).strip()


@router.post("", response_model=PresentationResult)
async def create_presentation(
    topic: str = Form(..., min_length=4, max_length=200),
    slide_count: int = Form(default=8, ge=3, le=20),
    style: PresentationStyle = Form(default="editorial"),
    theme: PresentationTheme = Form(default="sage"),
    include_cover_image: bool = Form(default=False),
    files: Optional[List[UploadFile]] = File(default=None),
    session_id: str = Depends(get_session_id),
    db: Session = Depends(get_db),
):
    topic = _clean_topic(topic)
    if len(topic) < 4:
        raise HTTPException(status_code=422, detail="Enter a presentation topic with at least four characters.")
    incoming = files or []
    if len(incoming) > settings.max_upload_files:
        raise HTTPException(status_code=413, detail=f"Upload no more than {settings.max_upload_files} reference files.")
    references = []
    for upload in incoming:
        data = await upload.read(settings.max_upload_bytes + 1)
        references.append((upload.filename or "reference-document", data))
    reference_text = await run_in_threadpool(collect_reference_text, references)

    slides_task = run_in_threadpool(
        generate_presentation_content,
        topic,
        slide_count,
        style,
        theme,
        reference_text,
    )
    cover_image = None
    if include_cover_image:
        # The cover image only needs the topic, so generate it while the slide text
        # is being written: total wait becomes max(text, image) instead of the sum.
        slides, cover_image = await asyncio.gather(
            slides_task,
            run_in_threadpool(generate_presentation_cover, topic),
        )
    else:
        slides = await slides_task
    pptx_bytes = await run_in_threadpool(build_presentation, topic, slides, theme, style, cover_image)
    path = save_generated_file(session_id, ".pptx", pptx_bytes)
    payload = {
        "topic": topic,
        "slide_count": len(slides),
        "slide_titles": [slide["title"] for slide in slides],
        "style": style,
        "theme": theme,
        "include_cover_image": include_cover_image,
        "source_files": [item[0] for item in references],
    }
    record = add_generation(db, session_id, "presentation", topic, payload, path, PPTX_MIME)
    return PresentationResult(
        id=record.id,
        topic=topic,
        slide_count=len(slides),
        slide_titles=payload["slide_titles"],
        download_url=f"/api/v1/presentations/{record.id}/download",
        created_at=record.created_at or datetime.now(timezone.utc),
    )


@router.get("/{record_id}/download")
def download_presentation(
    record_id: str,
    session_id: str = Depends(get_session_id),
    db: Session = Depends(get_db),
):
    record = get_generation(db, session_id, record_id, "presentation")
    path = get_generation_path(record)
    return FileResponse(path, media_type=PPTX_MIME, filename=f"naikworks-presentation-{record.id[:8]}.pptx")
