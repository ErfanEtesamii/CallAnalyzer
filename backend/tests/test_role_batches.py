import asyncio

from app.live import assign_roles
from app.stt.base import Segment


class FakeLLM:
    """Returns turns for the requested range; optionally garbage on first try of one batch."""
    def __init__(self, bad_first=False, positional=False):
        self.calls, self.bad_first, self.positional, self.failed = [], bad_first, positional, False

    async def call_tool(self, *, system, user, tool, model, temperature):
        import re
        m = re.search(r"قطعه‌های (\d+) تا (\d+)", user)
        lo, hi = (int(m.group(1)), int(m.group(2))) if m else (1, user.count("\n") )
        self.calls.append((lo, hi))
        if self.bad_first and lo == 13 and not self.failed:
            self.failed = True
            return {"turns": [{"i": lo, "speaker": "seller", "text": "x"}]}, {}  # missing indexes
        turns = []
        for i in range(lo, hi + 1):
            t = {"speaker": "customer" if i % 2 else "seller", "text": f"متن {i}"}
            if not self.positional:
                t["i"] = i
            turns.append(t)
        return {"turns": turns}, {}


def segs(n):
    return [Segment(float(i), float(i + 1), f"متن {i + 1}") for i in range(n)]


def test_batches_run_in_parallel_ranges_and_map_by_index():
    llm = FakeLLM()
    res = asyncio.run(assign_roles(llm, "m", segs(30), "out", refine=True, batch=12))
    assert res is not None and len(res) == 30
    assert sorted(llm.calls) == [(1, 12), (13, 24), (25, 30)]
    assert res[0][0] == "customer" and res[1][0] == "seller"


def test_failed_batch_is_retried_once():
    llm = FakeLLM(bad_first=True)
    res = asyncio.run(assign_roles(llm, "m", segs(30), "out", refine=True, batch=12))
    assert res is not None and len(res) == 30
    assert llm.calls.count((13, 24)) == 2


def test_persistent_failure_returns_none():
    class Bad(FakeLLM):
        async def call_tool(self, **kw):
            return {"turns": []}, {}
    assert asyncio.run(assign_roles(Bad(), "m", segs(5), "out", refine=True, batch=12)) is None
