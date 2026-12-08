import base64
import io
import logging
import random
from typing import Dict, Tuple
from urllib.parse import quote

import httpx
from fastapi import HTTPException
from PIL import Image, ImageOps

from backend.core.config import settings
from backend.schemas import AestheticStyle, InstagramRatio
from backend.services.ai import get_image_client

logger = logging.getLogger(__name__)
# The free provider stamps a small logo in the bottom strip; trim it before cropping.
POLLINATIONS_TRIM_BOTTOM = 0.07

STYLE_GUIDANCE: Dict[str, str] = {
    "minimalist": "minimal composition, restrained palette, generous negative space, tactile natural materials",
    "cinematic": "cinematic still, intentional frame, atmospheric light, nuanced film color grade",
    "vintage": "nostalgic analog photograph, warm aged colors, subtle grain, softly imperfect texture",
    "moody": "deep tonal range, directional low-key light, rich shadows, quiet dramatic atmosphere",
    "luxury": "refined luxury editorial, premium materials, elegant restraint, soft sculptural lighting",
    "pinterest-inspired": "curated lifestyle editorial, warm natural daylight, artful still-life styling, gentle tones",
    "film-photography": "authentic 35mm film photograph, organic grain, natural color response, candid imperfection",
    "editorial": "contemporary magazine editorial, thoughtful art direction, clean composition, elevated natural light",
}

RATIO_SETTINGS: Dict[str, Tuple[str, float, int, int]] = {
    "1:1": ("1024x1024", 1.0, 1080, 1080),
    "4:5": ("1024x1536", 4 / 5, 1080, 1350),
    "9:16": ("1024x1536", 9 / 16, 1080, 1920),
}


def _pollinations_image(prompt: str, width: int, height: int) -> bytes:
    url = f"{settings.pollinations_base_url.rstrip('/')}/{quote(prompt[:1500], safe='')}"
    params = {"width": width, "height": height, "nologo": "true", "seed": random.randint(1, 10_000_000)}
    try:
        response = httpx.get(url, params=params, timeout=120.0, follow_redirects=True)
        response.raise_for_status()
        if not response.headers.get("content-type", "").startswith("image/"):
            raise ValueError("The image provider did not return an image.")
        return response.content
    except Exception as exc:
        logger.error("Pollinations image request failed: %s", type(exc).__name__)
        raise HTTPException(status_code=502, detail="The free image service is busy or unavailable. Wait a few seconds and try again.") from exc


def _generate(prompt: str, openai_size: str, width: int, height: int) -> Tuple[bytes, float]:
    """Return (image bytes, fraction of height to trim from the bottom)."""
    if settings.resolved_image_provider == "pollinations":
        return _pollinations_image(prompt, width, height), POLLINATIONS_TRIM_BOTTOM
    return _image_response(prompt, openai_size), 0.0


def _image_response(prompt: str, size: str) -> bytes:
    client = get_image_client()
    try:
        response = client.images.generate(
            model=settings.openai_image_model,
            prompt=prompt,
            size=size,
            quality="medium",
        )
        image = response.data[0]
        if not image.b64_json:
            raise ValueError("The image provider did not return image data.")
        return base64.b64decode(image.b64_json)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail="The image provider could not complete this request. Try a different prompt or retry shortly.") from exc


def _crop_to_ratio(image_bytes: bytes, ratio: float, width: int, height: int, trim_bottom: float = 0.0) -> bytes:
    try:
        image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        if trim_bottom:
            image = image.crop((0, 0, image.width, int(image.height * (1 - trim_bottom))))
        source_width, source_height = image.size
        source_ratio = source_width / source_height
        if source_ratio > ratio:
            crop_width = int(source_height * ratio)
            left = (source_width - crop_width) // 2
            image = image.crop((left, 0, left + crop_width, source_height))
        elif source_ratio < ratio:
            crop_height = int(source_width / ratio)
            top = (source_height - crop_height) // 2
            image = image.crop((0, top, source_width, top + crop_height))
        resampling = getattr(Image, "Resampling", Image).LANCZOS
        image = ImageOps.fit(image, (width, height), method=resampling, centering=(0.5, 0.48))
        output = io.BytesIO()
        image.save(output, format="PNG", optimize=True)
        return output.getvalue()
    except Exception as exc:
        raise HTTPException(status_code=502, detail="The generated image could not be processed into the requested aspect ratio.") from exc


def generate_social_image(prompt: str, style: AestheticStyle, aspect_ratio: InstagramRatio) -> bytes:
    size, ratio, width, height = RATIO_SETTINGS[aspect_ratio]
    full_prompt = (
        f"Create a polished Instagram-ready photograph. Visual direction: {STYLE_GUIDANCE[style]}. "
        f"Subject and scene: {prompt.strip()}. Compose for a {aspect_ratio} portrait/square crop. "
        "No words, lettering, logos, watermarks, borders, or user-interface elements."
    )
    generated, trim = _generate(full_prompt, size, width, int(height * (1 + POLLINATIONS_TRIM_BOTTOM)))
    return _crop_to_ratio(generated, ratio, width, height, trim)


def generate_presentation_cover(prompt: str) -> bytes:
    full_prompt = (
        "Create a professional, understated editorial photograph to accompany a PowerPoint presentation. "
        f"Subject: {prompt.strip()}. Wide landscape image, cinematic but natural, crisp focus, "
        "art-directed color palette, with uncluttered negative space toward the left for slide text. "
        "No words, lettering, logos, watermarks, borders, or user-interface elements."
    )
    generated, trim = _generate(full_prompt, "1536x1024", 1600, int(900 * (1 + POLLINATIONS_TRIM_BOTTOM)))
    return _crop_to_ratio(generated, 16 / 9, 1600, 900, trim)
