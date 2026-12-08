import json
import uuid
from datetime import datetime, timezone
from pathlib import Path, PurePath
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from backend.core.config import settings
from backend.core.database import get_db
from backend.core.security import get_session_id
from backend.services.data_analysis import (
    DATA_EXTENSIONS,
    analyze,
    convert_to_parquet,
    dataset_dir,
    dataset_path,
    frame_to_csv_bytes,
    profile_dataset,
    save_upload_to_disk,
    suggest_questions,
)
from backend.services.file_management import add_generation, get_generation, get_generation_path, save_generated_file

router = APIRouter(prefix="/datasets", tags=["data analyst"])
CSV_MIME = "text/csv"


class HistoryTurn(BaseModel):
    question: str = Field(default="", max_length=1000)
    sql: str = Field(default="", max_length=4000)


class AskRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=1000)
    history: List[HistoryTurn] = Field(default_factory=list, max_length=6)


def _profile_file(path: Path) -> Path:
    return path.with_suffix(".json")


def _load_meta(session_id: str, dataset_id: str) -> Dict[str, Any]:
    path = dataset_path(session_id, dataset_id)
    meta_path = _profile_file(path)
    if not meta_path.is_file():
        raise HTTPException(status_code=404, detail="Dataset profile missing. Upload the file again.")
    return json.loads(meta_path.read_text(encoding="utf-8"))


@router.post("")
async def upload_dataset(
    file: UploadFile = File(...),
    session_id: str = Depends(get_session_id),
    db: Session = Depends(get_db),
):
    filename = PurePath(file.filename or "data.csv").name
    suffix = PurePath(filename).suffix.lower().lstrip(".")
    if suffix not in DATA_EXTENSIONS:
        raise HTTPException(status_code=415, detail="Upload a CSV, TSV, Excel (.xlsx), JSON/JSONL, or Parquet file.")
    temp_path = await save_upload_to_disk(file, settings.data_max_upload_bytes)
    dataset_id = str(uuid.uuid4())
    target = dataset_dir(session_id) / f"{uuid.UUID(dataset_id).hex}.parquet"
    try:
        await run_in_threadpool(convert_to_parquet, temp_path, filename, target)
        profile = await run_in_threadpool(profile_dataset, target)
    except BaseException:
        target.unlink(missing_ok=True)
        raise
    finally:
        temp_path.unlink(missing_ok=True)
    if profile["row_count"] == 0:
        target.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail="The file has a header but no data rows.")

    meta = {"id": dataset_id, "filename": filename, **profile, "suggestions": suggest_questions(profile)}
    _profile_file(target).write_text(json.dumps(meta, default=str), encoding="utf-8")
    add_generation(db, session_id, "dataset", filename, {"dataset_id": dataset_id, "rows": profile["row_count"], "columns": len(profile["columns"])})
    return meta


@router.get("/{dataset_id}")
def get_dataset(dataset_id: str, session_id: str = Depends(get_session_id)):
    return _load_meta(session_id, dataset_id)


@router.post("/{dataset_id}/ask")
async def ask_dataset(
    dataset_id: str,
    request: AskRequest,
    session_id: str = Depends(get_session_id),
    db: Session = Depends(get_db),
):
    meta = _load_meta(session_id, dataset_id)
    path = dataset_path(session_id, dataset_id)
    history = [turn.model_dump() for turn in request.history]
    result = await run_in_threadpool(analyze, path, meta, request.question.strip(), history)
    frame = result.pop("frame")
    csv_path = save_generated_file(session_id, ".csv", frame_to_csv_bytes(frame))
    record = add_generation(
        db,
        session_id,
        "analysis",
        request.question.strip(),
        {"dataset_id": dataset_id, "sql": result["sql"], "verified": result["verified"], "rows": result["row_count"]},
        csv_path,
        CSV_MIME,
    )
    return {
        "id": record.id,
        "question": request.question.strip(),
        **result,
        "download_url": f"/api/v1/datasets/answers/{record.id}/download",
        "created_at": record.created_at or datetime.now(timezone.utc),
    }


@router.get("/answers/{record_id}/download")
def download_answer(record_id: str, session_id: str = Depends(get_session_id), db: Session = Depends(get_db)):
    record = get_generation(db, session_id, record_id, "analysis")
    path = get_generation_path(record)
    return FileResponse(path, media_type=CSV_MIME, filename=f"naikworks-analysis-{record.id[:8]}.csv")

