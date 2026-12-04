import json
import unittest
from unittest.mock import patch

import httpx
from fastapi import HTTPException

from backend import written_summary as summary


class WrittenSummaryTests(unittest.TestCase):
    def test_payload_contains_clip_facts_only(self):
        match = {
            "teams": [{"teamName": "Blue"}, {"teamName": "Red"}],
            "play": [{"teamId": 1, "score": 5}],
            "events": [
                {"eventType": "goal", "timeSec": 20, "teamName": "Blue", "playerName": "Lee"},
                {"eventType": "foul", "timeSec": 10, "identityUnconfirmed": True,
                 "playerName": "Speculative name", "description": "unverified full-match result",
                 "clipFileLocation": "private/path.mp4"},
            ],
        }
        with patch("httpx.Client.post", return_value=httpx.Response(
                200, json={"message": {"content": " A foul was detected before Lee scored. "}})) as post:
            self.assertEqual(summary.generate_summary(match), "A foul was detected before Lee scored.")
        payload = post.call_args.kwargs["json"]
        self.assertEqual(post.call_args.args[0], "http://127.0.0.1:11434/api/chat")
        self.assertEqual(payload["model"], "gemma3:4b")
        facts = json.loads(payload["messages"][1]["content"])
        self.assertEqual(facts, {
            "teams": ["Blue", "Red"], "event_counts": {"goal": 1, "foul": 1},
            "incidents": [
                {"type": "foul", "clip_seconds": 10, "team": None, "player": None},
                {"type": "goal", "clip_seconds": 20, "team": "Blue", "player": "Lee"},
            ],
        })

    def test_large_lists_keep_totals_and_key_events(self):
        events = [{"eventType": "pass", "timeSec": i} for i in range(300)]
        events.append({"eventType": "goal", "timeSec": 400})
        facts = summary.clip_facts({"events": events})
        self.assertEqual(facts["event_counts"], {"pass": 300, "goal": 1})
        self.assertEqual(len(facts["incidents"]), 20)
        self.assertEqual(facts["incidents"][-1]["type"], "goal")

    def test_empty_match_does_not_invent_events(self):
        with patch("httpx.Client.post") as post:
            self.assertEqual(summary.generate_summary({"events": []}), "No events were recorded for this footage.")
            post.assert_not_called()

    def test_service_errors_allow_retry(self):
        match = {"events": [{"eventType": "goal"}]}
        for result, expected in [
            (httpx.Response(404), 503),
            (httpx.Response(500), 502),
            (httpx.Response(200, json={"message": {"content": " "}}), 502),
            (httpx.ConnectError("offline"), 503),
            (httpx.ReadTimeout("timed out"), 504),
        ]:
            with self.subTest(result=result), patch("httpx.Client.post", side_effect=[result]):
                with self.assertRaises(HTTPException) as caught:
                    summary.generate_summary(match)
                self.assertEqual(caught.exception.status_code, expected)
