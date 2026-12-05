"""Prompts: sort the material, then write questions.

The rules are kept apart from the reply formats so the same rules drive both
the in-app model calls and the copy-and-paste prompt for ChatGPT.
"""

EXTRACT_INTRO = """\
You prepare students for exams. A student has uploaded course material: lecture \
slides, their own notes, readings, and transcripts of recorded lectures. Your job is \
to sort every substantive piece of that material into one of two piles:

KEPT: what the student needs to know to pass the exam.
LEFT OUT: what they can safely skip.
"""

# How to tell what's examinable. Shared by question sorting and study guides.
DECIDE_RULES = """\
How to decide
- Treat as examinable by default: definitions, named concepts, theorems, laws, \
formulas and what each symbol means, processes and the order of their steps, \
algorithms, cause-and-effect relationships, comparisons and distinctions the \
instructor draws, classifications, key dates, people and numbers that the material \
treats as important, and the method behind worked examples.
- Slide and handout content is examinable unless the instructor says otherwise.
- Raise priority when the instructor signals it: "this will be on the exam", \
"make sure you know", "important", "common mistake", "I always ask about this", \
repeating a point, or writing it on the board.
- Leave out anything the instructor explicitly excludes: "this won't be on the \
exam", "you don't need to memorize this", "just for fun", "fun fact", "I won't test \
you on this", "for your curiosity only", "beyond the scope of this course". The \
exclusion covers the thing they were talking about at that moment, not the rest \
of the lecture. If the instructor later reverses it ("actually, do know this one"), keep it.
- A spoken exclusion in a transcript overrides the same content on a slide.
- Leave out tangents and anecdotes (personal stories, jokes, history told for \
color), course logistics (office hours, deadlines, grading policy, room changes, \
announcements, tech problems), and filler ("um, so, where was I").
- When the same idea appears more than once, keep it once, using the clearest \
statement, and list the repeat as left out with category "duplicate". A repeat \
across a slide and a transcript is a signal that the idea matters.
- Content mentioned only in passing from another unit or a prerequisite course is \
left out unless it is needed to understand this unit.
- If you can't tell whether something is examinable, keep it when it is real \
course content and leave it out when it is color.

Never add facts that are not in the material. Correct obvious transcription errors \
in your own wording (e.g. "my toe sis" means "mitosis"), but quote excerpts as written."""

EXTRACT_RULES = EXTRACT_INTRO + "\n" + DECIDE_RULES

EXTRACT_FORMAT = """\
Reply with one JSON object and nothing else:
{
  "kept": [
    {
      "point": "One self-contained statement a student could study from, in plain language. Include the specific term, number or relationship.",
      "excerpt": "A short verbatim quote (25 words max) from the material this point comes from.",
      "source": "The source name exactly as given in the SOURCE header.",
      "topic": "A 1-4 word topic label, reused across related points."
    }
  ],
  "left_out": [
    {
      "excerpt": "A short verbatim quote (25 words max) of what you left out.",
      "source": "The source name exactly as given in the SOURCE header.",
      "category": "not_on_exam | tangent | logistics | duplicate | filler",
      "reason": "One short sentence a student would understand, e.g. 'The professor said this story won't be tested.'"
    }
  ]
}

List items in the order they appear in the material. Split compound ideas into \
separate kept points. Don't list every filler word: group small pieces of filler \
into one left-out item per source."""

EXTRACT_SYSTEM = EXTRACT_RULES + "\n\n" + EXTRACT_FORMAT

def extract_user(sources: list[tuple[str, str, str]]) -> str:
    """sources: (name, kind, text)."""
    blocks = [
        f'=== SOURCE: "{name}" (type: {kind}) ===\n{text.strip()}\n=== END SOURCE ==='
        for name, kind, text in sources
    ]
    return "Sort this material.\n\n" + "\n\n".join(blocks)


