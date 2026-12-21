# Footy AI code guide

Start with the button you see on the screen. In VS Code, press **Ctrl+Shift+F**
and search for its text. Read the function beside `onClick` or `onSubmit`.
If the button opens a page, find that page in [App.jsx](src/App.jsx).
If it requests data, look up the function in [api.js](src/services/api.js).
Search for the API URL in [the Python routers](backend/backend/routers).

## Where do I edit a feature?

| Exam task | Start here | What to change |
| --- | --- | --- |
| Change a label or button | The screen in [src/screens](src/screens) | Search for the text. The function next to `onClick` runs when you click. |
| Add a field to an upload | [UploadScreen.jsx](src/screens/UploadScreen.jsx) | Find `startUpload`. Add the input and its `form.append` line here. |
| Change the URL or method | [api.js](src/services/api.js) | Search for the function called by the screen. The first argument of `request` tells you the method. |
| Receive an upload field | [processing.py](backend/backend/routers/processing.py) or [batches.py](backend/backend/routers/batches.py) | One file uses `submit_file`. Multiple files use `submit_batch`. |
| Change the rows a match returns | [processing.py](backend/backend/routers/processing.py) | Find `get_match_summary`. Look for the SELECT for the table you need. |
| Calculate a player or team total | [performance.js](src/services/performance.js) | Start with `getPerformance` for one match or `getHistoryRecords` for all matches. |
| Change the displayed name on a goal or foul | [eventVisibility.js](src/services/eventVisibility.js) | Find `goalOrFoulDetails`. The screen uses the returned name. |

### Follow one upload

1. Select **match.mp4**. React keeps it in `selectedFiles`. Click **Start Upload** to run `startUpload()`.
2. The screen creates one `FormData` object. It holds the file under `video`. With several files it holds them in order under `videos`. A signed-in user also sends `user_id`.
3. `uploadVideo(form, setSubmittedHere)` in [api.js](src/services/api.js) sends the whole form. It keeps the progress bar up to date. When the server accepts the upload, it remembers the job ID or batch ID for this account.
4. FastAPI receives the same field names. It returns the job ID first. After analysis, `_persist_match` saves the match in SQL Server.

**Practice only.** Suppose your teacher asks for a stadium name. After adding an input and state called `stadium`, put `form.append('stadium', stadium)` above the call to `uploadVideo`. Add `stadium: str | None = Form(None)` to the upload route. The API helper already sends all fields.

To keep that value until the match is saved, include `stadium=stadium` in `_set_job` for one video. For several clips, add `'stadium': stadium` to the batch state and copy it into each job in `_create_chunk_job`. If the task requires database storage, add the column to the table and model, then include `job.get("stadium")` in the match INSERT. This example adds no real field.

### Read an API call

In VS Code, search for a function name such as `signIn` in [api.js](src/services/api.js). You can collapse unrelated sections with the arrows next to `#region`.

```js
return request('POST', '/api/users/login', { data: credentials });
```

Read from left to right. POST sends data, the URL selects the Python route, and `credentials` contains the email and password. For a read, `request('GET', '/api/history')` needs only a method and a URL.

## Switch between guest mode and sign-in

Open [features.yaml](backend/features.yaml) and find `authentication`. Change only the line below it, save, and refresh the app.

| Setting | After Splash | Account buttons | History |
| --- | --- | --- | --- |
| `enabled: no` | Home | No Sign In, Sign Up or Logout | All saved matches |
| `enabled: yes` | Sign In | Sign Up and Logout work as before | All saved matches |

[App.jsx](src/App.jsx) loads the switches. [SplashScreen.jsx](src/screens/SplashScreen.jsx) decides which page to open. [api.js](src/services/api.js) calls `request('GET', '/api/history')` in both modes. For example, if users 2 and 7 upload one match each, both users and a guest can see both matches. A signed-in upload can still record its owner.

Guest mode clears the previous login in this browser. Signing back in restores access to the account's SQL Favorites. The `delete_match` switch controls deletion separately.

## Where guest Favorites are saved

Set `authentication` to `no`. In [features.yaml](backend/features.yaml), change `enabled` under `guest_favorites_backend`, save and refresh.

| Guest switch | What happens when you click Favorite on match 25 |
| --- | --- |
| `yes` | All guests share one SQL list. Any guest can add or remove `match:25` for everyone using that list. |
| `no` | With `favorite_matches` on, this browser keeps `match:25` under `footy.favorites.guest`. Turn both off to hide Favorites for guests. |

1. [favorites.js](src/services/favorites.js) uses `databaseFavoritesEnabled` to choose SQL or the browser.
2. In SQL mode [api.js](src/services/api.js) sends `PUT /api/favorites/match:25`. The guest needs no login token.
3. In [favorites.py](backend/backend/routers/favorites.py), `favorite_owner` calls `guest_user_id`. It finds the reserved **Footy Guest** row in `users` or creates it once. SQL chooses the ID.
4. The backend saves the guest ID and `match:25` in `favorites`. A guest upload keeps `matches.user_id` equal to `NULL`. Removing a favorite leaves the match in History.

Switching storage keeps the two lists separate. When you turn authentication on, `favorite_matches_backend` controls SQL Favorites for signed-in accounts.

