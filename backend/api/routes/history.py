from typing import List

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.core.database import get_db
from backend.core.security import get_session_id
from backend.models import GenerationRecord
from backend.schemas import HistoryItem

router = APIRouter(prefix="/history", tags=["history"])


@router.get("", response_model=List[HistoryItem])
def list_history(
    limit: int = Query(default=30, ge=1, le=100),
    session_id: str = Depends(get_session_id),
    db: Session = Depends(get_db),
):
    records = (
        db.query(GenerationRecord)
        .filter_by(session_id=session_id)
        .order_by(GenerationRecord.created_at.desc())
        .limit(limit)
        .all()
    )
    items = []
    for record in records:
        item = record.as_history_item()
        if record.kind == "summary":
            item["download_url"] = f"/api/v1/summaries/{record.id}/download?format=txt"
        elif record.kind == "presentation":
            item["download_url"] = f"/api/v1/presentations/{record.id}/download"
        elif record.kind == "image":
            item["download_url"] = f"/api/v1/images/{record.id}/download"
        elif record.kind == "analysis":
            item["download_url"] = f"/api/v1/datasets/answers/{record.id}/download"
        items.append(item)
    return items
