from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from backend.core.database import get_db
from backend.core.security import get_session_id
from backend.schemas import ImageGenerationRequest, ImageGenerationResult
from backend.services.file_management import add_generation, get_generation, get_generation_path, save_generated_file
from backend.services.image_generation import generate_social_image

router = APIRouter(prefix="/images", tags=["images"])
PNG_MIME = "image/png"


@router.post("", response_model=ImageGenerationResult)
async def create_image(
    request: ImageGenerationRequest,
    session_id: str = Depends(get_session_id),
    db: Session = Depends(get_db),
):
    image_bytes = await run_in_threadpool(
        generate_social_image,
        request.prompt,
        request.style,
        request.aspect_ratio,
    )
    path = save_generated_file(session_id, ".png", image_bytes)
    record = add_generation(
        db,
        session_id,
        "image",
        request.prompt[:240],
        {"prompt": request.prompt, "style": request.style, "aspect_ratio": request.aspect_ratio},
        path,
        PNG_MIME,
    )
    return ImageGenerationResult(
        id=record.id,
        prompt=request.prompt,
        style=request.style,
        aspect_ratio=request.aspect_ratio,
        preview_url=f"/api/v1/images/{record.id}/preview",
        download_url=f"/api/v1/images/{record.id}/download",
        created_at=record.created_at or datetime.now(timezone.utc),
    )


@router.get("/{record_id}/preview")
def preview_image(
    record_id: str,
    session_id: str = Depends(get_session_id),
    db: Session = Depends(get_db),
):
    record = get_generation(db, session_id, record_id, "image")
    return FileResponse(get_generation_path(record), media_type=PNG_MIME, content_disposition_type="inline")


@router.get("/{record_id}/download")
def download_image(
    record_id: str,
    session_id: str = Depends(get_session_id),
    db: Session = Depends(get_db),
):
    record = get_generation(db, session_id, record_id, "image")
    return FileResponse(get_generation_path(record), media_type=PNG_MIME, filename=f"naikworks-image-{record.id[:8]}.png")