## Open Highlights from Home

In [features.yaml](backend/features.yaml), change the switches, save and refresh Home.

| `home_highlights` | `all_match_highlights` | `master_highlights` | What appears |
| --- | --- | --- | --- |
| yes | yes | yes | Highlights opens All, Goals, Fouls and Master Highlights |
| yes | yes | no | All, Goals and Fouls |
| yes | no | yes | Master Highlights only |
| yes | no | no | No Highlights button |
| no | either | either | No Highlights button |

1. In [HomeScreen.jsx](src/screens/HomeScreen.jsx), `showHighlights` decides whether to show the button. Clicking it opens `/highlights`.
2. In [Highlights.jsx](src/screens/Highlights.jsx), `chips` holds the visible button names. `chips[0]` is the first available choice.
3. In [api.js](src/services/api.js), `fetchHomeHighlights()` loads the saved matches once. A goal video goes into both `groups.All` and `groups.Goals`. A full reel goes only into `groups['Master Highlights']`.
4. Click **Goals**. React calls `setSelected('Goals')`. Now `groups[selected]` means `groups.Goals`. The page runs `videos.map(...)` to show each goal.

Each combined match contributes at most one master reel. A match with only individual clips still appears in its event filters.

## Filter the whole Match Summary by team

Open [features.yaml](backend/features.yaml), change the switches, save and refresh the match.

| `summary_team_filter` | `summary_team_chips` | Where to click |
| --- | --- | --- |
| yes | yes | The chips at the top right of the green Match Summary card. The scoreboard stays fixed. |
| yes | no | The team names and shields on the scoreboard. |
| no | either | No filter buttons. Both teams' results appear. |

1. In [MatchSummaryScreen.jsx](src/screens/MatchSummaryScreen.jsx), find `teamChip(name)`. This function makes one button. Clicking Argentina runs `setSelectedTeam('Argentina')`. React draws the page again. The scoreboard buttons use the same function to select a team.
2. In [eventVisibility.js](src/services/eventVisibility.js), `eventsForTeam` keeps Argentina's events. A foul belongs to the team that committed it. For the saved Argentina–France example, Messi's goal and Otamendi's foul remain.
3. The page counts those events and plays their clips in order. The score still shows both teams. The pass list follows the same selection.
4. **Generate written summary** sends `?team=Argentina` through [api.js](src/services/api.js). In [written_summary.py](backend/backend/written_summary.py), `for_team` keeps that team's events before Gemma sees them.

Clicking **All Teams** sets the name to `''`. No saved rows or videos change.

## Save and regenerate a written summary

In [features.yaml](backend/features.yaml), set `save_written_summary` to `enabled: yes` and refresh the app. To follow the code, start with match 25 and **All Teams**.

1. [MatchSummaryScreen.jsx](src/screens/MatchSummaryScreen.jsx) calls `fetchSavedWrittenSummary` in [api.js](src/services/api.js). It sends `GET /api/matches/25/written-summary`. A saved paragraph appears immediately, even with Ollama closed.
2. On the first visit there is no paragraph. Click **Generate written summary**. The same URL now receives a `POST`. [processing.py](backend/backend/routers/processing.py) reads match 25's events and asks Gemma to write about them.
3. In [written_summary.py](backend/backend/written_summary.py), `find_saved_summary` runs a `SELECT`. If it finds no row, `save_summary` runs an `INSERT`. SQL Server assigns a new `summary_id`.
4. Click **Regenerate Summary**. Suppose the first row had `summary_id = 8`. This time the `SELECT` finds 8. The `UPDATE` changes only `summary_text` in row 8. If generation fails, the old paragraph stays.

For a combined match, [batches.py](backend/backend/routers/batches.py) uses the same functions with one `batch_id` for the whole card. Selecting France uses a separate row with `team = 'France'`. **All Teams** uses `team IS NULL`.

To see the saved paragraphs in SQL Server, run this read-only query.

```sql
SELECT summary_id, match_id, batch_id, team, summary_text
FROM match_summaries
ORDER BY summary_id;
```

Switching saving off returns to temporary paragraphs. Switching it back on restores access to the saved rows. Everyone viewing the same match shares its saved summaries.

## Show pass totals and who passed to whom

In [features.yaml](backend/features.yaml), keep `detect_passes` and `passer_name` on for new uploads. To change Match Summary, edit the two display switches and refresh.

| `show_pass_count` | `show_pass_details` | What appears |
| --- | --- | --- |
| yes | yes | Team totals with a list of passes under each team |
| yes | no | Team totals only |
| no | yes | Individual passes in the events list |
| no | no | No passes on Match Summary |

**Example from a practice match.** France has one pass with event ID 41.

| Event ID | Role | Name | Shirt |
| --- | --- | --- | --- |
| 41 | passer | Alex | 11 |
| 41 | receiver | Unknown | 7 |

1. In [eventVisibility.js](src/services/eventVisibility.js), `countPassesByTeam` adds one to France's total. It keeps the pass for display if details are on.
2. In the same file, `getPassDetails` looks up the rows with event ID 41. `eventPlayer(event, match, 'passer')` returns **#11 Alex**. `eventPlayer(event, match, 'receiver')` returns **#7**.
3. In [MatchSummaryScreen.jsx](src/screens/MatchSummaryScreen.jsx), `PassPlayers` shows **#11 Alex → #7** under France. With no name or number the label is **Unknown**.

