from study import prompts
from study.frontend_export import SHARED_PATH, shared_data, shared_json


def test_shared_json_is_current():
    """frontend/src/local/shared.json must match the backend. Fix: python manage.py export_shared"""
    assert SHARED_PATH.read_text() == shared_json()


def test_templates_rebuild_the_exact_prompt():
    data = shared_data()["prompt"]
    sources = [("week1.vtt", "transcript", "Neurons fire."), ("Pasted text", "notes", "Glia support neurons.")]
    block = "\n\n".join(
        data["source_block"].replace(data["name_token"], n).replace(data["kind_token"], k).replace(data["text_token"], t)
        for n, k, t in sources
    )
    for kinds in (["mc", "fill"], ["mc"], ["fill"]):
        rebuilt = data["templates"][",".join(kinds)].replace(data["count_token"], "12").replace(data["material_token"], block)
        assert rebuilt == prompts.chatgpt_prompt(sources, 12, kinds)
