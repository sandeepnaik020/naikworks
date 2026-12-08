import io
import zipfile
from pathlib import PurePath
from typing import List, Tuple

import fitz
from docx import Document
from pptx import Presentation
from fastapi import HTTPException

from backend.core.config import settings

SUPPORTED_DOCUMENTS = {"pdf", "docx", "pptx", "txt", "md", "csv"}
MAX_UNPACKED_BYTES = 150 * 1024 * 1024
MAX_ARCHIVE_RATIO = 150
MAX_PDF_PAGES = 250


def _check_zip_safety(data: bytes, filename: str) -> None:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            expanded_bytes = sum(entry.file_size for entry in entries)
            if expanded_bytes > MAX_UNPACKED_BYTES:
                raise HTTPException(status_code=413, detail=f"{filename} expands beyond the safe processing limit.")
            for entry in entries:
                if entry.file_size > 0 and entry.file_size / max(entry.compress_size, 1) > MAX_ARCHIVE_RATIO:
                    raise HTTPException(status_code=413, detail=f"{filename} has an unusually compressed archive entry.")
    except zipfile.BadZipFile as exc:
        raise HTTPException(status_code=400, detail=f"{filename} is not a valid Office document.") from exc


def _extract_pdf(data: bytes, filename: str) -> str:
    try:
        with fitz.open(stream=data, filetype="pdf") as pdf:
            if pdf.page_count > MAX_PDF_PAGES:
                raise HTTPException(status_code=413, detail=f"{filename} has more than {MAX_PDF_PAGES} pages.")
            # Stop reading pages once we have more text than the AI prompt can use.
            parts: List[str] = []
            collected = 0
            for page in pdf:
                text = page.get_text("text")
                parts.append(text)
                collected += len(text) + 1
                if collected >= settings.max_total_text_chars:
                    break
            return "\n".join(parts)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not read {filename} as a PDF.") from exc


def _extract_docx(data: bytes, filename: str) -> str:
    _check_zip_safety(data, filename)
    try:
        document = Document(io.BytesIO(data))
        parts = [paragraph.text for paragraph in document.paragraphs if paragraph.text.strip()]
        for table in document.tables:
            for row in table.rows:
                parts.append(" | ".join(cell.text.strip() for cell in row.cells))
        return "\n".join(parts)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not read {filename} as a Word document.") from exc


def _extract_pptx(data: bytes, filename: str) -> str:
    _check_zip_safety(data, filename)
    try:
        presentation = Presentation(io.BytesIO(data))
        parts: List[str] = []
        for slide in presentation.slides:
            slide_text = []
            for shape in slide.shapes:
                if getattr(shape, "has_text_frame", False):
                    value = shape.text.strip()
                    if value:
                        slide_text.append(value)
                if getattr(shape, "has_table", False):
                    for row in shape.table.rows:
                        slide_text.append(" | ".join(cell.text.strip() for cell in row.cells))
            if slide_text:
                parts.append("\n".join(slide_text))
        return "\n".join(parts)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not read {filename} as a PowerPoint file.") from exc


def extract_document(filename: str, data: bytes) -> str:
    suffix = PurePath(filename).suffix.lower().lstrip(".")
    if suffix not in SUPPORTED_DOCUMENTS:
        raise HTTPException(status_code=415, detail=f"Unsupported document type: .{suffix or 'unknown'}.")
    if not data:
        raise HTTPException(status_code=400, detail=f"{filename} is empty.")
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail=f"{filename} exceeds the 20 MB file limit.")

    if suffix == "pdf":
        text = _extract_pdf(data, filename)
    elif suffix == "docx":
        text = _extract_docx(data, filename)
    elif suffix == "pptx":
        text = _extract_pptx(data, filename)
    else:
        text = data.decode("utf-8-sig", errors="replace")
    return text[: settings.max_total_text_chars]


def collect_reference_text(files: List[Tuple[str, bytes]]) -> str:
    remaining = settings.max_total_text_chars
    sections = []
    for filename, data in files:
        if remaining <= 0:
            break
        excerpt = extract_document(filename, data)[:remaining]
        if excerpt.strip():
            sections.append(f"[Reference file: {filename}]\n{excerpt}")
            remaining -= len(excerpt)
    return "\n\n".join(sections)