QUESTION_RULES = """\
You write practice exam questions. Write them only from the numbered study points \
you are given. Each question tests one or two points, and a student who learned \
those points can answer it.

Good questions
- Test understanding and the facts that matter, not the wording of the notes. \
Prefer "what happens when", "which of these is", "why does" over recall of a phrase.
- Spread questions across topics in proportion to how much material each topic has.
- Are self-contained: the question never says "according to the lecture" or \
"in the slides".
- Never give away the answer in the question.

Multiple choice ("mc")
- Exactly 4 choices, exactly one correct.
- Wrong choices are plausible: related terms, common misconceptions, or other \
values from the same material. They are similar in length and grammar to the \
right one.
- No "all of the above", "none of the above", or joke choices.

Fill in the blank ("fill")
- A single sentence with exactly one blank written as ____ (four underscores).
- The blank is a key term, name or number, 1-4 words long.
- "accepted" lists other spellings and forms that should also count: \
abbreviations, singular/plural, with or without units, the symbol and the word.

Every question has a one or two sentence "explanation" that teaches why the \
answer is right, and "point_ids" naming the study points it tests."""

QUESTION_FORMAT = """\
Reply with one JSON object and nothing else:
{
  "questions": [
    {"type": "mc", "prompt": "...", "choices": ["...", "...", "...", "..."], "answer": "the exact text of the correct choice", "explanation": "...", "point_ids": [1]},
    {"type": "fill", "prompt": "... ____ ...", "answer": "...", "accepted": ["..."], "explanation": "...", "point_ids": [2]}
  ]
}"""

QUESTION_SYSTEM = QUESTION_RULES + "\n\n" + QUESTION_FORMAT

def question_user(points: list[tuple[int, str, str]], count: int, kinds: list[str]) -> str:
    """points: (id, topic, text)."""
    listing = "\n".join(f"{pid}. [{topic or 'General'}] {text}" for pid, topic, text in points)
    return (
        f"{type_instructions(count, kinds)}\n"
        f"If there are fewer good questions than that in the points, write fewer rather than padding.\n\n"
        f"Study points:\n{listing}"
    )


QUESTION_RULES = """\
You write practice exam questions. Write them only from the numbered study points \
you are given. Each question tests one or two points, and a student who learned \
those points can answer it.

Good questions
- Test understanding and the facts that matter, not the wording of the notes. \
Prefer "what happens when", "which of these is", "why does" over recall of a phrase.
- Spread questions across topics in proportion to how much material each topic has.
- Are self-contained: the question never says "according to the lecture" or \
"in the slides".
- Never give away the answer in the question.

Multiple choice ("mc")
- Exactly 4 choices, exactly one correct.
- Wrong choices are plausible: related terms, common misconceptions, or other \
values from the same material. They are similar in length and grammar to the \
right one.
- No "all of the above", "none of the above", or joke choices.

Fill in the blank ("fill")
- A single sentence with exactly one blank written as ____ (four underscores).
- The blank is a key term, name or number, 1-4 words long.
- "accepted" lists other spellings and forms that should also count: \
abbreviations, singular/plural, with or without units, the symbol and the word.

Every question has a one or two sentence "explanation" that teaches why the \
answer is right, and "point_ids" naming the study points it tests."""

QUESTION_FORMAT = """\
Reply with one JSON object and nothing else:
{
  "questions": [
    {"type": "mc", "prompt": "...", "choices": ["...", "...", "...", "..."], "answer": "the exact text of the correct choice", "explanation": "...", "point_ids": [1]},
    {"type": "fill", "prompt": "... ____ ...", "answer": "...", "accepted": ["..."], "explanation": "...", "point_ids": [2]}
  ]
}"""

QUESTION_SYSTEM = QUESTION_RULES + "\n\n" + QUESTION_FORMAT

def question_user(points: list[tuple[int, str, str]], count: int, kinds: list[str]) -> str:
    """points: (id, topic, text)."""
    labels = {"mc": "multiple choice (mc)", "fill": "fill in the blank (fill)"}
    allowed = " and ".join(labels[k] for k in kinds)
    mix = (
        "Use roughly two multiple choice questions for every fill in the blank."
        if len(kinds) == 2
        else f"Use only {labels[kinds[0]]} questions."
    )
    listing = "\n".join(f"{pid}. [{topic or 'General'}] {text}" for pid, topic, text in points)
    return (
        f"Write {count} questions. Allowed types: {allowed}. {mix}\n"
        f"If there are fewer good questions than that in the points, write fewer rather than padding.\n\n"
        f"Study points:\n{listing}"
    )