Each pass counts once. The same logic handles a combined match. An assist is a role on a goal and never adds another pass. Changing the display switches keeps the saved data.

## Show the last three passes before a goal

Turn on `show_goal_build_up` in [features.yaml](backend/features.yaml) and refresh Match Summary. For new videos, keep `detect_passes` and `passer_name` on so the app can save the passes and identify both players. The assist caption and the team pass list have their own switches.

**Example.** #10 scores. These are the last three connected passes in the same video.

| Time | Pass |
| --- | --- |
| 10 seconds | #7 Alex → #8 |
| 14 seconds | #8 → #9 Lee |
| 18 seconds | #9 Lee → #10 |
| 21 seconds | #10 scores |

1. [MatchSummaryScreen.jsx](src/screens/MatchSummaryScreen.jsx) calls `getGoalBuildUp(goal, match)` for the goal. It supplies the full match, even if the team pass list is hidden.
2. [eventVisibility.js](src/services/eventVisibility.js) starts with #10 as the expected receiver. The 18-second pass reached #10, so the next receiver to look for is #9 Lee.
3. The 14-second pass reached #9 Lee. The 10-second pass reached #8. Each time, `unshift` puts the earlier pass at the front so you see the passes in playing order.
4. If an opponent took the ball between the second and third pass and the app recorded that change, only the final pass appears. With no connected pass the section stays hidden.

**Exam shortcut.** Search for `const maxPasses = 3` in [eventVisibility.js](src/services/eventVisibility.js). Change 3 to 5 to show up to five passes. This only changes what you see.

## Show who assisted a goal

Open [features.yaml](backend/features.yaml). These are three independent settings.

| Switch | What it controls |
| --- | --- |
| `assister_name` | Tries to identify and save the assister when you process a new video. |
| `show_assister_on_goal` | Shows the assist under the matching goal on Match Summary. Change it and refresh the page. |
| `performance_include_assisters` | Adds an Assists column to Player Performance. This can stay off. |

**Example from match 6.** In goal 9, #7 Chemsdine Talbi scored and #37 Jocelin Ta Bi assisted.

1. [MatchSummaryScreen.jsx](src/screens/MatchSummaryScreen.jsx) calls `renderEvent` for this goal. If `flags.show_assister_on_goal` is on, it calls `getGoalAssister`.
2. [eventVisibility.js](src/services/eventVisibility.js) checks the rows in `match.occurBy`. It needs both `eventId === 9` and `role === 'assister'`. This skips the scorer and any assists from other goals.
3. The screen adds **Assisted by #37 Jocelin Ta Bi** below the goal. With only a name, it shows that name. With no known name, it skips the line.

A saved match can show an existing assist immediately. If the original analysis saved no assist, you need to analyse the video again to try to identify one.

## Find the line to change

In VS Code, press **Ctrl+Shift+F** and search for `Edit here`. Set **Files to include** to `src` to see the main editing points. You can also press **Ctrl+P** and type a file name, then **Ctrl+F** and type the search text below.

**Try one small change first.** Open [HomeScreen.jsx](src/screens/HomeScreen.jsx). Find `const recentMatchLimit = 5;`. Change `5` to `3` and save. If you have at least four saved matches, Home now shows three. **See All** still opens the complete list. Change it back to `5` to restore the original display.

| If your task is to change… | Open | Search for |
| --- | --- | --- |
| How long the welcome screen stays open | [SplashScreen.jsx](src/screens/SplashScreen.jsx) | `splashDurationMs` · 3000 means 3 seconds |
| Login or registration | [AuthScreen.jsx](src/screens/AuthScreen.jsx) | `function logIn` or `function createAccount` |
| A button in the bottom bar | [App.jsx](src/App.jsx) | `Main navigation` · each `NavItem` is a button |
| A button on Home | [HomeScreen.jsx](src/screens/HomeScreen.jsx) | `quickActions` |
| Number of events shown on each Home card | [HomeScreen.jsx](src/screens/HomeScreen.jsx) | `eventsPerCard` |
| What clicking a History card opens | [MatchHistoryScreen.jsx](src/screens/MatchHistoryScreen.jsx) | `function openMatch` |
| A button below every score in History | [MatchHistoryScreen.jsx](src/screens/MatchHistoryScreen.jsx) | `Edit here` inside `renderMatch` |
| The Goals and Fouls buttons | [MatchCard.jsx](src/components/MatchCard.jsx) | `function MatchEvents` |
| The star or Delete button | [MatchCard.jsx](src/components/MatchCard.jsx) | `toggleFavorite` or `handleDelete` |
| Form limits for video count or size | [UploadScreen.jsx](src/screens/UploadScreen.jsx) | `MAX_VIDEOS` and `MAX_GB_PER_VIDEO` |
| How often progress is checked | [ProcessingScreen.jsx](src/screens/ProcessingScreen.jsx) | `JOB_CHECK_MS` for one video or `BATCH_CHECK_MS` for several. This changes how often the page asks for progress. Detection speed stays the same. |
| The caption below a highlight | [MatchSummaryScreen.jsx](src/screens/MatchSummaryScreen.jsx) | `function HighlightEvent` |
| The shirt number next to a name | [eventVisibility.js](src/services/eventVisibility.js) | `function playerLabel` |
| The number of bars shown before **Show all** | [PerformanceScreen.jsx](src/screens/PerformanceScreen.jsx) | `rowLimit` |
| Which events count in performance totals | [performance.js](src/services/performance.js) | `function getPerformance` |
| The address for a request | [api.js](src/services/api.js) | Search for the function the screen calls, such as `fetchMatchSummary` |
| A feature switch | [features.yaml](backend/features.yaml) | Find the feature name and its `enabled` value. Save and refresh the page. |

