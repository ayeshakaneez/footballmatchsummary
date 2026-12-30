"""Read all visible History cards, including the SQL clips behind a combined card."""
from collections import defaultdict
from unicodedata import category, normalize

from fastapi import HTTPException
from sqlalchemy import text

from .routers import batches, processing


def normal_name(name):
    # Same search rule as searchName in performance.js, including accents.
    letters = normalize("NFD", name.lower())
    plain = "".join(letter for letter in letters if not category(letter).startswith("M"))
    return " ".join(plain.split())


def history_cards(db):
    cards = []
    by_match = {}
    # Reuse History's grouping, excluded clips and duplicate handling.
    with batches.LOCK:
        for item in processing.match_history(db=db):
            batch_id = item.get("batchId")
            if batch_id:
                chunks = batches.ordered_chunks(batches.STATES[batch_id]["chunks"])
                ids = [chunk["result"]["match_id"] for chunk in chunks]
            else:
                ids = [item["matchId"]]
            card = {
                "batch_id": batch_id, "match_ids": sorted(ids), "date": str(item["matchDate"]),
                "teams": {}, "events": defaultdict(list),
            }
            cards.append(card)
            for match_id in ids:
                by_match[match_id] = card

    # Teams with no goals or fouls still have a saved match.
    teams = text("""
        SELECT p.match_id, t.team_id, t.team_name
        FROM plays p JOIN teams t ON t.team_id = p.team_id
        ORDER BY p.match_id, t.team_id
    """)
    for row in db.execute(teams):
        if row.match_id in by_match:
            by_match[row.match_id]["teams"][str(row.team_id)] = row.team_name

    people = text("""
        SELECT e.match_id, e.event_id, e.event_type, o.role, o.player_id,
               COALESCE(NULLIF(o.detected_player_name, ''), p.name) AS player_name,
               COALESCE(play.team_id, p.team_id) AS team_id, o.detected_team_name
        FROM events e
        JOIN occurrences o ON o.event_id = e.event_id
        LEFT JOIN players p ON p.player_id = o.player_id
        LEFT JOIN plays play ON play.play_id = o.play_id
        WHERE e.event_type IN ('goal', 'foul')
        ORDER BY e.event_id, o.occurrence_id
    """)
    for row in db.execute(people):
        if row.match_id in by_match:
            by_match[row.match_id]["events"][row.event_id].append(row)
    return cards


def find_team(teams, person):
    if person is None:
        return None, None
    key = str(person.team_id)
    if key in teams:
        return key, teams[key]
    name = person.detected_team_name
    if not name or name == "Unassigned":
        return None, None
    for team_key, team in teams.items():
        if normal_name(name) == normal_name(team):
            return team_key, team
    if person.team_id is None:
        key = normal_name(name)
    return key, name


def event_credits(card, assists, split_by_team):
    # A foul belongs to the fouler. An assist never counts as another goal.
    for people in card["events"].values():
        goal = people[0].event_type == "goal"
        role = "scorer" if goal else "fouler"
        actor = next((row for row in people if row.role == role), None)
        if len(people) == 1 and not people[0].role:
            actor = people[0]
        team = find_team(card["teams"], actor)
        if actor:
            yield actor, team, "goals" if goal else "fouls"
        if assists and goal:
            helper = next((row for row in people if row.role == "assister"), None)
            if helper:
                if split_by_team and not team[0]:
                    team = find_team(card["teams"], helper)
                yield helper, team, "assists"


def performance_rows(db, selection, flags):
    """Build the complete record for each selected name before drawing any graph."""
    cards = history_cards(db)
    players = selection.performance_type == "player"
    assists = players and flags["performance_include_assisters"]
    by_name = flags["player_team_filter"] and flags["player_full_name_match"]
    stats = ["goals", "fouls"]
    if assists:
        stats.append("assists")

    # A name-only entry can join a known player only if there is one possible ID.
    known_ids = defaultdict(set)
    for card in cards:
        card["credits"] = list(event_credits(card, assists, flags["player_team_filter"]))
        for person, (_, team), stat in card["credits"]:
            if person.player_id is not None and person.player_name and team:
                label = normal_name(team + "/" + person.player_name)
                known_ids[label].add(str(person.player_id))

    rows = {}
    for card in cards:
        # One match row for each selected entity on this card, even for multiple clips.
        counts = {}

        def add(key, name, team=None, stat=None):
            if key not in selection.keys:
                return
            if key not in rows:
                rows[key] = {"key": key, "name": name, "team": team, "matches": [], **dict.fromkeys(stats, 0)}
            row = rows[key]
            if team and row["team"] != team:
                row["team"] = "All teams"
            if key not in counts:
                counts[key] = {
                    "match_ids": card["match_ids"], "batch_id": card["batch_id"],
                    "date": card["date"], "teams": list(card["teams"].values()),
                    **dict.fromkeys(stats, 0),
                }
                row["matches"].append(counts[key])
            if stat:
                counts[key][stat] += 1
                row[stat] += 1

        if not players:
            for key, name in card["teams"].items():
                add(key, name)

        for person, (team_key, team), stat in card["credits"]:
            if not players:
                if team_key:
                    add(team_key, team, stat=stat)
                continue

            name = person.player_name
            if not name or name == "Unidentified":
                continue
            if selection.team_key and team_key != selection.team_key:
                continue
            if by_name or selection.same_player:
                key = normal_name(name)
            elif person.player_id is not None:
                key = str(person.player_id)
            else:
                key = normal_name((team or "Unassigned") + "/" + name)
                if len(known_ids[key]) == 1:
                    key = next(iter(known_ids[key]))
            add(key, name, team, stat)

    if len(rows) != len(selection.keys):
        raise HTTPException(404, "No saved matches for this selection. Refresh Performance and choose again.")
    return [rows[key] for key in sorted(rows)]
