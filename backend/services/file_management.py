import uuid
from pathlib import Path
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.models import GenerationRecord


def save_generated_file(session_id: str, suffix: str, content: bytes) -> Path:
    if suffix not in {".pptx", ".png", ".csv"}:
        raise ValueError("Unsupported generated file type.")
    directory = settings.absolute_storage_dir / session_id
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / f"{uuid.uuid4().hex}{suffix}"
    path.write_bytes(content)
    return path


def add_generation(
    db: Session,
    session_id: str,
    kind: str,
    title: str,
    payload: dict,
    file_path: Optional[Path] = None,
    content_type: Optional[str] = None,
) -> GenerationRecord:
    record = GenerationRecord(
        id=str(uuid.uuid4()),
        session_id=session_id,
        kind=kind,
        title=title[:240],
        payload=payload,
        file_path=str(file_path) if file_path else None,
        content_type=content_type,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def get_generation(db: Session, session_id: str, record_id: str, expected_kind: Optional[str] = None) -> GenerationRecord:
    record = db.query(GenerationRecord).filter_by(id=record_id, session_id=session_id).first()
    if record is None or (expected_kind and record.kind != expected_kind):
        raise HTTPException(status_code=404, detail="Generated item was not found in this workspace.")
    return record


def get_generation_path(record: GenerationRecord) -> Path:
    if not record.file_path:
        raise HTTPException(status_code=404, detail="This item has no downloadable file.")
    path = Path(record.file_path).resolve()
    root = settings.absolute_storage_dir.resolve()
    if root not in path.parents or not path.is_file():
        raise HTTPException(status_code=404, detail="The generated file is no longer available.")
    return path