The upload form and server both check limits. The server uses `MAX_CHUNKS` in [batches.py](backend/backend/routers/batches.py) and `MAX_UPLOAD_BYTES` in [processing.py](backend/backend/routers/processing.py). Raising only a form limit cannot raise a server limit.

For a shorter view in VS Code, collapse the **Appearance** section using the arrow beside `#region Appearance`. This hides the long style definitions in the editor. The running app stays the same.

## Study one feature at a time

Start at [main.jsx](src/main.jsx). It draws `App`. In [App.jsx](src/App.jsx), find the URL in a `Route`. The name after `element` tells you which screen opens. Press **Ctrl+P** in VS Code and type the file name. Within the file, press **Ctrl+F** and search for the function below.

| Step | Open this file | What to follow |
| --- | --- | --- |
| 1. Start | [SplashScreen.jsx](src/screens/SplashScreen.jsx) | Follow the timer and the next page. |
| 2. Sign in or register | [AuthScreen.jsx](src/screens/AuthScreen.jsx) | Both pages use `AuthForm`. In `handleSubmit`, `isSignUp` decides which API to call. |
| 3. Home | [HomeScreen.jsx](src/screens/HomeScreen.jsx) | `loadRecentMatches` gets the records. `recentMatchCards` shows up to five. |
| 4. History | [MatchHistoryScreen.jsx](src/screens/MatchHistoryScreen.jsx) | `loadMatches` gets data, `renderMatch` draws one card and `openMatch` handles a click. |
| 5. Card buttons | [MatchCard.jsx](src/components/MatchCard.jsx) | Find `FavoriteButton`, `DeleteMatchButton` or `MatchHistoryLinks`. Both Favorites modes live in [favorites.js](src/services/favorites.js). |
| 6. Upload | [UploadScreen.jsx](src/screens/UploadScreen.jsx) | Find `startUpload` to edit the form. [api.js](src/services/api.js) remembers the upload across pages. |
| 7. Processing | [ProcessingScreen.jsx](src/screens/ProcessingScreen.jsx) | Read `ProcessingScreen` for one video or `BatchAnalysis` and `Chunk` for multiple clips. |
| 8. Summary | [MatchSummaryScreen.jsx](src/screens/MatchSummaryScreen.jsx) | `loadSummary` gets the match. `renderClip` draws each video and its events. `generateSummary` requests the written recap. |
| 9. Highlights | [Highlights.jsx](src/screens/Highlights.jsx) | `openHighlight` passes one video to `ExpandedHighlightView`. |
| 10. Performance | [PerformanceScreen.jsx](src/screens/PerformanceScreen.jsx) | Follow `chooseRecord`, `chooseTeam` and `PerformanceChart`. [performance.js](src/services/performance.js) calculates the totals. |
| 11. Player photos | [PlayerPhotos.jsx](src/screens/PlayerPhotos.jsx) | Follow `choosePlayer`, then `showPhotos` and `updateGallery`. |

### Where do I change the appearance?

For `className="record-controls"`, search [global.css](src/global.css) for `.record-controls`. That file also contains the rules for player photos, video processing and match cards. For `style={styles.card}`, search the same screen for `card:`. Shared colors and fonts are in [theme.js](src/theme.js).

### What happens when I sign in?

1. Each input saves its value in React. Pressing **Sign In** runs `handleSubmit` in [AuthScreen.jsx](src/screens/AuthScreen.jsx).
2. For Sign In, `handleSubmit` calls `logIn()`. It builds `form` from the email and password. Then `signIn(form)` passes those values to [api.js](src/services/api.js). Its `request` function uses `JSON.stringify` to make the request text and sends `POST /api/users/login`.
3. FastAPI checks the fields against `LoginRequest` before running `login` in [users.py](backend/backend/routers/users.py).
4. `response.json()` reads the reply. On success, React saves the returned account in the browser and opens `/home`. On failure the form shows an error.

## Opening a screen

In [MatchHistoryScreen.jsx](src/screens/MatchHistoryScreen.jsx), `useNavigate()`
gives you the `navigate` function. The button below waits for a click and opens Upload.

```jsx
<button onClick={() => navigate('/upload')}>Upload Video</button>
```

