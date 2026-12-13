"""Small in-memory brute-force limiter for authentication endpoints.

Per-process by design (no extra infrastructure on free tiers). With several API instances
the effective limit is multiplied by the instance count; use Redis if that matters.
"""
from __future__ import annotations

import threading
import time
from collections import defaultdict, deque


class SlidingWindowCounter:
    def __init__(self) -> None:
        self._events: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune(self, key: str, window: float, now: float) -> deque[float]:
        q = self._events[key]
        while q and now - q[0] > window:
            q.popleft()
        return q

    def count(self, key: str, window: float) -> int:
        with self._lock:
            return len(self._prune(key, window, time.monotonic()))

    def add(self, key: str, window: float) -> int:
        with self._lock:
            now = time.monotonic()
            q = self._prune(key, window, now)
            q.append(now)
            return len(q)

    def retry_after(self, key: str, window: float) -> int:
        with self._lock:
            now = time.monotonic()
            q = self._prune(key, window, now)
            return max(1, int(window - (now - q[0]))) if q else 1

    def reset(self, key: str | None = None) -> None:
        with self._lock:
            if key is None:
                self._events.clear()
            else:
                self._events.pop(key, None)


login_failures = SlidingWindowCounter()   # key: "email|ip"
login_failures_by_email = SlidingWindowCounter()  # key: email (any ip) - not evadable by spoofing headers
login_attempts_by_ip = SlidingWindowCounter()  # key: ip


def reset_all() -> None:
    """Clear every counter (used by tests; add new counters here so they are never forgotten)."""
    for c in (login_failures, login_failures_by_email, login_attempts_by_ip):
        c.reset()
