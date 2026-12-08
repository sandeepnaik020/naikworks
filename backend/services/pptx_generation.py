import io
from typing import Dict, List, Optional, Tuple

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.util import Inches, Pt


THEMES: Dict[str, Dict[str, str]] = {
    "sage": {"background": "F7F6EF", "ink": "26372D", "accent": "456A51", "highlight": "D97958", "soft": "E8EEE4", "white": "FFFFFF"},
    "midnight": {"background": "17242A", "ink": "F5F2E9", "accent": "B7C7A8", "highlight": "E89A79", "soft": "28383D", "white": "FFFFFF"},
    "sand": {"background": "F5F0E7", "ink": "3D3328", "accent": "94714D", "highlight": "C87554", "soft": "ECE2D2", "white": "FFFFFF"},
    "rose": {"background": "F7F0EF", "ink": "3E3036", "accent": "926D75", "highlight": "C56F62", "soft": "EFE2E1", "white": "FFFFFF"},
}

STYLE_FONTS: Dict[str, Tuple[str, str]] = {
    "editorial": ("Georgia", "Aptos"),
    "minimal": ("Aptos Display", "Aptos"),
    "modern": ("Aptos Display", "Aptos"),
    "cinematic": ("Georgia", "Aptos"),
    "luxury": ("Georgia", "Aptos"),
}


def _rgb(hex_color: str) -> RGBColor:
    return RGBColor.from_string(hex_color)


def _add_text(slide, text: str, x: float, y: float, w: float, h: float, *, size: int, color: str, font: str, bold: bool = False, align=PP_ALIGN.LEFT):
    shape = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    frame = shape.text_frame
    frame.clear()
    frame.word_wrap = True
    frame.margin_left = Inches(0)
    frame.margin_right = Inches(0)
    frame.margin_top = Inches(0)
    frame.margin_bottom = Inches(0)
    frame.vertical_anchor = MSO_ANCHOR.MIDDLE
    paragraph = frame.paragraphs[0]
    paragraph.alignment = align
    paragraph.text = text
    paragraph.font.name = font
    paragraph.font.size = Pt(size)
    paragraph.font.bold = bold
    paragraph.font.color.rgb = _rgb(color)
    return shape


def _set_background(slide, color: str) -> None:
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = _rgb(color)


def _add_footer(slide, index: int, palette: Dict[str, str], body_font: str) -> None:
    line = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.7), Inches(7.05), Inches(11.95), Inches(0.012))
    line.fill.solid()
    line.fill.fore_color.rgb = _rgb(palette["soft"])
    line.line.fill.background()
    _add_text(slide, "NAIKWORKS  /  YOUR IDEAS, WELL TOLD", 0.72, 7.13, 8.8, 0.18, size=7, color=palette["accent"], font=body_font, bold=True)
    _add_text(slide, f"{index:02d}", 12.05, 7.1, 0.55, 0.23, size=9, color=palette["accent"], font=body_font, align=PP_ALIGN.RIGHT)


def build_presentation(topic: str, slides: List[Dict[str, object]], theme: str, style: str, cover_image: Optional[bytes] = None) -> bytes:
    palette = THEMES[theme]
    head_font, body_font = STYLE_FONTS[style]
    presentation = Presentation()
    presentation.slide_width = Inches(13.333)
    presentation.slide_height = Inches(7.5)
    blank_layout = presentation.slide_layouts[6]

    for index, content in enumerate(slides):
        slide = presentation.slides.add_slide(blank_layout)
        title = str(content["title"])
        bullets = [str(point) for point in content["bullets"]]
        _set_background(slide, palette["background"])
        notes = str(content.get("notes") or "").strip()
        if notes:
            slide.notes_slide.notes_text_frame.text = notes

        if index == 0:
            if cover_image:
                slide.shapes.add_picture(io.BytesIO(cover_image), 0, 0, width=presentation.slide_width, height=presentation.slide_height)
                overlay = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, presentation.slide_width, presentation.slide_height)
                overlay.fill.solid()
                overlay.fill.fore_color.rgb = _rgb(palette["ink"])
                overlay.fill.transparency = 26
                overlay.line.fill.background()
            else:
                accent = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(9.1), Inches(-1.0), Inches(5.2), Inches(5.2))
                accent.fill.solid()
                accent.fill.fore_color.rgb = _rgb(palette["soft"])
                accent.fill.transparency = 12
                accent.line.fill.background()
                accent_two = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(10.3), Inches(4.6), Inches(3.2), Inches(3.2))
                accent_two.fill.solid()
                accent_two.fill.fore_color.rgb = _rgb(palette["highlight"])
                accent_two.fill.transparency = 15
                accent_two.line.fill.background()
            light = palette["white"] if cover_image or theme == "midnight" else palette["ink"]
            eyebrow_color = palette["soft"] if cover_image or theme == "midnight" else palette["accent"]
            _add_text(slide, "NAIKWORKS  /  PRESENTATION", 0.8, 0.78, 6.5, 0.25, size=9, color=eyebrow_color, font=body_font, bold=True)
            _add_text(slide, title, 0.78, 2.0, 9.0, 2.1, size=36, color=light, font=head_font, bold=style in {"modern", "minimal"})
            _add_text(slide, "A clear story, built from your brief.", 0.82, 4.5, 7.4, 0.42, size=15, color=eyebrow_color, font=body_font)
            _add_text(slide, f"{len(slides)} SLIDES  /  {style.upper()}", 0.82, 6.48, 5.7, 0.25, size=8, color=eyebrow_color, font=body_font, bold=True)
            continue

        _add_text(slide, f"{index + 1:02d}  /  {style.upper()}", 0.75, 0.52, 4.8, 0.22, size=8, color=palette["accent"], font=body_font, bold=True)
        _add_text(slide, title, 0.72, 0.96, 11.5, 0.78, size=29, color=palette["ink"], font=head_font, bold=style in {"modern", "minimal"})
        divider = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.75), Inches(1.92), Inches(0.68), Inches(0.045))
        divider.fill.solid()
        divider.fill.fore_color.rgb = _rgb(palette["highlight"])
        divider.line.fill.background()

        body_shape = slide.shapes.add_textbox(Inches(0.85), Inches(2.35), Inches(11.4), Inches(4.0))
        body_frame = body_shape.text_frame
        body_frame.clear()
        body_frame.word_wrap = True
        body_frame.margin_left = Inches(0.06)
        body_frame.margin_right = Inches(0.06)
        body_frame.margin_top = Inches(0.08)
        body_frame.margin_bottom = Inches(0.08)
        for point_index, point in enumerate(bullets):
            paragraph = body_frame.paragraphs[0] if point_index == 0 else body_frame.add_paragraph()
            paragraph.text = f"•  {point}"
            paragraph.level = 0
            paragraph.space_after = Pt(19)
            paragraph.font.name = body_font
            paragraph.font.size = Pt(20)
            paragraph.font.color.rgb = _rgb(palette["ink"])
        side = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(11.98), Inches(2.38), Inches(0.65), Inches(3.55))
        side.fill.solid()
        side.fill.fore_color.rgb = _rgb(palette["soft"])
        side.line.fill.background()
        _add_text(slide, f"{index + 1:02d}", 12.04, 2.56, 0.52, 0.36, size=10, color=palette["accent"], font=body_font, bold=True, align=PP_ALIGN.CENTER)
        _add_footer(slide, index + 1, palette, body_font)

    output = io.BytesIO()
    presentation.save(output)
    return output.getvalue()
