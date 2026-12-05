"""Turn uploaded files into plain text the model can read."""

import io
import re
from pathlib import PurePath

TEXT_EXT = {".txt", ".md", ".markdown", ".csv", ".rtf", ".tex", ".html", ".htm"}
CAPTION_EXT = {".vtt", ".srt"}
AUDIO_EXT = {".mp3", ".m4a", ".wav", ".webm", ".mp4", ".mpeg", ".mpga", ".ogg", ".flac"}
SUPPORTED = TEXT_EXT | CAPTION_EXT | AUDIO_EXT | {".pdf", ".docx", ".pptx"}


class UnsupportedFile(ValueError):
    pass


_TIMESTAMP = re.compile(
    r"^\s*(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->\s*(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}.*$"
)
_CUE_NUMBER = re.compile(r"^\s*\d+\s*$")
_VTT_TAG = re.compile(r"<[^>]+>")


def clean_captions(text: str) -> str:
    """Strip WebVTT/SRT headers, cue numbers and timestamps; join the spoken lines."""
    lines: list[str] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line == "WEBVTT" or line.startswith(("NOTE", "STYLE", "Kind:", "Language:")):
            continue
        if _TIMESTAMP.match(line) or _CUE_NUMBER.match(line):
            continue
        line = _VTT_TAG.sub("", line).strip()
        # Auto-captions often repeat the previous cue verbatim.
        if line and (not lines or lines[-1] != line):
            lines.append(line)
    return " ".join(lines)


def guess_kind(filename: str) -> str:
    ext = PurePath(filename).suffix.lower()
    lower = filename.lower()
    if ext in CAPTION_EXT or ext in AUDIO_EXT or "transcript" in lower or "recording" in lower:
        return "transcript"
    if ext == ".pptx" or "slide" in lower or "deck" in lower:
        return "slides"
    if "reading" in lower or "chapter" in lower:
        return "reading"
    return "notes"


def _pdf(data: bytes) -> str:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    pages = []
    for i, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if text:
            pages.append(f"[Page {i}]\n{text}")
    return "\n\n".join(pages)


def _docx(data: bytes) -> str:
    from docx import Document

    doc = Document(io.BytesIO(data))
    parts = [p.text for p in doc.paragraphs if p.text.strip()]
    for table in doc.tables:
        for row in table.rows:
            parts.append(" | ".join(cell.text.strip() for cell in row.cells))
    return "\n".join(parts)


def _pptx(data: bytes) -> str:
    from pptx import Presentation

    deck = Presentation(io.BytesIO(data))
    slides = []
    for i, slide in enumerate(deck.slides, start=1):
        texts = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                text = shape.text_frame.text.strip()
                if text:
                    texts.append(text)
        if slide.has_notes_slide:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                texts.append(f"Speaker notes: {notes}")
        if texts:
            slides.append(f"[Slide {i}]\n" + "\n".join(texts))
    return "\n\n".join(slides)


def extract_text(filename: str, data: bytes, transcribe=None) -> str:
    """Return the text of one upload. `transcribe(filename, data)` handles audio."""
    ext = PurePath(filename).suffix.lower()
    if ext in TEXT_EXT:
        return data.decode("utf-8", errors="replace").strip()
    if ext in CAPTION_EXT:
        return clean_captions(data.decode("utf-8", errors="replace"))
    if ext == ".pdf":
        return _pdf(data)
    if ext == ".docx":
        return _docx(data)
    if ext == ".pptx":
        return _pptx(data)
    if ext in AUDIO_EXT:
        if transcribe is None:
            raise UnsupportedFile(f"{filename}: audio needs a transcription model.")
        return transcribe(filename, data).strip()
    raise UnsupportedFile(
        f"{filename}: this file type isn't supported. Use PDF, PPTX, DOCX, TXT, MD, VTT, SRT or audio."
    )
