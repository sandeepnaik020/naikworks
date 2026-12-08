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


def test_fit_text_keeps_start_middle_and_end_within_budget():
    from backend.services.ai import fit_text

    text = "START " + ("filler " * 5000) + "MIDDLE " + ("filler " * 5000) + "END"
    result = fit_text(text, 3000)
    assert len(result) <= 3000
    assert result.startswith("START")
    assert result.endswith("END")
    assert fit_text("short text", 3000) == "short text"


def test_summary_request_fits_groq_free_tier_budget(monkeypatch):
    from backend.services import ai

    monkeypatch.setattr(ai.settings, "ai_provider", "groq")
    monkeypatch.setattr(ai.settings, "ai_token_budget", 0)
    captured = {}

    def fake_completion(system_prompt, user_prompt, max_tokens=1800):
        captured["chars"] = len(system_prompt) + len(user_prompt)
        captured["max_tokens"] = max_tokens
        return {"summary": "ok", "headings": [], "key_takeaways": [], "bullet_points": []}

    monkeypatch.setattr(ai, "_json_completion", fake_completion)
    ai.generate_summary_content("word " * 100_000, "detailed")
    estimated_tokens = captured["chars"] / 4 + captured["max_tokens"]
    assert estimated_tokens < 8000


def test_condense_text_keeps_every_section_heading_and_fits():
    from backend.services.ai import condense_text

    sections = [f"{i}. Section heading {i}\n" + f"Key fact {i} is important. " + ("Long filler sentence. " * 200) for i in range(1, 11)]
    text = "\n\n".join(sections)
    result = condense_text(text, 6000)
    assert len(result) <= 6000
    for i in range(1, 11):
        assert f"Section heading {i}" in result
        assert f"Key fact {i} is important." in result
