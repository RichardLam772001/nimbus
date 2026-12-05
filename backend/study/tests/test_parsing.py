import io

import pytest

from study import parsing

VTT = """WEBVTT

1
00:00:01.000 --> 00:00:04.000
Today we cover <c>osmosis</c>.

2
00:00:04.000 --> 00:00:06.500
Today we cover <c>osmosis</c>.

3
00:00:06.500 --> 00:00:09.000
Fun fact, this won't be on the exam.
"""

SRT = """1
00:00:01,000 --> 00:00:03,000
Water moves to higher solute concentration.

2
00:00:03,000 --> 00:00:05,000
Know this for the midterm.
"""


def test_vtt_drops_timestamps_tags_and_repeated_cues():
    text = parsing.extract_text("lecture.vtt", VTT.encode())
    assert text == "Today we cover osmosis. Fun fact, this won't be on the exam."


def test_srt_is_joined_into_prose():
    text = parsing.extract_text("lecture.srt", SRT.encode())
    assert text == "Water moves to higher solute concentration. Know this for the midterm."


def test_plain_text_passes_through():
    assert parsing.extract_text("notes.md", b"# Cells\nNucleus holds DNA.\n") == "# Cells\nNucleus holds DNA."


def test_docx_paragraphs_and_tables():
    from docx import Document

    doc = Document()
    doc.add_paragraph("Photosynthesis makes glucose.")
    table = doc.add_table(rows=1, cols=2)
    table.rows[0].cells[0].text = "Input"
    table.rows[0].cells[1].text = "CO2"
    buf = io.BytesIO()
    doc.save(buf)
    text = parsing.extract_text("notes.docx", buf.getvalue())
    assert "Photosynthesis makes glucose." in text
    assert "Input | CO2" in text


def test_pptx_includes_slide_numbers_and_speaker_notes():
    from pptx import Presentation

    deck = Presentation()
    slide = deck.slides.add_slide(deck.slide_layouts[1])
    slide.shapes.title.text = "Newton's second law"
    slide.placeholders[1].text = "F = ma"
    slide.notes_slide.notes_text_frame.text = "Always on the exam."
    buf = io.BytesIO()
    deck.save(buf)
    text = parsing.extract_text("week3.pptx", buf.getvalue())
    assert text.startswith("[Slide 1]")
    assert "F = ma" in text
    assert "Speaker notes: Always on the exam." in text


def test_audio_uses_the_transcriber():
    text = parsing.extract_text("lecture.m4a", b"...", transcribe=lambda name, data: f"spoken in {name}")
    assert text == "spoken in lecture.m4a"


def test_audio_without_transcriber_is_rejected():
    with pytest.raises(parsing.UnsupportedFile):
        parsing.extract_text("lecture.mp3", b"...")


def test_unknown_types_are_rejected():
    with pytest.raises(parsing.UnsupportedFile):
        parsing.extract_text("photo.heic", b"...")


@pytest.mark.parametrize(
    "name,kind",
    [
        ("lecture4.vtt", "transcript"),
        ("Week 2 transcript.txt", "transcript"),
        ("week2.pptx", "slides"),
        ("chapter 3.pdf", "reading"),
        ("my notes.md", "notes"),
    ],
)
def test_guess_kind(name, kind):
    assert parsing.guess_kind(name) == kind
