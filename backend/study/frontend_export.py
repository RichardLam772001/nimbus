"""Data shared with the browser-only build (frontend/src/local/).

The browser version has no server, so it needs the cat roster and the exact
ChatGPT prompt text. They're exported here rather than copied by hand, and a
test checks the exported file is current.
"""

import json
from pathlib import Path

from . import cat, prompts

FRONTEND_LOCAL = Path(__file__).resolve().parents[2] / "frontend" / "src" / "local"
SHARED_PATH = FRONTEND_LOCAL / "shared.json"

COUNT = 987654
MATERIAL = "<<<MATERIAL>>>"
NAME, KIND, TEXT = "<<<NAME>>>", "<<<KIND>>>", "<<<TEXT>>>"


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

    return {
        "guide_prompt": {"template": guide, "material_token": MATERIAL},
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
