import csv
import json
from pathlib import Path

import pytest

from videoremake.annotation import (
    ReviewRow,
    activity_ratio,
    annotate,
    frame_change,
    read_rows,
    write_rows,
)
from videoremake.media import run_media


def test_public_review_manifest_is_traceable_and_not_ground_truth():
    from scripts.review_segments import check

    manifest = Path(__file__).parents[1] / "datasets/manifest.json"
    report = check(manifest)
    assert [(r["id"], r["windows"], r["cuts"]) for r in report] == [
        ("newton", 56, 24),
        ("wave", 40, 31),
    ]
    assert all(r["reviewed"] == 0 for r in report)
    with pytest.raises(ValueError, match="待复核"):
        check(manifest, require_reviewed=True)


def test_editing_suggestions_cover_each_source_window_once():
    root = Path(__file__).parents[1] / "datasets"
    for record in json.loads((root / "manifest.json").read_text(encoding="utf-8")):
        original = root / record["annotations"]
        suggestions = root / "editing" / original.name
        with original.open(encoding="utf-8", newline="") as src:
            windows = list(csv.DictReader(src))
        with suggestions.open(encoding="utf-8", newline="") as edits:
            rows = csv.DictReader(edits)
            assert {"review_status", "decision", "reviewer", "note"}.isdisjoint(rows.fieldnames)
            for window, row in zip(windows, rows, strict=True):
                for key in ("source_id", "start_s", "end_s"):
                    assert row[key] == window[key]
                assert row["剪辑建议"] in {"保留", "压缩", "删除"}
                assert row["原片画面与声音"].strip() and row["理由与剪法"].strip()
                assert row["原片定位"] == f"{record['url']}&t={float(window['start_s']):g}s"


def test_short_time_energy_does_not_turn_a_click_into_continuous_activity():
    from struct import pack

    quiet = bytes(640)
    loud = pack("<h", -32768) * 320
    assert activity_ratio(quiet * 3 + loud) == 0.25
    assert activity_ratio(loud + quiet[:320]) == 0.6667
    assert activity_ratio(quiet) == 0
    assert activity_ratio(b"") is None


def test_two_visual_measures_separate_motion_from_colour_change():
    black, white = bytes(3), bytes([255] * 3)
    assert frame_change(black + white, white + black) == (255, 0)
    assert frame_change(white, white) == (0, 0)
    assert frame_change(black, white) == (255, 1)


def test_cut_at_window_boundary_and_missing_audio(tmp_path):
    source = tmp_path / "steps.mp4"
    run_media(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=black:s=96x54:r=4:d=5",
            "-f",
            "lavfi",
            "-i",
            "color=white:s=96x54:r=4:d=1",
            "-filter_complex",
            "[0:v][1:v]concat=n=2:v=1:a=0",
            "-c:v",
            "libx264",
            str(source),
        ]
    )
    rows = annotate(source)
    assert [(r.start_s, r.end_s) for r in rows] == [(0, 5), (5, 6)]
    assert rows[0].cuts_s == ""
    assert rows[1].cuts_s == "5.00"
    assert rows[1].active_ratio is None
    assert all(r.review_status == "pending" and not r.decision for r in rows)
    path = tmp_path / "labels.csv"
    write_rows(path, rows)
    assert read_rows(path, rows[0].source_id, 6) == rows
    with pytest.raises(FileExistsError):
        write_rows(path, rows)
    with pytest.raises(ValueError, match="来源"):
        read_rows(path, "wrong", 6)
    with pytest.raises(ValueError, match="时长"):
        read_rows(path, rows[0].source_id, 7)
    table = list(csv.reader(path.read_text().splitlines()))
    table[-1][table[0].index("start_s")] = "4"
    with path.open("w", newline="") as stream:
        csv.writer(stream).writerows(table)
    with pytest.raises(ValueError, match="连续"):
        read_rows(path, rows[0].source_id, 6)


def test_pending_rows_cannot_be_reported_as_human_labels():
    row = dict(
        source_id="demo", start_s=0, end_s=3, active_ratio=0.25, peak_mad=0, peak_hist=0, cuts_s=""
    )
    with pytest.raises(ValueError):
        ReviewRow(**row, decision="keep")
    with pytest.raises(ValueError):
        ReviewRow(**row, review_status="reviewed")
    with pytest.raises(ValueError):
        ReviewRow(**{**row, "cuts_s": "3.25"})
    assert (
        ReviewRow(
            **row, decision="keep", review_status="reviewed", reviewer="R1", note="讲解"
        ).decision
        == "keep"
    )


def test_video_with_audio_covers_the_final_fraction(tmp_path):
    source = tmp_path / "speaking.mp4"
    run_media(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=black:s=96x54:r=4:d=5.5",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=400:duration=5.5",
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
            str(source),
        ]
    )
    rows = annotate(source)
    assert len(rows) == 2 and rows[-1].end_s == pytest.approx(5.5, abs=0.1)
    assert all(r.active_ratio > 0.95 for r in rows)
    assert all(not r.cuts_s for r in rows)
