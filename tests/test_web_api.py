from __future__ import annotations

import time
from pathlib import Path

import pytest

fastapi = pytest.importorskip("fastapi")
from fastapi.testclient import TestClient  # noqa: E402

from videoremake.web import WebContext, create_app  # noqa: E402


def make_client(tmp_path: Path) -> TestClient:
    repo_root = Path(__file__).resolve().parents[1]
    ctx = WebContext.from_defaults(repo_root=repo_root, runs_dir=tmp_path / "runs")
    return TestClient(create_app(ctx))


def test_health_and_runs_catalog(tmp_path: Path):
    client = make_client(tmp_path)
    health = client.get("/api/health")
    assert health.status_code == 200
    data = health.json()
    assert data["status"] == "ok"
    assert "tools" in data

    runs = client.get("/api/runs")
    assert runs.status_code == 200
    ids = [item["id"] for item in runs.json()["runs"]]
    assert "nycu-newton-v2" in ids

    detail = client.get("/api/runs/nycu-newton-v2")
    assert detail.status_code == 200
    body = detail.json()
    assert len(body["scenes"]) == 10
    assert len(body["clips"]) >= 23
    assert body["verification"]["chronology_guard"]["reordered_valid"] is True
    assert body["media"]["remade_video_url"] == "/api/runs/nycu-newton-v2/media/remade"


def test_media_range_streaming_and_asset_containment(tmp_path: Path):
    client = make_client(tmp_path)
    resp = client.get("/api/runs/nycu-newton-v2/media/remade", headers={"Range": "bytes=0-1023"})
    assert resp.status_code == 206
    assert len(resp.content) == 1024
    assert resp.headers["content-range"].startswith("bytes 0-1023/")

    escaped = client.get("/api/runs/nycu-newton-v2/asset/../../pyproject.toml")
    assert escaped.status_code == 404


def test_lab_chronology_and_spoken_and_silent_gaps(tmp_path: Path):
    client = make_client(tmp_path)
    detail = client.get("/api/runs/nycu-newton-v2").json()
    order = [s["id"] for s in detail["scenes"]]

    ok_resp = client.post(
        "/api/lab/chronology",
        json={"run_id": "nycu-newton-v2", "scene_order": order},
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["valid"] is True

    swapped = list(order)
    swapped[1], swapped[4] = swapped[4], swapped[1]
    bad_resp = client.post(
        "/api/lab/chronology",
        json={"run_id": "nycu-newton-v2", "scene_order": swapped, "auto_fix": False},
    )
    assert bad_resp.status_code == 200
    bad_body = bad_resp.json()
    assert bad_body["valid"] is False
    assert "倒置" in bad_body["message"]
    assert "scene_" not in bad_body["message"]
    assert [s["id"] for s in bad_body["reordered"]] == order

    fixed_resp = client.post(
        "/api/lab/chronology",
        json={"run_id": "nycu-newton-v2", "scene_order": swapped, "auto_fix": True},
    )
    assert fixed_resp.status_code == 200
    assert fixed_resp.json()["valid"] is True
    assert fixed_resp.json()["auto_fixed"] is True

    spoken = client.post("/api/lab/spoken", json={"text": "系统总质量 M = m1 + m2 + 4.5g"})
    assert spoken.status_code == 200
    assert "4.5克" in spoken.json()["spoken"]
    assert "等于" in spoken.json()["spoken"]

    gaps = client.post("/api/lab/silent-gaps", json={"run_id": "nycu-newton-v2"})
    assert gaps.status_code == 200
    assert len(gaps.json()["gaps"]) >= 1


def test_upload_lifecycle_and_demo_job(tmp_path: Path):
    client = make_client(tmp_path)
    rejected = client.post("/api/uploads", files={"file": ("note.txt", b"hello", "text/plain")})
    assert rejected.status_code == 400

    uploaded = client.post(
        "/api/uploads",
        files={"file": ("sample.mp4", b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 64, "video/mp4")},
    )
    assert uploaded.status_code == 200
    up_id = uploaded.json()["id"]
    listed = client.get("/api/uploads").json()["uploads"]
    assert any(item["id"] == up_id for item in listed)

    deleted = client.delete(f"/api/uploads/{up_id}")
    assert deleted.status_code == 200

    created = client.post("/api/jobs", json={"kind": "demo"})
    assert created.status_code == 200
    job_id = created.json()["id"]
    deadline = time.time() + 30
    status = None
    while time.time() < deadline:
        snap = client.get(f"/api/jobs/{job_id}").json()
        status = snap["status"]
        if status in {"completed", "failed", "cancelled"}:
            break
        time.sleep(0.2)
    assert status == "completed"
