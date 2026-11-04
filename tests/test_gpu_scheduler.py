from videoremake.gpu_scheduler import IdleTracker


def test_gpu_requires_two_minutes_idle_and_resets_on_activity():
    tracker = IdleTracker(grace_seconds=120)
    assert tracker.observe({0: True, 1: False}, 0) == []
    assert tracker.observe({0: True, 1: False}, 119) == []
    assert tracker.observe({0: False, 1: False}, 120) == []
    assert tracker.observe({0: True, 1: False}, 240) == []
    assert tracker.observe({0: True, 1: False}, 360) == [0]


def test_disappearing_card_cannot_keep_old_idle_grace():
    tracker = IdleTracker(grace_seconds=120)
    tracker.observe({0: True}, 0)
    assert tracker.observe({}, 120) == []
    assert tracker.observe({0: True}, 240) == []


def test_gpu_snapshot_preserves_physical_uuid_for_cuda_binding(monkeypatch):
    from videoremake.gpu_scheduler import snapshot

    def query(args, **kwargs):
        if "--query-compute-apps=gpu_uuid" in args:
            return "GPU-busy\n"
        return "0, GPU-free, 20, 0\n1, GPU-busy, 20000, 100\n"

    monkeypatch.setattr("videoremake.gpu_scheduler.subprocess.check_output", query)
    assert snapshot() == {"GPU-free": True, "GPU-busy": False}
