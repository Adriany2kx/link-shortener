import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from monitor import transition, probe
from unittest.mock import patch
from io import BytesIO


class MonitorTransitions(unittest.TestCase):
    def test_unavailable_and_malformed_health_are_failures(self):
        with patch("urllib.request.urlopen", side_effect=OSError("offline")):
            self.assertFalse(probe("http://127.0.0.1:18080")["healthy"])
        response = BytesIO(b"[]")
        response.status = 200
        with patch("urllib.request.urlopen", return_value=response):
            self.assertFalse(probe("http://127.0.0.1:18080")["healthy"])

    def test_alarm_requires_three_consecutive_failures(self):
        failures, alarming, event = 0, False, None
        for _ in range(2):
            failures, alarming, event = transition(failures, alarming, False)
            self.assertIsNone(event)
        failures, alarming, event = transition(failures, alarming, False)
        self.assertTrue(alarming)
        self.assertEqual(event, 'ALERT')
        self.assertEqual(transition(failures, alarming, False)[2], None)

    def test_healthy_probe_resets_failures_and_announces_recovery_once(self):
        self.assertEqual(transition(2, False, True), (0, False, None))
        self.assertEqual(transition(3, True, True), (0, False, 'RECOVERED'))
        self.assertEqual(transition(0, False, True), (0, False, None))


if __name__ == '__main__':
    unittest.main()
