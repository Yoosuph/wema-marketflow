from __future__ import annotations

import sys
import unittest
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from tests import test_domain
from tests.test_api import MarketFlowApiTests


def main() -> int:
    suite = unittest.TestSuite(
        [MarketFlowApiTests("test_api_journeys")]
    )
    suite.addTests(unittest.defaultTestLoader.loadTestsFromModule(test_domain))
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    raise SystemExit(main())
