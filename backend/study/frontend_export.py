"""Data shared with the browser-only build (frontend/src/local/).

The browser version has no server, so it needs the cat roster and the exact
ChatGPT prompt text. They're exported here rather than copied by hand, and a
test checks the exported file is current.
"""

import json
from pathlib import Path

from . import cat, generation, prompts

FRONTEND_LOCAL = Path(__file__).resolve().parents[2] / "frontend" / "src" / "local"
SHARED_PATH = FRONTEND_LOCAL / "shared.json"

COUNT = 987654
MATERIAL = "<<<MATERIAL>>>"
NAME, KIND, TEXT = "<<<NAME>>>", "<<<KIND>>>", "<<<TEXT>>>"
POINTS, EXISTING = "<<<POINTS>>>", "<<<EXISTING>>>"
POINT_ID, TOPIC = 987653, "<<<TOPIC>>>"
QUESTION = "<<<QUESTION>>>"


def shared_data() -> dict:
    block = prompts.chatgpt_prompt([(NAME, KIND, TEXT)], COUNT, ["mc"])
    start = block.index(f'=== SOURCE: "{NAME}"')
    end = block.index("=== END SOURCE ===") + len("=== END SOURCE ===")
    source_block = block[start:end]

    templates = {}
    for kinds in (["mc", "fill"], ["mc"], ["fill"]):
        text = prompts.chatgpt_prompt([(NAME, KIND, TEXT)], COUNT, kinds)
        templates[",".join(kinds)] = text.replace(source_block, MATERIAL)

    guide = prompts.chatgpt_guide_prompt([(NAME, KIND, TEXT)]).replace(source_block, MATERIAL)

    # The more-questions prompt, with the point list and the existing questions as tokens.
    point_line = prompts.point_lines([(POINT_ID, TOPIC, TEXT)])
    existing_line = prompts.existing_lines([QUESTION])
    more = {}
    for kinds in (["mc", "fill"], ["mc"], ["fill"]):
        text = prompts.chatgpt_more_prompt([(POINT_ID, TOPIC, TEXT)], [QUESTION], COUNT, kinds)
        more[",".join(kinds)] = text.replace(point_line, POINTS).replace(existing_line, EXISTING)

    return {
        "guide_prompt": {"template": guide, "material_token": MATERIAL},
        "more_prompt": {
            "templates": more,
            "count_token": str(COUNT),
            "points_token": POINTS,
            "existing_token": EXISTING,
            "point_line": point_line,
            "id_token": str(POINT_ID),
            "topic_token": TOPIC,
            "text_token": TEXT,
            "existing_line": existing_line,
            "question_token": QUESTION,
            "no_questions": prompts.NO_QUESTIONS_YET,
            "max_count": generation.MAX_MORE,
        },
        "prompt": {
            "templates": templates,
            "count_token": str(COUNT),
            "material_token": MATERIAL,
            "source_block": source_block,
            "name_token": NAME,
            "kind_token": KIND,
            "text_token": TEXT,
        },
        "cat_rules": {
            "max_fullness": cat.MAX_FULLNESS,
            "fullness_per_kibble": cat.FULLNESS_PER_KIBBLE,
            "streak_bonus_every": cat.STREAK_BONUS_EVERY,
            "starting_fullness": cat.STARTING_FULLNESS,
            "full_at": cat.FULL_AT,
            "max_happiness": cat.MAX_HAPPINESS,
            "starting_happiness": cat.STARTING_HAPPINESS,
            "happiness_per_pet": cat.HAPPINESS_PER_PET,
            "happiness_lost_per_hour": cat.HAPPINESS_LOST_PER_HOUR,
            "interactions": list(cat.INTERACTIONS),
        },
        "breeds": [
            {
                "key": b.key,
                "name": b.name,
                "description": b.description,
                "unlock_at": b.unlock_at,
                "hunger_per_hour": b.hunger_per_hour,
                "fancy": b.fancy,
            }
            for b in cat.BREEDS
        ],
    }


def shared_json() -> str:
    return json.dumps(shared_data(), indent=2, ensure_ascii=False) + "\n"
