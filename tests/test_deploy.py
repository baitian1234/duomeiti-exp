import pytest

from scripts.deploy_remote import build_commands, parse_args


def test_deployment_requires_an_explicit_destination_and_never_deletes_remote_files(tmp_path):
    with pytest.raises(SystemExit):
        parse_args([])
    commands = build_commands(tmp_path, "gpu-server", "/srv/video project")
    assert len(commands) == 2
    assert commands[0][-1] == "mkdir -p -- '/srv/video project'"
    sync = commands[1]
    assert "--delete" not in sync
    assert "--exclude=/.local/" in sync
    assert "--exclude=/models/" in sync
    assert sync[-1] == "gpu-server:'/srv/video project'/"


@pytest.mark.parametrize(
    "host,remote", [("host;id", "/srv/app"), ("host", "/srv/../app"), ("host", "relative")]
)
def test_invalid_ssh_destinations_are_rejected_before_any_process_starts(tmp_path, host, remote):
    with pytest.raises(ValueError):
        build_commands(tmp_path, host, remote)
