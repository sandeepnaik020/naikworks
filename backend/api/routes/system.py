from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.core.database import get_db

router = APIRouter(tags=["system"])


@router.get("/health")
def health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "service": settings.app_name,
        "ai_provider": settings.ai_provider,
        "text_ai_configured": bool(settings.groq_api_key) if settings.ai_provider.strip().lower() == "groq" else bool(settings.openai_api_key),
        "image_provider": settings.resolved_image_provider,
        "image_ai_configured": settings.resolved_image_provider == "pollinations" or bool(settings.openai_api_key),
    }