| Code | What happens |
| --- | --- |
| `navigate('/home')` | Open the Home screen. |
| `navigate('/summary', { state: { matchId: 25 } })` | Open a single match. The summary reads `location.state?.matchId`. |
| `navigate('/summary/batch/' + encodeURIComponent(match.batchId))` | Open a combined match. The summary reads the batch ID with `useParams()`. Encoding keeps the ID inside one part of the URL. |
| `navigate(-1)` | Return to the previous page in the browser. |
| `<Link to="/upload">Upload videos</Link>` | Open Upload when someone follows this link. |
| `<Navigate replace to="/signin" />` | Go to Sign In automatically. Back skips the replaced page. |

To change where a match card opens, look for `openMatch` in Home or History.
The separate **View full summary** link is in [MatchHistoryLinks](src/components/MatchCard.jsx).

## Where to look

| Task | React screen or component | Function in api.js | Python file and function |
| --- | --- | --- | --- |
| Sign in | [SignInScreen](src/screens/AuthScreen.jsx) | `signIn` | [users.py](backend/backend/routers/users.py) → `login` |
| Create an account | [SignUpScreen](src/screens/AuthScreen.jsx) | `signUp` | [users.py](backend/backend/routers/users.py) → `register` |
| Show history | [HomeScreen](src/screens/HomeScreen.jsx) or [MatchHistoryScreen](src/screens/MatchHistoryScreen.jsx) | `fetchAllMatches` | [processing.py](backend/backend/routers/processing.py) → `match_history` |
| Browser favorites | [FavoriteButton](src/components/MatchCard.jsx) | [useFavorites](src/services/favorites.js) → `setFavorite` | [favorites.js](src/services/favorites.js) saves IDs in the browser |
| Database favorites | [FavoriteButton](src/components/MatchCard.jsx) | [useDatabaseFavorites](src/services/favorites.js) → [api.js](src/services/api.js) | [favorites.py](backend/backend/routers/favorites.py) uses SQL |
| Delete a saved match | [DeleteMatchButton](src/components/MatchCard.jsx) | `deleteMatch` | [history.py](backend/backend/routers/history.py) → `delete_match` or `delete_batch` |
| Open one match | [MatchSummaryScreen](src/screens/MatchSummaryScreen.jsx) | `fetchMatchSummary` | [processing.py](backend/backend/routers/processing.py) → `get_match_summary` |
| Open a multi-video match | [MatchSummaryScreen](src/screens/MatchSummaryScreen.jsx) | `fetchBatchMatchSummary` | [batches.py](backend/backend/routers/batches.py) → `combined_match` |
| Upload videos | [UploadScreen](src/screens/UploadScreen.jsx) | `uploadVideo` | [processing.py](backend/backend/routers/processing.py) → `submit_file` or [batches.py](backend/backend/routers/batches.py) → `submit_batch` |
| Show the team list | [ProcessingScreen](src/screens/ProcessingScreen.jsx) | `fetchTeams` | [teams.py](backend/backend/routers/teams.py) → `list_teams` |
| Confirm the kits | [ProcessingScreen](src/screens/ProcessingScreen.jsx) | `confirmTeams` | [processing.py](backend/backend/routers/processing.py) → `confirm_teams` |
| Show progress and results | [ProcessingScreen](src/screens/ProcessingScreen.jsx) | `getJobStatus`, `getJobResult` | [processing.py](backend/backend/routers/processing.py) → `job_status`, `job_result` |
| Manage multiple clips | [BatchAnalysis](src/screens/ProcessingScreen.jsx) | `getBatchStatus`, `updateChunk` | [batches.py](backend/backend/routers/batches.py) → `batch_status`, `confirm_chunk`, `retry_chunk`, `exclude_chunk` |
| Play goals or fouls | [MatchSummaryScreen](src/screens/MatchSummaryScreen.jsx) | `getEventVideos` uses the match data already loaded | [export.py](backend/highlights/export.py) → `export_highlights` creates files |
| Write a recap | [WrittenMatchSummary](src/screens/MatchSummaryScreen.jsx) | `fetchWrittenSummary` | [processing.py](backend/backend/routers/processing.py) → `write_match_summary` or [batches.py](backend/backend/routers/batches.py) → `write_batch_summary` |
| Choose a player for photos | [PlayerPhotos](src/screens/PlayerPhotos.jsx) | `fetchRoster` | [players.py](backend/backend/routers/players.py) → `list_photo_players` |
| Manage photos | [PlayerPhotos](src/screens/PlayerPhotos.jsx) | `fetchPlayerPhotos`, `uploadPlayerPhotos`, `deletePlayerPhoto` | [players.py](backend/backend/routers/players.py) |
| Check feature switches | [AppLayout](src/App.jsx) | `fetchFeatures` | [features.py](backend/backend/routers/features.py) → `list_features` reads [features.yaml](backend/features.yaml) |

## Dry run for saving match 25 in the database

