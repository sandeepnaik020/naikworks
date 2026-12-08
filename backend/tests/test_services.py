from io import BytesIO

import fitz
from docx import Document
from pptx import Presentation

from backend.services.file_processing import extract_document
from backend.services.image_generation import _crop_to_ratio
from backend.services.pptx_generation import build_presentation
from PIL import Image


def test_groq_text_client_uses_server_side_key_and_base_url(monkeypatch):
    from backend.core.config import settings
    from backend.services.ai import get_text_client

    monkeypatch.setattr(settings, "ai_provider", "groq")
    monkeypatch.setattr(settings, "groq_api_key", "test-groq-key")
    monkeypatch.setattr(settings, "groq_base_url", "https://api.groq.com/openai/v1")
    client = get_text_client()
    assert str(client.base_url).rstrip("/") == "https://api.groq.com/openai/v1"


def test_extract_pdf_docx_and_pptx_text():
    pdf = fitz.open()
    page = pdf.new_page()
    page.insert_text((72, 72), "A clear document insight")
    pdf_bytes = pdf.tobytes()
    pdf.close()
    assert "clear document insight" in extract_document("brief.pdf", pdf_bytes)

    document = Document()
    document.add_paragraph("A Word document with useful details.")
    docx_buffer = BytesIO()
    document.save(docx_buffer)
    assert "useful details" in extract_document("notes.docx", docx_buffer.getvalue())

    presentation = Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    slide.shapes.add_textbox(0, 0, 1000000, 500000).text = "A slide with a key finding"
    pptx_buffer = BytesIO()
    presentation.save(pptx_buffer)
    assert "key finding" in extract_document("source.pptx", pptx_buffer.getvalue())


def test_reject_unsupported_and_invalid_document():
    from fastapi import HTTPException
    import pytest

    with pytest.raises(HTTPException) as unsupported:
        extract_document("script.exe", b"anything")
    assert unsupported.value.status_code == 415

    with pytest.raises(HTTPException) as invalid:
        extract_document("broken.pdf", b"not a PDF")
    assert invalid.value.status_code == 400


def test_generate_valid_powerpoint_with_intro_and_conclusion():
    content = [
        {"title": "Introduction — A clear idea", "bullets": ["Set the context", "Share the goal"]},
        {"title": "Conclusion — Next steps", "bullets": ["Choose an owner", "Review progress"]},
    ]
    output = build_presentation("A clear idea", content, "sage", "editorial")
    generated = Presentation(BytesIO(output))
    assert len(generated.slides) == 2
    first_slide_text = " ".join(shape.text for shape in generated.slides[0].shapes if shape.has_text_frame)
    assert "Introduction" in first_slide_text
    assert "Choose an owner" in " ".join(shape.text for shape in generated.slides[1].shapes if shape.has_text_frame)


def test_crop_image_to_instagram_size():
    source = BytesIO()
    Image.new("RGB", (700, 1100), color=(150, 100, 80)).save(source, format="PNG")
    cropped = Image.open(BytesIO(_crop_to_ratio(source.getvalue(), 4 / 5, 1080, 1350)))
    assert cropped.size == (1080, 1350)
