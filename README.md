# Final Footy AI

[Follow each feature from a React screen to its Python API and SQL query.](backend/docs/HOW_TO_CHANGE_THINGS.md#trace-a-feature-in-the-react-web-app)

Open Final_Footy_Ai.code-workspace in VS Code. Double-click Start.cmd to run the React JS frontend and the original Python/FastAPI backend.

Frontend: http://127.0.0.1:5173
Backend API: http://127.0.0.1:8001/docs
SQL Server: .\SQLEXPRESS (Windows authentication)
Database: Final_footy_DB
Use Sign Up to create an account on a new installation.

Open **Home → Player photos** beside Quick Actions to manage player reference images. Each visit loads the current database roster through `GET /api/players/roster`. Select a player by team, shirt number and name, or enter a player ID. The `player_reference_images` switch in `backend/features.yaml` controls this screen.

The React score card shows goals detected in the uploaded video. Both teams start at zero. If the broadcast goes from 4–0 to 5–0 with one detected goal, the clip score is 1–0. The backend uses the broadcast graphic to help identify and confirm goals, then saves the per-team count after merging duplicate detections and replays.

The Python backend comes from the requested GitHub branch archive. The commit, archive checksum and hashes for local scoring changes are in verification/backend-source.json. The original archive file hashes are in verification/backend-files.json.

Final_footy_DB was independently created from upstream models and migrations. database/schema.sql exports the schema. Setup records its comparison in verification/database-schema.json. The bundled roster seeder provides 116 teams and 3,171 players. No existing accounts or match history were copied.

Sign in after enabling `favorite_matches_backend` in backend/features.yaml. It saves favorites per account in SQL Server. Turn it off and leave `favorite_matches` on to return to the separate browser list. The backend creates the favorites and login session tables at startup.

Setup.cmd reinstalls dependencies from the bundled source, seeds the database roster, and checks the schema, source, frontend build, lint and live API. Setup is only marked complete after these checks pass.

Runtime assets from the local reference include ball detection weights, the compatible E2E spotting model/configuration, and OCR caches. Their sources and hashes are in runtime-assets/manifest.json. Additional optional pitch and appearance re-identification weights were unavailable. Speech recognition may download its model on first use. No replacement AI implementation is used.

Verification covers source integrity, schema, build/lint, and API behavior. A real-match analysis and model accuracy require separate validation. See verification/api-contract.json for the actual video test status. Original backend documentation in backend/docs refers to the upstream Flutter client; this project uses the React web frontend.

Runtime compatibility: requirements.runtime.txt retains the original requirements and pins supervision 0.25.1 because the backend uses its ByteTrack API. The launcher uses explicit IPv4 loopback to avoid this computer's hanging localhost lookup.

Video test: the 26.2-second bundled test.mp4 completed, saved Portugal 1-0 Egypt with one Cristiano Ronaldo goal, and produced an 8.03-second highlight that played in the React app. The full run used visual analysis after commentary fell back. Commentary was then repaired with av==16.1.0 and separately transcribed the same video (42 words). See verification/video-test-summary.json. The Whisper small weights are now cached in the Desktop backend. Optional appearance re-identification weights remain unavailable; model accuracy beyond this clip is not established.


## Source-only GitHub branch

This branch contains the current React frontend at the repository root and the
Python backend in `backend/`. It supersedes the older `frontend/` and
`backend_jugaad/` layout on earlier branches.

Included: application source, tests, roster data, SQL schema, dependency lists,
launch/setup scripts, and source verification manifests.
Excluded: node_modules, virtual environments, downloaded libraries, OCR caches,
model weights, uploaded videos, generated results, database contents, diagnostics,
and the redundant upstream archive/copy. Install dependencies using the supplied
package-lock.json and requirements.runtime.txt. Model/runtime assets must be
provided separately before video analysis can run.

The existing setup verifier expects the original model and reference-media files
listed in verification/backend-files.json. Restore those omitted assets from your
local installation before running Setup.cmd; cloning this source-only branch
alone does not supply a ready-to-run analysis environment. SQL Server and FFmpeg
also need to be installed and configured on the destination machine.

Latest changes include multiple-video analysis, match-clock ordering with an
upload-order fallback, per-clip results, a combined highlight after all included
clips finish, retry/exclude controls, and Refresh player photos during team
confirmation. The previous-batches list is hidden on the upload page.

For the Gemma model download, setup commands and React summary screen, see the [written match summary guide](read.md).
