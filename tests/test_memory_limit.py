import pytest

from videoremake.providers import memory_limit_fraction, parse_max_memory


def test_memory_cap_is_28_gib_on_an_80_gib_card():
    # Reserve 2 GiB for CUDA allocations outside PyTorch's allocator.
    assert memory_limit_fraction(28, 80 * 1024**3) == pytest.approx(0.325)
    with pytest.raises(ValueError):
        memory_limit_fraction(28, 24 * 1024**3)


def test_parse_max_memory_supports_multi_gpu_and_cpu():
    assert parse_max_memory("0:10.5GiB,1:9.5GiB,cpu:24GiB") == {
        0: "10.5GiB",
        1: "9.5GiB",
        "cpu": "24GiB",
    }
    with pytest.raises(ValueError):
        parse_max_memory("invalid")
    with pytest.raises(ValueError):
        parse_max_memory("   ")
