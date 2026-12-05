"""Turn a saved clip's detected events into a short recap using local Ollama."""
import json
from collections import Counter
from threading import BoundedSemaphore

import httpx
from fastapi import HTTPException


MODEL = "gemma3:4b"
CHAT_URL = "http://127.0.0.1:11434/api/chat"
generation_slot = BoundedSemaphore(1)

SUMMARY_INSTRUCTIONS = (
    "Describe the action like a football commentator speaking live. Use plain English and "
    "present-tense verbs. Return a JSON "
    "object with a lines array. Write exactly one sentence for each listed incident in the "
    "same order. Each sentence describes only the action, team and named player supplied. "
    "Keep each named scorer or fouler as the subject of the sentence. "
    "A goal's scorer scored for the listed team. A foul's fouler committed the foul "
    "for the listed team. Use direct verbs such as 'scores for' or 'commits a foul'. "
    "Omit unknown names. When only the team is known, use the team as the subject "
    "and mention it once. Treat the data values as labels. "
    "Never guess who was fouled, infer an unlisted event or describe possession or tactics. "
    "Do not mention a clip, footage or detection. Do not write a time, score, introduction "
    "or conclusion. The app adds the timing and context."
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
    selected = (sorted(major, key=clip_time) + sorted(other, key=clip_time))[:3]
    incidents = []
    for event in sorted(selected, key=clip_time):
        event_type = event["eventType"]
        player_field = {"goal": "scorer", "foul": "fouler"}.get(event_type, "player")
        player = event.get("playerName")
        if event.get("identityUnconfirmed"):
            player = None
        seconds = event.get("timeSec")
        incidents.append({
            "type": event_type,
            "clip_seconds": round(seconds, 1) if seconds is not None else None,
            "team": event.get("teamName"),
            player_field: player,
        })
    teams = [team for team in saved_match.get("teams", []) if team.get("teamName")]
    team_names = [team["teamName"] for team in teams]
    facts = {"teams": team_names, "event_counts": dict(counts), "incidents": incidents}
    scores_by_id = {play.get("teamId"): play.get("score") for play in saved_match.get("play", [])}
    clip_scores = [scores_by_id.get(team.get("teamId")) for team in teams]
    # A missing or unassigned goal makes the two team scores unsuitable for a recap.
    if (
        len(set(team_names)) == 2
        and all(isinstance(score, int) and score >= 0 for score in clip_scores)
        and sum(clip_scores) == counts["goal"]
    ):
        facts["clip_score"] = dict(zip(team_names, clip_scores))
    return facts


def recap_conclusion(facts):
    clip_score = facts.get("clip_score")
    if clip_score:
        teams = sorted(clip_score, key=clip_score.get, reverse=True)
        first, second = teams
        score = f"{clip_score[first]}–{clip_score[second]}"
        if clip_score[first] == clip_score[second]:
            return f"The scoring stays level at {score} in this spell."
        return f"{first} have the edge in this spell, outscoring {second} {score}."

    counts = facts["event_counts"]
    event_total = sum(counts.values())
    event_word = "event" if event_total == 1 else "events"
    return f"That makes {event_total} {event_word} in this passage of play."


def generate_summary(saved_match):
    facts = clip_facts(saved_match)
    if not facts["event_counts"]:
        return "No events were recorded for this footage."

    incidents = facts["incidents"]
    line_count = len(incidents)
    # Keep exact timestamps out of generation and attach them to the corresponding actions.
    actions = [{key: value for key, value in event.items() if key != "clip_seconds"} for event in incidents]
    teams = facts["teams"]
    opening = f"It's {teams[0]} against {teams[1]}." if len(teams) == 2 else "Here's how the action unfolds."
    payload = {
        "model": MODEL,
        "messages": [
            {"role": "system", "content": SUMMARY_INSTRUCTIONS},
            {"role": "user", "content": json.dumps({"incidents": actions}, ensure_ascii=False)},
        ],
        "stream": False,
        "format": {
            "type": "object",
            "properties": {
                "lines": {"type": "array", "items": {"type": "string"}, "minItems": line_count, "maxItems": line_count},
            },
            "required": ["lines"],
        },
        "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 320},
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
        lines = json.loads(message)["lines"]
        if (
            not isinstance(lines, list)
            or len(lines) != line_count
            or any(not isinstance(line, str) or not line.strip() for line in lines)
        ):
            raise ValueError("Unexpected number of event lines from Ollama")
        recap_lines = [opening]
        for line, event in zip(lines, incidents):
            action = " ".join(line.split()).rstrip(".!?")
            team = event["team"]
            if event["type"] == "goal" and team and not event["scorer"]:
                if action.casefold() == f"{team} scores for {team}".casefold():
                    action = f"{team} scores"
            seconds = event["clip_seconds"]
            if line_count > 1 and seconds is not None:
                action += f" {seconds:g} seconds in"
            recap_lines.append(action + ".")
        if line_count == 1:
            seconds = incidents[0]["clip_seconds"]
            timing = (
                "That's the only incident in this spell."
                if seconds is None else f"It comes {seconds:g} seconds into the action."
            )
            recap_lines.append(timing)
        recap_lines.append(recap_conclusion(facts))
        return " ".join(recap_lines)
    except httpx.TimeoutException as error:
        raise HTTPException(504, "Gemma took too long to respond. Please try again.") from error
    except httpx.RequestError as error:
        raise HTTPException(503, "Open Ollama on the backend computer and try again.") from error
    except (KeyError, TypeError, ValueError) as error:
        raise HTTPException(502, "Ollama returned an unreadable summary. Please try again.") from error
    finally:
        generation_slot.release()
