import pytest
from pydantic import ValidationError

from videoremake.io import contained_path
from videoremake.models import Asset, Sentence, Transcript
from videoremake.timeline import normalize_asr_result


def test_asr_milliseconds_are_offset_to_original_seconds():
    raw = {"sentences": [{"text": "这是测试。", "timestamp": [[100, 280], [300, 900]]}]}
    sentences = normalize_asr_result(raw, offset_s=60, id_offset=4)
    assert sentences[0].id == "s000005"
    assert sentences[0].start_s == 60.1
    assert sentences[0].end_s == 60.9
    assert sentences[0].text == "这是测试。"


def test_asr_without_timestamps_fails_instead_of_inventing_them():
    with pytest.raises(ValueError, match="timestamp|时间戳"):
        normalize_asr_result({"sentences": [{"text": "hello"}]}, offset_s=0)


def test_funclip_token_lists_preserve_english_word_boundaries():
    raw = {
        "sentences": [
            {
                "text": ["These", "are", "English", "words"],
                "timestamp": [[0, 200], [200, 400], [400, 600], [600, 900]],
            }
        ]
    }
    assert normalize_asr_result(raw)[0].text == "These are English words"


@pytest.mark.parametrize(
    "sentences",
    [
        [
            Sentence(id="s1", start_s=1, end_s=2, text="a"),
            Sentence(id="s1", start_s=2, end_s=3, text="b"),
        ],
        [Sentence(id="s1", start_s=1, end_s=5, text="a")],
        [
            Sentence(id="s1", start_s=2, end_s=3, text="a"),
            Sentence(id="s2", start_s=0, end_s=1, text="b"),
        ],
    ],
)
def test_transcript_rejects_duplicate_out_of_bounds_and_unsorted_sentences(sentences):
    with pytest.raises(ValidationError):
        Transcript(source_id="source", duration_s=4, backend="test", sentences=sentences)


@pytest.mark.parametrize(
    "path",
    [
        "../secret.jpg",
        "/tmp/secret.jpg",
        "a/../../secret.jpg",
        "https://example.com/x.jpg",
        "a\\..\\secret",
    ],
)
def test_asset_rejects_nonportable_or_escaping_paths(path):
    with pytest.raises(ValidationError):
        Asset(
            id="a1", type="image", path=path, source_id="v1", source_clip_id="c1", source_start_s=0
        )


def test_containment_rejects_symlink_escape(tmp_path):
    inside = tmp_path / "run"
    inside.mkdir()
    outside = tmp_path / "private.jpg"
    outside.write_text("outside")
    (inside / "linked.jpg").symlink_to(outside)
    with pytest.raises(ValueError):
        contained_path(inside, "linked.jpg")