1. Set `authentication` and `favorite_matches_backend` to yes in [features.yaml](backend/features.yaml) and refresh. [useFavorites](src/services/favorites.js) chooses SQL for the signed-in account.
2. Sign in as user 2. [users.py](backend/backend/routers/users.py) checks the password and gives the browser a random login token. [favorite_sessions.py](backend/backend/favorite_sessions.py) uses that token to look up user 2 for each request.
3. Click **Favorite** on match 25. [FavoriteButton](src/components/MatchCard.jsx) calls `setFavorite(match, true)`. The code turns match 25 into `"match:25"`. A combined match has one ID such as `"batch:abc"`.
4. [api.js](src/services/api.js) sends `PUT /api/favorites/match:25`. [favorites.py](backend/backend/routers/favorites.py) checks History. If the card is new to this list, SQL inserts the pair `(2, 'match:25')` and `db.commit()` saves it.
5. The API returns the updated IDs. React calls `setIds(updated)`. When the page opens again, `GET /api/favorites` reads the saved IDs. The screen filters the usual match cards with `savedMatches.filter(favorites.isFavorite)`.
6. Click **Remove**. The browser sends `DELETE /api/favorites/match:25`. The two conditions in the SQL select just this user's favorite. The original match and other users' favorites stay in place.

These are the three queries with the example values filled in for reading. The router passes the values separately with `:user_id` and `:card_id`.

```sql
SELECT card_id FROM favorites WHERE user_id = 2;
INSERT INTO favorites (user_id, card_id) VALUES (2, 'match:25');
DELETE FROM favorites WHERE user_id = 2 AND card_id = 'match:25';
```

## Dry run for adding match 25 to browser Favorites

1. For a signed-in account, set `authentication` and `favorite_matches` to yes and `favorite_matches_backend` to no in [features.yaml](backend/features.yaml) and refresh. [AppLayout](src/App.jsx) shows Favorites after AI Analyst and shares the switches with Home and History through `Outlet`.
2. Press **Favorite**. [FavoriteButton](src/components/MatchCard.jsx) calls `event.stopPropagation()` so the match summary stays closed.
3. `setFavorite(match, true)` calls `saveFavorite`. For user 2, the browser saves `["match:25"]` under `footy.favorites.2`. A combined match uses one key such as `batch:abc`.
4. `JSON.stringify` converts the array to text. `readFavorites` uses `JSON.parse` to read the array after refresh or sign-in on the same browser and app address.
5. [App.jsx](src/App.jsx) opens the History screen with `favoritesOnly`. The line `savedMatches.filter(favorites.isFavorite)` selects the cards whose IDs are saved.
6. **Remove** uses `setFavorite(match, false)` to remove only the ID from the browser list. The match stays in History. Turning off the switch hides the feature and keeps the list.

## Dry run for deleting match 25

1. The `delete_match` switch in [features.yaml](backend/features.yaml) controls the button and the API.
2. Click **Delete** at the top right of the card. `event.stopPropagation()` keeps the card from opening the summary. Cancel stops here.
3. After confirmation, [api.js](src/services/api.js) sends `DELETE /api/matches/25`. The router receives `match_id = 25`.
4. `delete_results` uses that ID to delete the occurrences for events in match 25, then the events, plays and match. The players and teams stay in the database.
5. `db.begin()` keeps these steps together. If any step fails, SQL rolls back all the steps. On success, the server returns 204 and `removeCard` filters the deleted card out of the list.
6. A combined card uses `DELETE /api/batches/{batch_id}` instead. Python looks up the included clips and deletes their saved results in one transaction.

## How the player dropdown works

1. Open **Home → Player photos**. The `player_reference_images` switch controls this page.
2. When the form opens, `useEffect` calls `fetchRoster()` in [api.js](src/services/api.js). This sends `GET /api/players/roster`.
3. Python joins `players` and `teams` on `team_id`. Each row has the player ID, name, shirt number and team. No match history is required.
4. Suppose a player has ID 42 and wears shirt 7. `players.map()` creates an option showing the team, #7 and the name. Its value is 42.
5. Choosing the option runs `choosePlayer`. It saves `"42"` in `playerId` and clears the old gallery.
6. **Load reference images** runs `showPhotos`, which calls `updateGallery('load')`. It uses `fetchPlayerPhotos("42")` to request `GET /api/players/42/reference-images`. React displays the returned gallery.

## Dry run for match 25

Open History. After the first render, `useEffect` calls `loadMatches()`. [api.js](src/services/api.js) requests `GET /api/history`, then loads the details for each card. `setSavedMatches(data || [])` stores the list. React draws the screen again. In `matches.map(renderMatch)`, the argument `match` is one whole record. `key` helps React keep track of the card when the list changes. The click handler decides what to open.

1. Clicking a single match in History calls `openMatch(match)`. The card is an object. Its `match.matchId` is `25`.
2. `navigate` opens the summary page and passes `{ matchId: 25 }` in the navigation state.
3. `MatchSummaryScreen.jsx` reads that value from `location.state` and calls `fetchMatchSummary(25)`.
4. `api.js` sends `GET /api/matches/25`. FastAPI matches `/api/matches/{match_id}` and calls `get_match_summary` with `match_id = 25`.
5. Python sets `parameters = {"match_id": 25}`. SQLAlchemy supplies the value for `:match_id` in each query.
6. `result.mappings()` lets the loop read each column by name. For example, `event["event_type"]` becomes `eventType` in the reply.
7. The shared `request` function reads the JSON reply. `setMatchData(data)` saves it in React. React draws the score, videos and event details.

A multi-video match carries its batch ID in the page URL. The backend reads each saved match in playback order and returns one summary.

### Where does the number 25 go in Python?

