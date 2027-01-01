"""Estimate control only while a known team keeps the ball in view."""
from collections import Counter, defaultdict
from math import hypot

from analysis_control import check_stopped

SWITCHES = ("team_possession", "player_possession", "most_possession", "written_player_summary")


def enabled(flags):
    return any(flags.get(key) for key in SWITCHES)


def clear_holder(players, holder, ball):
    if holder is None or ball is None:
        return False
    player = players[holder]
    if (player.get("team_confidence") or 0) < 0.5:
        return False
    x, y = (ball[0] + ball[2]) / 2, (ball[1] + ball[3]) / 2

    def distance(box):
        # Distance to the player's feet, relative to the height in this shot.
        left, top, right, bottom = box
        return hypot(max(left - x, x - right, 0), bottom - y) / max(1, bottom - top)

    gap = distance(player["bbox"])
    if gap > 0.5:
        return False
    for other, rival in players.items():
        if other != holder and distance(rival["bbox"]) <= gap + 0.04:
            return False
    return True


class PossessionTracker:
    def __init__(self, teams, squads, flags):
        self.teams = teams
        self.squads = squads
        self.flags = flags
        self.previous = None
        self.failed = False
        self.frames = Counter()
        self.states = {}

    def observe(self, frame, fps, players, holder, ball, store):
        previous = self.previous
        self.previous = None
        if not clear_holder(players, holder, ball):
            return
        team = int(players[holder].get("team") or 0)
        if team not in self.teams:
            return
        key = (team, int(holder))
        self.previous = (key, frame)
        # Never credit the time across a cut, lost ball or change of holder.
        if previous and previous[0] == key:
            elapsed = frame - previous[1]
            if 0 < elapsed <= fps * 0.25:
                self.frames[key] += int(elapsed)
                state = store.get(holder)
                if state is not None:
                    self.states[key] = state

    def finish(self, fps, result, gallery=None, match_key=None, model=None):
        # Finish identification after OCR. A late shirt read covers earlier touches.
        evidence = defaultdict(set)
        for key, state in self.states.items():
            if state.team_id == key[0]:
                from identity.auto_gallery import confirmed_frames
                number, _ = confirmed_frames(state.jersey_candidates or [])
                if number:
                    evidence[key].add(number)
        if gallery:
            for track, (team, number) in gallery.confirmed.items():
                evidence[team, track].add(number)
        # A commentator's name must agree with the identity model on this exact holder.
        from identity.posterior import NAME_MIN_PROBABILITY
        spoken = defaultdict(set)
        for mention in result.get("commentary", {}).get("attached", []):
            spoken[mention["team_id"], mention["track_id"]].add(mention["jersey_number"])
        for track in result.get("player_tracks", []):
            key = (track["team_id"], track["track_id"])
            number = track.get("jersey_number")
            probability = track.get("probability", 0)
            agrees = spoken.get(key) == {number} and probability >= NAME_MIN_PROBABILITY
            if number and (agrees or probability >= 0.95):
                evidence[key].add(int(number))

        actions = []
        for event in result.get("events", []):
            actors = event.get("actors") or []
            for actor in actors:
                if actor.get("unconfirmed") or actor.get("track_id") is None:
                    continue
                if actor.get("jersey_number") and actor.get("player_name"):
                    evidence[actor.get("team_id"), actor["track_id"]].add(int(actor["jersey_number"]))
            if event.get("event") == "goal":
                scorer = next((a for a in actors if a.get("role") == "scorer"), None)
                actions.append(("goals", scorer or event.get("scorer") or {}))
            if event.get("event") == "pass" and self.flags.get("detect_passes"):
                passer = next((a for a in actors if a.get("role") == "passer"), None)
                receiver = next((a for a in actors if a.get("role") == "receiver"), None)
                if passer and receiver and passer.get("team_id") == receiver.get("team_id"):
                    actions.append(("passes", passer))

        rows = {}
        totals = Counter()
        longest_track = Counter()
        for (team, track), frames in self.frames.items():
            check_stopped()
            totals[team] += frames / fps
            longest_track[team] = max(longest_track[team], frames / fps)
            numbers = evidence[team, track]
            if gallery and track in gallery.blocked:
                continue
            if not numbers and gallery and model is not None:
                try:
                    number = gallery.match_holder(team, track, model, match_key)
                except Exception as error:
                    print(f"Possession reference unavailable: {error}")
                    model = None
                    continue
                if number:
                    numbers.add(number)
            if len(numbers) == 1:
                number = next(iter(numbers))
                row = self.player(rows, team, number)
                if row:
                    row["seconds"] += frames / fps

        for kind, actor in actions:
            team = actor.get("team_id")
            if actor.get("unconfirmed") or team not in self.teams:
                continue
            numbers = evidence[team, actor.get("track_id")].copy()
            if actor.get("jersey_number"):
                numbers.add(int(actor["jersey_number"]))
            if len(numbers) == 1:
                row = self.player(rows, team, next(iter(numbers)))
                if row and (not actor.get("player_name") or actor["player_name"] == row["name"]):
                    row[kind] += 1
        sides = []
        for team, name in self.teams.items():
            players = [row for (side, number), row in rows.items() if side == team]
            sides.append({"team": name, "seconds": totals[team], "players": players,
                          "longestTrack": longest_track[team]})
        return combine([{"teams": sides}])

    def player(self, rows, team, number):
        if (team, number) not in rows:
            squad = self.squads.get(team, [])
            names = {p["name"] for p in squad if str(p.get("jersey_no")) == str(number) and p.get("name")}
            if len(names) > 1:
                return None
            rows[team, number] = dict(number=int(number), name=next(iter(names), ""),
                                      seconds=0.0, goals=0, passes=0)
        return rows[team, number]


def combine(parts):
    """Add seconds first, so longer clips count proportionally more."""
    if not parts or any(not part for part in parts):
        return None
    teams = {}
    for part in parts:
        for side in part["teams"]:
            key = side["team"].strip().casefold()
            team = teams.setdefault(key, dict(team=side["team"], seconds=0.0, players={}))
            team["seconds"] += side["seconds"]
            # A tracking number is local to one video. Never join anonymous tracks.
            team["longestTrack"] = max(team.get("longestTrack", 0), side.get("longestTrack", 0))
            for row in side["players"]:
                person = (row["number"], row["name"].casefold())
                player = team["players"].setdefault(person, dict(row, seconds=0.0, goals=0, passes=0))
                for field in ("seconds", "goals", "passes"):
                    player[field] += row[field]

    total = sum(side["seconds"] for side in teams.values())
    for side in teams.values():
        players = list(side["players"].values())
        players.sort(key=lambda row: -row["seconds"])
        side["players"] = players
        side["unidentified"] = max(0, side["seconds"] - sum(p["seconds"] for p in players))
        side["percent"] = round(100 * side["seconds"] / total, 1) if total else None
    sides = list(teams.values())
    if total and len(sides) == 2:
        sides[1]["percent"] = round(100 - sides[0]["percent"], 1)
    return {"teams": sides, "seconds": total}
