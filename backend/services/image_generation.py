import base64
import io
from typing import Dict, Tuple

from fastapi import HTTPException
from PIL import Image, ImageOps

from backend.core.config import settings
from backend.schemas import AestheticStyle, InstagramRatio
from backend.services.ai import get_image_client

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


def _crop_to_ratio(image_bytes: bytes, ratio: float, width: int, height: int) -> bytes:
    try:
        image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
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
    generated = _image_response(full_prompt, size)
    return _crop_to_ratio(generated, ratio, width, height)


def generate_presentation_cover(prompt: str) -> bytes:
    full_prompt = (
        "Create a professional, understated editorial photograph to accompany a PowerPoint presentation. "
        f"Subject: {prompt.strip()}. Wide landscape image, cinematic but natural, crisp focus, "
        "art-directed color palette, with uncluttered negative space toward the left for slide text. "
        "No words, lettering, logos, watermarks, borders, or user-interface elements."
    )
    generated = _image_response(full_prompt, "1536x1024")
    return _crop_to_ratio(generated, 16 / 9, 1600, 900)