In [processing.py](backend/backend/routers/processing.py), find `def get_match_summary`. The last number in `/api/matches/25` becomes the Python variable `match_id`. The line `parameters = {"match_id": match_id}` gives SQL the number 25 wherever it sees `:match_id`.

| What you need | Search inside that function |
| --- | --- |
| Date and match details | `match_query` |
| Each team's score | `plays_query` |
| Team names | `teams_query` |
| Who scored, committed a foul or was fouled | `occurrences_query` |
| Player names and shirt numbers | `players_query` |
| Goal or foul, time and video path | `events_query` |

For example, SQL returns `time_seconds`. Python places it in `"timeSec": event["time_seconds"]`. React can then use `event.timeSec`. To display this existing value in another place, start in the React screen. You already have the value in the reply.

### Where does a new video go?

1. The **Start Upload** button calls `startUpload` in [UploadScreen.jsx](src/screens/UploadScreen.jsx). The screen builds the form and passes it to `uploadVideo`.
2. In [api.js](src/services/api.js), `uploadVideo` sends one video to `/api/processing/submit-file` or several to `/api/batches`.
3. [ProcessingScreen.jsx](src/screens/ProcessingScreen.jsx) checks the job or batch ID. Find `submitTeamNames` for a single video or `confirmChunkTeams` for clips.
4. In [processing.py](backend/backend/routers/processing.py), `_process_job` runs the analysis and `_persist_match` saves results. [segments.py](backend/highlights/segments.py) plans the clip windows. [export.py](backend/highlights/export.py) calls `concat_clips` to combine the videos.
5. For several clips, [batches.py](backend/backend/routers/batches.py) builds the reel in `_assemble` and returns the match data through `combined_match`. The same [MatchSummaryScreen.jsx](src/screens/MatchSummaryScreen.jsx) displays either kind of result.

## Show events in Match History

Change `enabled` under `show_history_events` in [features.yaml](backend/features.yaml).
Use `yes` to show the button or `no` to hide it. Save the file and reopen Match History.
`AppLayout` uses `usePageSettings`, which calls `fetchFeatures()` for `GET /api/features`. It passes the switches through `<Outlet>`. The History screen reads them with `useOutletContext()`.
The line `showEventsButton={flags.show_history_events}` passes the answer to each card.

Suppose one match has two goals and one foul.

1. [MatchHistoryLinks](src/components/MatchCard.jsx) opens the list when you click **Show events**. `stopPropagation()` keeps the click from also opening the match summary.
2. [MatchEvents](src/components/MatchCard.jsx) takes only goals and fouls from `match.events`. **All** shows the three events together. The loop puts both goals into `goals` and the foul into `fouls`. It adds all three to `all` in match order.
3. Clicking **Goals** sets `selected` to `"Goals"`. The line `if (selected === 'Goals') results = goals;` picks the two goals.
4. `results.map()` draws one card for each goal. The video comes from that goal’s `clipFileLocation`. Fouls work the same way.

## Search player and team records

Open **Performance** from Home or Match History. Teams open first by default.
Edit `enabled` in [features.yaml](backend/features.yaml), save, then refresh.

| Switch | yes | no |
| --- | --- | --- |
| `team_performance` | Show team records | Hide team records |
| `player_performance` | Show player records | Hide player records |
| `performance_search` | Show search and dropdown | Click a name in the table |
| `performance_include_assisters` | Include saved assists | Only count players who scored or committed a foul in that match |
| `team_performance_chart` | Show the team chart | Keep the team table only |
| `player_performance_chart` | Show the player chart | Keep the player table only |
| `show_teams_initially` | Start with all saved teams | Choose a team first |
| `show_team_chart_initially` | Add the comparison above the team list | Wait for a selected team |
| `show_players_initially` | Start with all eligible saved players | Choose a player first |
| `show_player_chart_initially` | Add the comparison above the player list | Wait for a selected player |
| `player_team_filter` | Select one team or All teams | Keep the original player view |
| `player_full_name_match` | Match complete names across teams automatically | Keep separate IDs and the confirmation checkbox |

### Choose what appears first

| Starting screen | List switch | Initial chart switch |
| --- | --- | --- |
| 1. Search and dropdown only | no | no |
| 2. Table, then a chart when you select a name | yes | no |
| 3. Table and comparison chart | yes | yes |

For option 2 on Player Performance, set `show_players_initially` to `yes`
and leave `show_player_chart_initially` at `no`. Leave `player_performance_chart`
on so you see the match chart after choosing a player. Use the team switches
separately. The comparison needs a visible list. If both search and the list
are off, click **Show all** to open the table.

For teams only, leave `team_performance` on and turn `player_performance` off.
Turning both sheets off hides the Performance button.

For example, Jocelin Ta Bi assisted in matches 6 and 10. With assists off,
he has no qualifying records in those matches. With assists on, his record
shows two assists. The goals still belong to Chemsdine Talbi. The separate
`assister_name` switch controls detection during new uploads.

### Dry run for Ousmane Dembélé

