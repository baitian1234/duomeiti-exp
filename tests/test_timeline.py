import pytest

from videoremake.models import SelectionItem, Sentence, Transcript
from videoremake.timeline import allocate_frames, select_clips, validate_speech_budget


def transcript():
    return Transcript(
        source_id="v1",
        duration_s=30,
        backend="test",
        sentences=[
            Sentence(id="s1", start_s=1, end_s=3, text="背景介绍。"),
            Sentence(id="s2", start_s=3.1, end_s=5, text="关键方法。"),
            Sentence(id="s3", start_s=10, end_s=12, text="重要结论。"),
        ],
    )


def test_selection_uses_source_boundaries_merges_neighbors_and_keeps_order():
    choices = [
        SelectionItem(sentence_ids=["s3"], importance=0.9, reason="结论"),
        SelectionItem(sentence_ids=["s2", "s1"], importance=0.8, reason="方法"),
    ]
    clips = select_clips(transcript(), choices, budget_s=15, max_clip_s=20, padding_s=0)
    assert [(c.start_s, c.end_s) for c in clips] == [(1, 5), (10, 12)]
    assert clips[0].sentence_ids == ["s1", "s2"]
    assert clips[0].transcript == "背景介绍。关键方法。"


def test_unknown_sentence_ids_are_rejected():
    with pytest.raises(ValueError, match="unknown|未知"):
        select_clips(
            transcript(),
            [SelectionItem(sentence_ids=["made-up"], importance=1, reason="x")],
            budget_s=5,
        )


def test_unaligned_long_sentence_cannot_be_cropped_with_full_transcript():
    t = Transcript(
        source_id="v",
        duration_s=80,
        backend="test",
        sentences=[Sentence(id="s1", start_s=0, end_s=80, text="长内容")],
    )
    with pytest.raises(ValueError, match="分句|完整"):
        select_clips(
            t,
            [SelectionItem(sentence_ids=["s1"], importance=1, reason="关键")],
            budget_s=30,
            max_clip_s=15,
            padding_s=0,
        )


def test_budget_never_crops_a_spoken_sentence():
    t = Transcript(
        source_id="v",
        duration_s=10,
        backend="test",
        sentences=[Sentence(id="s1", start_s=0, end_s=10, text="末尾的结论必须完整保留")],
    )
    with pytest.raises(ValueError, match="预算|完整"):
        select_clips(
            t,
            [SelectionItem(sentence_ids=["s1"], importance=1, reason="关键")],
            budget_s=2,
            padding_s=0,
        )


def test_frame_allocation_is_positive_contiguous_and_matches_rounded_target():
    frames = allocate_frames([1, 1, 1], target_duration_s=1.01, fps=30)
    assert frames == [10, 10, 10]
    assert sum(allocate_frames([1, 2, 3], 7.13, 30)) == 214
    with pytest.raises(ValueError):
        allocate_frames([1, 1, 1], 0.03, 30)


def test_narration_cannot_be_hidden_by_assigning_too_little_time():
    validate_speech_budget("你好世界。", 2)
    with pytest.raises(ValueError, match="旁白|narration"):
        validate_speech_budget("这是一段不可能在一秒内清楚讲完的长篇旁白。", 1)


def test_merging_a_gap_does_not_exceed_the_total_clip_budget():
    t = Transcript(
        source_id="v",
        duration_s=20,
        backend="test",
        sentences=[
            Sentence(id="a", start_s=0, end_s=1, text="一"),
            Sentence(id="b", start_s=1.2, end_s=2, text="二"),
            Sentence(id="c", start_s=10, end_s=11, text="三"),
        ],
    )
    choices = [SelectionItem(sentence_ids=["a", "b", "c"], importance=1, reason="关键")]
    clips = select_clips(t, choices, budget_s=2.8, padding_s=0)
    assert sum(c.end_s - c.start_s for c in clips) <= 2.801
