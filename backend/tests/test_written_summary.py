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
        lines = [
            "There's a foul.",
            "Lee scores for Blue.",
        ]
        with patch("httpx.Client.post", return_value=httpx.Response(
                200, json={"message": {"content": json.dumps({"lines": lines})}})) as post:
            self.assertEqual(
                summary.generate_summary(match),
                "It's Blue against Red. There's a foul 10 seconds in. "
                "Lee scores for Blue 20 seconds in. That makes 2 events in this passage of play.",
            )
        payload = post.call_args.kwargs["json"]
        self.assertEqual(post.call_args.args[0], "http://127.0.0.1:11434/api/chat")
        self.assertEqual(payload["model"], "gemma3:4b")
        line_schema = payload["format"]["properties"]["lines"]
        self.assertEqual((line_schema["minItems"], line_schema["maxItems"]), (2, 2))
        facts = json.loads(payload["messages"][1]["content"])
        self.assertEqual(facts, {
            "incidents": [
                {"type": "foul", "team": None, "fouler": None},
                {"type": "goal", "team": "Blue", "scorer": "Lee"},
            ],
        })

    def test_one_event_gets_an_extra_timing_line_without_inventing_another_event(self):
        match = {"events": [{"eventType": "goal", "teamName": "Blue", "timeSec": 21.5}]}
        reply = {"message": {"content": json.dumps({"lines": ["Blue scores for Blue."]})}}
        with patch("httpx.Client.post", return_value=httpx.Response(200, json=reply)):
            result = summary.generate_summary(match)
        self.assertEqual(
            result,
            "Here's how the action unfolds. Blue scores. It comes 21.5 seconds into the action. "
            "That makes 1 event in this passage of play.",
        )

    def test_clip_score_uses_team_ids_and_excludes_unassigned_goals(self):
        match = {
            "teams": [{"teamId": 1, "teamName": "Blue"}, {"teamId": 2, "teamName": "Red"}],
            "play": [{"teamId": 2, "score": 1}, {"teamId": 1, "score": 0}],
            "events": [{"eventType": "goal", "teamName": "Red"}],
        }
        self.assertEqual(summary.clip_facts(match)["clip_score"], {"Blue": 0, "Red": 1})
        self.assertEqual(
            summary.recap_conclusion(summary.clip_facts(match)),
            "Red have the edge in this spell, outscoring Blue 1–0.",
        )
        match["events"].append({"eventType": "goal"})
        self.assertNotIn("clip_score", summary.clip_facts(match))

    def test_large_lists_keep_totals_and_key_events(self):
        events = [{"eventType": "pass", "timeSec": i} for i in range(300)]
        events.append({"eventType": "goal", "timeSec": 400})
        facts = summary.clip_facts({"events": events})
        self.assertEqual(facts["event_counts"], {"pass": 300, "goal": 1})
        self.assertEqual(len(facts["incidents"]), 3)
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
            (httpx.Response(200, json={"message": {"content": '{"lines":["One line.","Extra line."]}'}}), 502),
            (httpx.ConnectError("offline"), 503),
            (httpx.ReadTimeout("timed out"), 504),
        ]:
            with self.subTest(result=result), patch("httpx.Client.post", side_effect=[result]):
                with self.assertRaises(HTTPException) as caught:
                    summary.generate_summary(match)
                self.assertEqual(caught.exception.status_code, expected)
