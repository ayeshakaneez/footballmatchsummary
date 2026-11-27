# Project guidance

The React frontend is at the repository root (`src/`); Python backend is in
`backend/`. Read backend/AGENTS.md before backend changes. Preserve detection
logic, thresholds, models and database behavior unless explicitly requested.
Keep dependencies, caches, credentials, uploaded videos, generated media and
model weights out of this source-only branch. Preserve third-party provenance.
Use dependency manifests to reinstall libraries. See README.md for omitted assets.
Run relevant checks and report only validation actually performed.
