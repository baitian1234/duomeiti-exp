from pathlib import Path

import pytest

from tests.helpers import Answers
from videoremake.io import read_json
from videoremake.pipeline import run_pipeline
from videoremake.render_package import prepare_render, validate_storyboard_assets


def test_render_package_copies_assets_with_portable_paths(inputs, tmp_path):
    video, transcript, config = inputs
    run = tmp_path / "原始 运行"
    run_pipeline(
        video,
        run,
        2,
        config,
        transcript_path=transcript,
        client_factory=Answers,
        provenance="fixture",
    )
    remotion = tmp_path / "remotion"
    props_path = prepare_render(run / "storyboard.json", remotion)
    packaged = read_json(props_path)
    for asset in packaged["storyboard"]["assets"]:
        assert (remotion / "public" / asset["path"]).is_file()
        assert not Path(asset["path"]).is_absolute()
    assert packaged["storyboard"]["scenes"][0]["duration_frames"] == 60


def test_missing_asset_fails_before_renderer_starts(inputs, tmp_path):
    video, transcript, config = inputs
    run = tmp_path / "run"
    board = run_pipeline(
        video,
        run,
        2,
        config,
        transcript_path=transcript,
        client_factory=Answers,
        provenance="fixture",
    )
    (run / board.assets[-1].path).unlink()
    with pytest.raises(ValueError, match="素材不存在"):
        validate_storyboard_assets(board, run)
