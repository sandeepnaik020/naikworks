from io import BytesIO

from PIL import Image
from pptx import Presentation

from backend.core.config import settings


def _summary_content(text, length):
    return {
        "summary": f"A concise {length} summary of the source: {text[:120]}",
        "headings": ["Context", "Recommended direction"],
        "key_takeaways": ["Focus on the audience", "Make the next step specific"],
        "bullet_points": ["Define the goal", "Support the key point", "End with an action"],
    }


def _slide_content(topic, slide_count, style, theme, reference_text):
    slides = []
    for index in range(slide_count):
        if index == 0:
            title = f"Introduction — {topic}"
        elif index == slide_count - 1:
            title = "Conclusion — Next steps"
        else:
            title = f"Insight {index}: {topic}"
        slides.append({"title": title, "bullets": ["A clear point", "A practical action"]})
    return slides


def _fake_png():
    buffer = BytesIO()
    Image.new("RGB", (256, 320), color=(170, 190, 160)).save(buffer, format="PNG")
    return buffer.getvalue()


def test_health_endpoint(client):
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_summary_endpoint_and_txt_pdf_downloads(client, workspace_headers, monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "openai_api_key", "test-key")
    monkeypatch.setattr(settings, "storage_dir", tmp_path / "generated")
    monkeypatch.setattr("backend.api.routes.summaries.generate_summary_content", _summary_content)

    response = client.post(
        "/api/v1/summaries",
        headers=workspace_headers,
        data={"length": "short", "text": "A strong product story begins with a clear audience."},
        files=[("files", ("brief.txt", b"The customer needs a useful next step.", "text/plain"))],
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["length"] == "short"
    assert result["headings"] == ["Context", "Recommended direction"]
    assert result["source_files"] == ["Pasted text", "brief.txt"]

    text_download = client.get(f"/api/v1/summaries/{result['id']}/download?format=txt", headers=workspace_headers)
    pdf_download = client.get(f"/api/v1/summaries/{result['id']}/download?format=pdf", headers=workspace_headers)
    assert text_download.status_code == 200
    assert "KEY TAKEAWAYS" in text_download.text
    assert pdf_download.status_code == 200
    assert pdf_download.content.startswith(b"%PDF-")

    other_workspace = client.get(f"/api/v1/summaries/{result['id']}/download?format=txt", headers={"X-Session-ID": "02c7a6a2-f984-4ed1-bdf1-4ad845a4a824"})
    assert other_workspace.status_code == 404


def test_summary_requires_provider_configuration(client, workspace_headers, monkeypatch):
    monkeypatch.setattr(settings, "ai_provider", "groq")
    monkeypatch.setattr(settings, "groq_api_key", "")
    response = client.post(
        "/api/v1/summaries",
        headers=workspace_headers,
        data={"text": "This document has enough content to summarize."},
    )
    assert response.status_code == 503
    assert "GROQ_API_KEY" in response.json()["detail"]


def test_presentation_generation_and_download(client, workspace_headers, monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "openai_api_key", "test-key")
    monkeypatch.setattr(settings, "storage_dir", tmp_path / "generated")
    monkeypatch.setattr("backend.api.routes.presentations.generate_presentation_content", _slide_content)

    response = client.post(
        "/api/v1/presentations",
        headers=workspace_headers,
        data={"topic": "A launch plan", "slide_count": "4", "style": "modern", "theme": "sage", "include_cover_image": "false"},
        files=[("files", ("reference.txt", b"Audience, product, and timeline notes.", "text/plain"))],
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["slide_count"] == 4
    assert result["slide_titles"][0].startswith("Introduction")
    assert result["slide_titles"][-1].startswith("Conclusion")

    downloaded = client.get(result["download_url"], headers=workspace_headers)
    assert downloaded.status_code == 200
    presentation = Presentation(BytesIO(downloaded.content))
    assert len(presentation.slides) == 4
    slide_text = " ".join(shape.text for slide in presentation.slides for shape in slide.shapes if shape.has_text_frame)
    assert "A clear point" in slide_text


def test_presentation_can_be_built_from_files_without_a_topic(client, workspace_headers, monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "storage_dir", tmp_path / "generated")
    captured = {}

    def fake(topic, slide_count, style, theme, reference_text):
        captured["topic"], captured["reference"] = topic, reference_text
        return [{"title": "Introduction — AquaSense Report", "bullets": ["a", "b"]}] + [
            {"title": f"Slide {i}", "bullets": ["a", "b"]} for i in range(slide_count - 2)
        ] + [{"title": "Conclusion — Next steps", "bullets": ["a", "b"]}]

    monkeypatch.setattr("backend.api.routes.presentations.generate_presentation_content", fake)
    response = client.post(
        "/api/v1/presentations",
        headers=workspace_headers,
        data={"slide_count": "3"},
        files=[("files", ("report.txt", b"AquaSense project report: water use fell 32 percent.", "text/plain"))],
    )
    assert response.status_code == 200, response.text
    assert captured["topic"] == "" and "32 percent" in captured["reference"]
    assert response.json()["topic"] == "AquaSense Report"

    neither = client.post("/api/v1/presentations", headers=workspace_headers, data={"slide_count": "3"})
    assert neither.status_code == 422


def test_presentation_requires_openai_key_and_valid_slide_count(client, workspace_headers, monkeypatch):
    monkeypatch.setattr(settings, "ai_provider", "groq")
    monkeypatch.setattr(settings, "groq_api_key", "")
    invalid = client.post(
        "/api/v1/presentations",
        headers=workspace_headers,
        data={"topic": "A launch plan", "slide_count": "2"},
    )
    assert invalid.status_code == 422

    missing_key = client.post(
        "/api/v1/presentations",
        headers=workspace_headers,
        data={"topic": "A launch plan", "slide_count": "4"},
    )
    assert missing_key.status_code == 503


def test_image_generation_preview_download_and_history(client, workspace_headers, monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "openai_api_key", "test-key")
    monkeypatch.setattr(settings, "storage_dir", tmp_path / "generated")
    monkeypatch.setattr("backend.api.routes.images.generate_social_image", lambda prompt, style, ratio: _fake_png())

    created = client.post(
        "/api/v1/images",
        headers=workspace_headers,
        json={"prompt": "A quiet sunlit breakfast table with figs", "style": "editorial", "aspect_ratio": "4:5"},
    )
    assert created.status_code == 200, created.text
    result = created.json()
    assert result["aspect_ratio"] == "4:5"
    preview = client.get(result["preview_url"], headers=workspace_headers)
    download = client.get(result["download_url"], headers=workspace_headers)
    assert preview.status_code == 200 and preview.headers["content-type"] == "image/png"
    assert download.status_code == 200 and download.content.startswith(b"\x89PNG")

    history = client.get("/api/v1/history", headers=workspace_headers)
    assert history.status_code == 200
    assert history.json()[0]["kind"] == "image"
    assert history.json()[0]["has_download"] is True


def test_image_validation_and_missing_provider(client, workspace_headers, monkeypatch):
    monkeypatch.setattr(settings, "openai_api_key", "")
    monkeypatch.setattr(settings, "image_provider", "openai")
    invalid = client.post("/api/v1/images", headers=workspace_headers, json={"prompt": "short", "style": "editorial", "aspect_ratio": "2:3"})
    assert invalid.status_code == 422
    missing_key = client.post("/api/v1/images", headers=workspace_headers, json={"prompt": "A warm editorial still life of flowers", "style": "editorial", "aspect_ratio": "4:5"})
    assert missing_key.status_code == 503
