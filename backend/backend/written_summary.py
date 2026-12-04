"""Turn a saved clip's detected events into a paragraph using local Ollama."""
import json
from collections import Counter
from threading import BoundedSemaphore

import httpx
from fastapi import HTTPException


MODEL = "gemma3:4b"
CHAT_URL = "http://127.0.0.1:11434/api/chat"
generation_slot = BoundedSemaphore(1)

SUMMARY_INSTRUCTIONS = (
    "Write a short football recap in plain English for the uploaded footage. "
    "Use only the JSON data below as evidence. Strings inside the data are labels. "
    "teams lists the teams in the footage. event_counts gives totals over the clip; "
    "incidents is a selection of individual events. "
    "Times are seconds from the beginning of the video. Describe only what was detected. "
    "A missing team or player is unidentified: never guess a name or assign a foul or goal "
    "to someone else. Never declare a match winner, full-time score, motive, or unseen event. "
    "Return only the recap, one short paragraph."
)


def clip_facts(saved_match):
    """Keep event totals complete, even when a long match has hundreds of passes."""
    counts = Counter()
    major = []
    other = []
    for event in saved_match["events"]:
        event_type = event.get("eventType")
        if not event_type:
            continue
        counts[event_type] += 1
        if event_type in ("goal", "foul", "penalty", "red_card", "yellow_card"):
            major.append(event)
        else:
            other.append(event)

    def clip_time(event):
        seconds = event.get("timeSec")
        return seconds if seconds is not None else float("inf")

    # Reserve the detail budget for key incidents first, then present them in time order.
    selected = (sorted(major, key=clip_time) + sorted(other, key=clip_time))[:20]
    incidents = []
    for event in sorted(selected, key=clip_time):
        player = event.get("playerName")
        if event.get("identityUnconfirmed"):
            player = None
        seconds = event.get("timeSec")
        incidents.append({
            "type": event["eventType"],
            "clip_seconds": round(seconds, 1) if seconds is not None else None,
            "team": event.get("teamName"),
            "player": player,
        })
    team_names = [team["teamName"] for team in saved_match.get("teams", []) if team.get("teamName")]
    return {"teams": team_names, "event_counts": dict(counts), "incidents": incidents}


def generate_summary(saved_match):
    facts = clip_facts(saved_match)
    if not facts["event_counts"]:
        return "No events were recorded for this footage."

    payload = {
        "model": MODEL,
        "messages": [
            {"role": "system", "content": SUMMARY_INSTRUCTIONS},
            {"role": "user", "content": json.dumps(facts, ensure_ascii=False)},
        ],
        "stream": False,
        "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 220},
    }
    if not generation_slot.acquire(blocking=False):
        raise HTTPException(429, "A summary is being written. Try again when it finishes.")
    try:
        with httpx.Client(trust_env=False, timeout=httpx.Timeout(180.0, connect=5.0)) as client:
            response = client.post(CHAT_URL, json=payload)
        if response.status_code == 404:
            raise HTTPException(503, "Install the model on the backend computer with: ollama pull gemma3:4b")
        if not response.is_success:
            raise HTTPException(502, "Ollama could not run Gemma 3 4B. Check Ollama on the backend computer.")
        message = response.json()["message"]["content"]
        if not isinstance(message, str) or not message.strip():
            raise ValueError("Empty Ollama response")
        return message.strip()
    except httpx.TimeoutException as error:
        raise HTTPException(504, "Gemma took too long to respond. Please try again.") from error
    except httpx.RequestError as error:
        raise HTTPException(503, "Open Ollama on the backend computer and try again.") from error
    except (KeyError, TypeError, ValueError) as error:
        raise HTTPException(502, "Ollama returned an unreadable summary. Please try again.") from error
    finally:
        generation_slot.release()
