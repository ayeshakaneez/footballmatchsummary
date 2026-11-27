"""Export IDs for the React player picker without changing the backend API."""
import json
import os
import sys
from safety import ROOT, prepare_backend

_, checkout = prepare_backend()
os.chdir(checkout)
sys.path.insert(0, str(checkout))
from backend.database import SessionLocal
from backend.models import Player, Team
from sqlalchemy import select

with SessionLocal() as db:
    rows = db.execute(select(Player, Team).join(Team, Player.team_id == Team.team_id).order_by(Team.team_name, Player.name)).all()
    data = [{"id": p.player_id, "name": p.name, "number": p.jersey_no, "team": t.team_name} for p, t in rows]
(ROOT / 'public/roster.json').write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
print(f'Exported {len(data)} roster player IDs.')
