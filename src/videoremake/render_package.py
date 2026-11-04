import shutil
from pathlib import Path

from .io import atomic_json, contained_path, fingerprint, read_json, sha256_file
from .models import Storyboard
from .timeline import validate_speech_budget


def validate_storyboard_assets(board: Storyboard, root: Path):
    for asset in board.assets:
        contained_path(root, asset.path)
    for scene in board.scenes:
        validate_speech_budget(scene.narration, scene.duration_s)


def prepare_render(storyboard_path: Path, remotion_dir: Path) -> Path:
    board = Storyboard.model_validate(read_json(storyboard_path))
    source_root = storyboard_path.resolve().parent
    validate_storyboard_assets(board, source_root)
    digests = {a.id: sha256_file(contained_path(source_root, a.path)) for a in board.assets}
    run_id = fingerprint({"storyboard": board.model_dump(), "assets": digests})[:16]
    public = remotion_dir.resolve() / "public"
    folder = public / "runs" / run_id
    folder.mkdir(parents=True, exist_ok=True)
    data = board.model_dump(mode="json")
    for asset in data["assets"]:
        source = contained_path(source_root, asset["path"])
        relative = f"runs/{run_id}/{asset['path']}"
        destination = contained_path(public, relative, must_exist=False)
        destination.parent.mkdir(parents=True, exist_ok=True)
        if not destination.is_file() or sha256_file(destination) != digests[asset["id"]]:
            shutil.copy2(source, destination)
        asset["path"] = relative
    # Retain original source paths as provenance; renderer uses only packaged assets.
    packaged = Storyboard.model_validate(data)
    props = remotion_dir.resolve() / "out" / f"props-{run_id}.json"
    atomic_json(props, {"storyboard": packaged.model_dump(mode="json")})
    return props