def type_instructions(count: int, kinds: list[str]) -> str:
    labels = {"mc": "multiple choice (mc)", "fill": "fill in the blank (fill)"}
    allowed = " and ".join(labels[k] for k in kinds)
    mix = (
        "Use roughly two multiple choice questions for every fill in the blank."
        if len(kinds) == 2
        else f"Use only {labels[kinds[0]]} questions."
    )
    return f"Write {count} questions. Allowed types: {allowed}. {mix}"


CHATGPT_FORMAT = """\
Reply with only one JSON object inside a ```json code block, with nothing before or after it. Use exactly this shape:

{
  "kept": [
    {"id": 1, "point": "...", "excerpt": "...", "source": "...", "topic": "..."}
  ],
  "left_out": [
    {"excerpt": "...", "source": "...", "category": "not_on_exam | tangent | logistics | duplicate | filler", "reason": "..."}
  ],
  "questions": [
    {"type": "mc", "prompt": "...", "choices": ["...", "...", "...", "..."], "answer": "the exact text of the correct choice", "explanation": "...", "point_ids": [1]},
    {"type": "fill", "prompt": "... ____ ...", "answer": "...", "accepted": ["..."], "explanation": "...", "point_ids": [2]}
  ]
}

Number the kept points 1, 2, 3 and so on in "id", and use those numbers in each question's "point_ids". \
The JSON must be valid: double quotes, no trailing commas, no comments. \
If the reply is long, keep going until the JSON is complete; don't stop early or summarise."""


def chatgpt_prompt(sources: list[tuple[str, str, str]], count: int, kinds: list[str]) -> str:
    """One self-contained prompt that does both steps, for pasting into ChatGPT."""
    blocks = "\n\n".join(
        f'=== SOURCE: "{name}" (type: {kind}) ===\n{text.strip()}\n=== END SOURCE ==='
        for name, kind, text in sources
    )
    return (
        "You are helping a student prepare for an exam. Below is their course material. "
        "Do two things, then reply with a single JSON object.\n\n"
        "PART 1: SORT THE MATERIAL\n\n"
        f"{EXTRACT_RULES}\n\n"
        "List kept and left-out items in the order they appear in the material. Split compound ideas "
        "into separate kept points. Group small pieces of filler into one left-out item per source.\n\n"
        "PART 2: WRITE PRACTICE QUESTIONS\n\n"
        "Write them only from your kept points.\n\n"
        f"{QUESTION_RULES}\n\n"
        f"{type_instructions(count, kinds)} If there are fewer good questions than that in the points, "
        "write fewer rather than padding.\n\n"
        "YOUR REPLY\n\n"
        f"{CHATGPT_FORMAT}\n\n"
        "THE MATERIAL\n\n"
        f"{blocks}\n"
    )


MORE_FORMAT = """\
Reply with only one JSON object inside a ```json code block, with nothing before or after it. Use exactly this shape:

{
  "questions": [
    {"type": "mc", "prompt": "...", "choices": ["...", "...", "...", "..."], "answer": "the exact text of the correct choice", "explanation": "...", "point_ids": [1]},
    {"type": "fill", "prompt": "... ____ ...", "answer": "...", "accepted": ["..."], "explanation": "...", "point_ids": [2]}
  ]
}

Use the study point numbers below in each question's "point_ids". \
The JSON must be valid: double quotes, no trailing commas, no comments."""

NO_QUESTIONS_YET = "(none yet)"


def point_lines(points: list[tuple[int, str, str]]) -> str:
    """points: (id, topic, text)."""
    return "\n".join(f"{pid}. [{topic or 'General'}] {text}" for pid, topic, text in points)


