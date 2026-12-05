# Footy AI written match summaries

The **AI Match Summary** screen lets a user generate a four- or five-sentence recap of a saved clip in the style of live football commentary. FastAPI reads its detected events from SQL Server and sends the event facts to Gemma on the same computer. The clip itself stays in Footy AI. After the first model download, summary generation works offline.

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

Open a saved match. On `/summary`, the light-green **CLIP SUMMARY** card sits below the score and above **KEY METRICS**. The existing event-count sentence appears first. The written summary uses that same card.

| State | What the user sees |
|---|---|
| Ready | A green **Generate written summary** button below the event counts. |
| Generating | “Writing a summary of this clip…” with the button disabled. |
| Success | The recap replaces the button. It ends with a conclusion based on the uploaded clip. |
| Error | An error message and a **Retry written summary** button. |

For multiple videos, open **Open this chunk’s full results** on a completed chunk and generate its recap. Each saved clip has its own match ID. The **Main highlight** combines video highlights. The recap belongs to the selected clip and stays on the page until the user leaves or reloads it.

Reuse the screen, component and CSS from this branch for the same appearance. [Summary screen](src/screens/AIMatchSummary.jsx) · [Button and recap](src/components/WrittenMatchSummary.jsx) · [Styles](src/screens/MatchMedia.css)

## Check the full flow

The React button calls `POST /api/matches/{match_id}/written-summary` with an empty body. FastAPI returns JSON with `match_id`, `model` and `summary`. A clip with no recorded events returns “No events were recorded for this footage.” [FastAPI route](backend/backend/routers/processing.py) · [Gemma prompt and event selection](backend/backend/written_summary.py)

To test on another installation, open any saved clip with events, click the button, then compare the recap's teams, names and clip times with its event list. In the reference Chelsea–Everton clip the stored events were an Everton foul by an unidentified player at 9 seconds and a Chelsea goal by Cole Palmer at 19 seconds. The exact wording may vary.
