# Footy AI written match summaries

The **AI Match Summary** screen generates one English paragraph for a saved match. For a multi-video upload, it covers the events from all included videos. FastAPI reads the events from SQL Server and sends their details to Gemma on the same computer. After the first model download, summary generation works offline.

## Install the model on the backend computer

1. Install and open Ollama on the computer that runs FastAPI. [Ollama for Windows](https://docs.ollama.com/windows)
2. Run the following commands in PowerShell. The first downloads Google's Gemma 3 4B model and its supporting files. The second should list `gemma3:4b`. [Official model entry](https://ollama.com/library/gemma3:4b)

   ```powershell
   ollama pull gemma3:4b
   ollama list
   ```

3. Keep Ollama running. If using the standalone CLI and the service is stopped, run `ollama serve` in a separate terminal. Check the installed models with `(Invoke-RestMethod http://127.0.0.1:11434/api/tags).models.name`.
4. Start the configured Footy AI app with `Start.cmd`. For a fresh checkout, follow the SQL Server, runtime asset and setup instructions first. [Project setup](README.md)

The tested Windows installation uses the GGUF model with **Q4_K_M** quantization. Its download is approximately **3.35 GB**. Ollama downloads and locates the files by tag. On the reference PC the two largest files are under `%USERPROFILE%\.ollama\models\blobs\`.

| Downloaded file on the reference PC | Purpose | Size |
|---|---|---:|
| `sha256-f06e91e18fc74295d0c781bf91622508c75655e2c18ed869d52447ffe1e667e1` | Gemma model weights | 2.50 GB |
| `sha256-7a50f9607a47389c028f2598c1f2d3e23b61913b4ce3c4a9eaaca62de1b9e098` | Vision projector included with the model package | 0.85 GB |

The code uses the tag `gemma3:4b` at `http://127.0.0.1:11434/api/chat`. The local manifest for the tested installation is `%USERPROFILE%\.ollama\models\manifests\registry.ollama.ai\library\gemma3\4b`. Keep the weights in Ollama's model storage. On the reference PC, `Start.cmd` can also start the portable executable at `%LOCALAPPDATA%\Programs\FootyOllamaCPU\ollama.exe`.

## Match the existing React screen

Open a saved match from History. On the regular results page, the summary card sits below the score and shows the event counts and the written-summary button.

| State | What the user sees |
|---|---|
| Ready | A green **Generate written summary** button below the event counts. |
| Generating | A progress message appears while Gemma writes the paragraph. |
| Saved | The recap appears with **Regenerate Summary**. Reopening the match loads the latest saved text, even when Ollama is closed. |
| Error | You can retry. A failed regeneration leaves the previous paragraph in place. |

When a multi-video upload finishes, the app opens the same results page used by History. One history entry represents the upload. Under **Match highlights**, the combined reel is visible first, with the numbered individual highlights below it. Both the reel and the recap follow match-clock order, with untimed videos in upload order. **Generate written summary** covers up to four key incidents and counts goals across all included videos.

With `save_written_summary` enabled in [features.yaml](backend/features.yaml), the backend creates the `match_summaries` table at startup. Opening a card sends a GET request to its written-summary URL. The first successful POST creates a row. Regenerating updates that row. Each team has its own row alongside All Teams. Set the switch to `no` and refresh to keep new paragraphs only on screen. Saved paragraphs remain in SQL Server until you delete the match or replace the text.

For a multi-video upload the results page passes its batch ID to the recap component. FastAPI accepts `POST /api/batches/{batch_id}/written-summary` and returns `batch_id`, `model` and `summary`. Both single-video and multi-video matches use the same local Gemma installation. [Batch route](backend/backend/routers/batches.py)

The button and recap are in [MatchSummaryScreen.jsx](src/screens/MatchSummaryScreen.jsx). The requests are in [api.js](src/services/api.js) and the styles are in [global.css](src/global.css).

## Check the full flow

For a single video, the React button calls `POST /api/matches/{match_id}/written-summary` with an empty body. FastAPI returns JSON with `match_id`, `model` and `summary`. A clip with no recorded events returns “No events were recorded for this footage.” [FastAPI route](backend/backend/routers/processing.py) · [Gemma prompt and event selection](backend/backend/written_summary.py)

To test on another installation, open any saved clip with events, click the button, then compare the recap's teams, names and clip times with its event list. In the reference Chelsea–Everton clip the stored events were an Everton foul by an unidentified player at 9 seconds and a Chelsea goal by Cole Palmer at 19 seconds. The exact wording may vary.