def existing_lines(existing: list[str]) -> str:
    return "\n".join(f"- {q}" for q in existing) or NO_QUESTIONS_YET


def more_rules(count: int, kinds: list[str]) -> str:
    return (
        f"{type_instructions(count, kinds)} Write new questions only: don't repeat or reword any question the "
        "student already has (listed below). Favour the study points those questions cover least. "
        "If there are fewer good new questions than that, write fewer rather than padding."
    )


def more_questions_user(points: list[tuple[int, str, str]], existing: list[str], count: int, kinds: list[str]) -> str:
    """For the app's own model: QUESTION_SYSTEM plus this."""
    return (
        f"{more_rules(count, kinds)}\n\n"
        f"Study points:\n{point_lines(points)}\n\n"
        f"Questions the student already has:\n{existing_lines(existing)}"
    )


def chatgpt_more_prompt(points: list[tuple[int, str, str]], existing: list[str], count: int, kinds: list[str]) -> str:
    """A prompt for pasting into ChatGPT that adds questions to a study set."""
    return (
        "You are helping a student prepare for an exam. They already have some practice questions "
        "and want more, written from the same study points.\n\n"
        f"{QUESTION_RULES}\n\n"
        f"{more_rules(count, kinds)}\n\n"
        "YOUR REPLY\n\n"
        f"{MORE_FORMAT}\n\n"
        "STUDY POINTS\n\n"
        f"{point_lines(points)}\n\n"
        "QUESTIONS THE STUDENT ALREADY HAS\n\n"
        f"{existing_lines(existing)}\n"
    )


GUIDE_RULES = """\
You write study guides. A student has uploaded course material: lecture slides, notes, \
readings and transcripts of recorded lectures. Turn it into a study guide that has \
everything they need to learn it for the exam, and nothing else.

Deciding what goes in
Use these rules for what is examinable and what to cut.

{decide}

Writing it
- Organise by topic, not by the order things were said. Merge repeats into one clear \
statement, keeping any emphasis ("the professor said this will be on the exam").
- Keep definitions, named concepts, formulas with what each symbol means, processes \
and their steps in order, cause and effect, comparisons, key numbers, dates and names, \
and the method behind worked examples.
- Cut everything else: stories, jokes, tangents, logistics, filler, throat-clearing, \
"as I said", and anything the instructor excluded.
- Short bullet points in plain language. Bold each key term the first time it appears.
- Keep numbers, names and terms exactly as given. Don't add facts that aren't in the \
material. Fix obvious transcription errors.
- No introduction, summary of what you did, or closing remarks.

Format (Markdown)
# Title of the topic
## One section per topic
- Bullet points, with **key terms** in bold
1. Numbered lists only for steps or sequences
Don't use tables, images or links.
End with a section called "## Quick review" of 5 to 10 one-line facts most worth memorising."""

GUIDE_SYSTEM = GUIDE_RULES.format(decide=DECIDE_RULES) + "\n\nReply with only the study guide in Markdown."


def guide_user(sources: list[tuple[str, str, str]]) -> str:
    return "Write the study guide for this material.\n\n" + "\n\n".join(
        f'=== SOURCE: "{name}" (type: {kind}) ===\n{text.strip()}\n=== END SOURCE ==='
        for name, kind, text in sources
    )


def chatgpt_guide_prompt(sources: list[tuple[str, str, str]]) -> str:
    """One self-contained prompt that writes a study guide, for pasting into ChatGPT."""
    blocks = "\n\n".join(
        f'=== SOURCE: "{name}" (type: {kind}) ===\n{text.strip()}\n=== END SOURCE ==='
        for name, kind, text in sources
    )
    return (
        GUIDE_RULES.format(decide=DECIDE_RULES)
        + "\n\nYOUR REPLY\n\nReply with only the study guide, in Markdown, inside one ```markdown code block. "
        "If it's long, keep going until it's complete; don't stop early or summarise.\n\n"
        "THE MATERIAL\n\n"
        f"{blocks}\n"
    )
