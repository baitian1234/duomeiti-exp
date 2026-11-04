import pytest

from videoremake.providers import memory_limit_fraction


def test_memory_cap_is_28_gib_on_an_80_gib_card():
    # Reserve 2 GiB for CUDA allocations outside PyTorch's allocator.
    assert memory_limit_fraction(28, 80 * 1024**3) == pytest.approx(0.325)
    with pytest.raises(ValueError):
        memory_limit_fraction(28, 24 * 1024**3)
