"""One overall summary per Performance selection, shared by users and guests."""
import json
from hashlib import sha256

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from feature_flags import load_features
from .. import written_summary
from ..database import get_db
from ..models import utc_now
from ..performance_records import performance_rows
from ..schemas import PerformanceSelection

router = APIRouter(prefix="/api/performance/summary", tags=["performance"])


def check_selection(selection, flags):
    kind = selection.performance_type
    if not flags["performance_summary"] or not flags[kind + "_performance"]:
        raise HTTPException(403, "Overall summaries are disabled for this view.")
    comparison = selection.view_type == "comparison"
    if comparison and not flags["performance_comparison"]:
        raise HTTPException(403, "Comparison is disabled.")
    if selection.team_key or selection.same_player:
        if kind != "player" or comparison or not flags["player_team_filter"]:
            raise HTTPException(400, "Choose a player in Match breakdown to filter by team.")
        if selection.same_player and flags["player_full_name_match"]:
            raise HTTPException(400, "Full-name matching is already enabled.")

    # Sorting gives Arsenal + Chelsea the same ID as Chelsea + Arsenal.
    selection.keys = sorted(set(selection.keys))
    if not comparison and len(selection.keys) != 1:
        raise HTTPException(400, "Select one record for Match breakdown.")
    if any(not key.strip() or len(key) > 250 for key in selection.keys):
        raise HTTPException(400, "Choose a saved team or player.")
    # Only the selection identifies the row. New matches change its contents, not its ID.
    identity = selection.model_dump_json()
    return sha256(identity.encode("utf-8")).hexdigest()


def saved_summary(db, summary_id):
    query = text("""
        SELECT summary_text, graph_data FROM performance_summaries
        WHERE summary_id = :summary_id
    """)
    return db.execute(query, {"summary_id": summary_id}).first()


@router.post("/read")
def read_summary(selection: PerformanceSelection, db: Session = Depends(get_db)):
    flags = load_features(log=False)
    summary_id = check_selection(selection, flags)
    if not flags["save_performance_summary"]:
        return {"summary": None, "outdated": False}
    saved = saved_summary(db, summary_id)
    if not saved:
        return {"summary": None, "outdated": False}

    # Compare the full match list and its numbers, even if the graph shows only five.
    current = performance_rows(db, selection, flags)
    outdated = current != json.loads(saved.graph_data)
    return {"summary": saved.summary_text, "outdated": outdated}


def save_summary(db, summary_id, selection, rows, paragraph):
    names = []
    match_ids = set()
    for row in rows:
        entity = {"key": row["key"], "name": row["name"], "team": row["team"]}
        if selection.team_key:
            entity["team_key"] = selection.team_key
        if selection.same_player:
            entity["same_player"] = True
        names.append(entity)
        for match in row["matches"]:
            match_ids.update(match["match_ids"])

    values = {
        "summary_id": summary_id,
        "performance_type": selection.performance_type,
        "view_type": selection.view_type,
        "selected_entities": json.dumps(names, ensure_ascii=False),
        "match_ids": json.dumps(sorted(match_ids)),
        "graph_data": json.dumps(rows, ensure_ascii=False),
        "summary_text": paragraph,
        "now": utc_now(),
    }
    insert = text("""
        INSERT INTO performance_summaries
            (summary_id, performance_type, view_type, selected_entities, match_ids,
             graph_data, summary_text, created_at, updated_at)
        VALUES (:summary_id, :performance_type, :view_type, :selected_entities, :match_ids,
                :graph_data, :summary_text, :now, :now)
    """)
    update = text("""
        UPDATE performance_summaries
        SET selected_entities = :selected_entities, match_ids = :match_ids,
            graph_data = :graph_data, summary_text = :summary_text, updated_at = :now
        WHERE summary_id = :summary_id
    """)
    try:
        if saved_summary(db, summary_id):
            db.execute(update, values)
        else:
            db.execute(insert, values)
        db.commit()
    except IntegrityError:
        # The primary key prevents duplicates if two first requests finish together.
        db.rollback()
        if not saved_summary(db, summary_id):
            raise
        db.execute(update, values)
        db.commit()


@router.post("/generate")
def generate_summary(selection: PerformanceSelection, db: Session = Depends(get_db)):
    flags = load_features(log=False)
    summary_id = check_selection(selection, flags)
    rows = performance_rows(db, selection, flags)
    db.rollback()  # Release the read transaction while Ollama writes the paragraph.
    paragraph = written_summary.generate_performance_summary(
        rows, selection.performance_type, selection.view_type
    )
    if not paragraph or not paragraph.strip():
        raise HTTPException(502, "No paragraph was generated. Please try again.")

    if flags["save_performance_summary"]:
        # Never overwrite a newer record if a match changed while Gemma was busy.
        if performance_rows(db, selection, flags) != rows:
            raise HTTPException(409, "Match history changed. Refresh Performance and generate again.")
        save_summary(db, summary_id, selection, rows, paragraph)
    return {"summary": paragraph, "outdated": False}
