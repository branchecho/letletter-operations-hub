"""Offline fixture only. Replace fetch with server-side adapters in V2."""
import json
from datetime import datetime, timezone


def fetch():
    yield [True, False, False, True, True, True, True, True]


def analyze(checks, weights):
    if sum(weights) != 100 or min(weights) < 0:
        raise ValueError("Invalid weights")
    return sum(w for passed, w in zip(checks, weights, strict=True) if passed)


if __name__ == "__main__":
    scores = [analyze(row, [15, 15, 20, 15, 10, 10, 5, 10]) for row in fetch()]
    print(json.dumps(dict(demo=True, timestamp=datetime.now(timezone.utc).isoformat(),
                          scores=scores, writes=0)))