1. Select **Player Performance**. [PerformanceScreen.jsx](src/screens/PerformanceScreen.jsx) calls `fetchAllMatches()` once when Performance opens. Multiple clips saved as one History entry come back as one match.
2. [performance.js](src/services/performance.js) calls `getPerformance(match)` for each match. For a foul, the row with role `fouler` tells us who committed it. For a goal we use `scorer`.
3. `getHistoryRecords()` uses `addMatch()` to group saved events by the full name when both player switches above are on. Otherwise it uses the saved player ID when one is available. Each foul adds one to Dembélé's record and one to France's record.
4. Type `dembele`. `searchName()` makes uppercase and lowercase letters match, removes extra spaces and ignores accents. `filter()` keeps the names that contain the search text.
5. You can also pick **Ousmane Dembele · France** from the dropdown. Its `onChange` calls `chooseRecord()` with the selected ID. The search box fills in his name.
6. `RecordDetails` shows his totals and `record.matches.map()` shows where they came from. Searching for France uses the team list instead.

Each History entry counts once. Repeat uploads can contain the same footage.
A player's list includes only matches where the app recorded that player. Team
totals can include an event whose player is unknown.

### How to filter a player by team

Open **Player Performance**, choose a player and use **Filter by team**.
The dropdown starts at **All teams**. Keep `player_team_filter` on to use it.
The `player_full_name_match` switch chooses how to connect different player IDs.

1. In [performance.js](src/services/performance.js), `readPlayer()` uses `playId` to find the team ID for that match. `findTeam()` looks up the team by that ID or its name.
2. `addMatch(players, key, player, match)` adds the counts to the player's full
   record. With the switch on, `addMatch(record.byTeam, teamKey, player, match)`
   also adds them to that team's record for the same player.
3. In [PerformanceScreen.jsx](src/screens/PerformanceScreen.jsx), the dropdown
   calls `chooseTeam()`. React remembers the team ID in the URL as `playerTeam`.
4. `find()` picks that team from `playerTeams`. The line
   `const displayedRecord = teamRecord || allTeams;` picks the team's record
   if found. Otherwise it uses the full record. The same component displays
   the totals, match chart and history in either case.

For example, if a player scored twice for one team and once for another,
**All teams** shows 3 goals. Choosing the first team shows 2. The app already
has these records, so changing the dropdown sends no new request.

### How full-name matching works

With `player_full_name_match` set to `yes`, selecting Dembélé works like this.

1. [api.js](src/services/api.js) calls `fetchPlayerTeams()`. The route
   [players.py](backend/backend/routers/players.py) joins players to teams by
   `team_id`. A player can have a roster entry before you upload a match.
2. `searchName()` converts both “Ousmane Dembélé” and “Ousmane Dembele” to
   `ousmane dembele`. Only the complete name is used to combine saved records.
3. `teamsForPlayer()` keeps France's saved results and adds Paris Saint-Germain
   from the roster if it has no results yet.
4. Select PSG. An empty `matches` list makes `noRecord` true, so the screen
   shows **No record found**. Choosing **All teams** restores the combined totals.

Different people can share the same full name. Set `player_full_name_match`
to `no` to use the earlier checkbox. When eligible records have different
IDs, teams and matches, check **Include** only if they refer to the same person.
Both modes leave the database unchanged.

### How the goals and fouls chart works

1. In [PerformanceScreen.jsx](src/screens/PerformanceScreen.jsx), `showChart` reads the chart switch for the open sheet. The comparison above the list also needs `showChartInitially`. A selected record only needs `showChart`.
2. `rows={results}` sends the same players or teams you see in the table to [PerformanceChart](src/screens/PerformanceScreen.jsx). Selecting a name sends `rows={record.matches}` instead.
3. The chart sorts a copy by the number of goals plus fouls. This puts the busiest records first without moving the table rows. For a selected name, it keeps the match dates in History order.
4. The `for` loop finds the largest single count. `visible.map()` draws two bars per row. Green shows goals and orange shows fouls.
5. Suppose the largest count is 5. For 3 goals, `Bar` calculates `(3 / 5) * 100 = 60`. React sets the green bar's width to `60%`. The minimum scale is 1 so zero goals and zero fouls give two empty bars.

For an exam task asking for ten rows instead of five, change `const rowLimit = 5` to `const rowLimit = 10` in
[PerformanceChart](src/screens/PerformanceScreen.jsx). No SQL changes or new API calls are needed.

## What runs automatically

- [main.jsx](src/main.jsx) starts React. [App.jsx](src/App.jsx) decides which screen belongs to a URL.
- [app.py](backend/backend/app.py) starts FastAPI and registers the routers. A route runs when its matching request arrives.
- [database.py](backend/backend/database.py) supplies a database session through `get_db`. [models.py](backend/backend/models.py) describes the tables. [schema.py](backend/backend/schema.py) handles supported updates to existing tables. [schemas.py](backend/backend/schemas.py) checks request fields.
- [api.js](src/services/api.js) remembers which upload is running when you leave a screen. File uploads use a separate browser request so the progress bar and cancellation work.

## Practice task

To add a **Show goals** button for the open match, first check whether the screen already has the data. Here it has `matchData.events`. You can filter that list in the screen without another SQL query.

```js
const goals = matchData.events.filter(event => event.eventType === 'goal');
```

If your teacher asks for a **new API**, follow the same three places as the dry run. Add a route in `processing.py`, a named function in `api.js`, and a button handler in the screen. Use SQL parameters for values such as match IDs.
