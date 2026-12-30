# Footy AI code guide

## Start here for your exam

**Use MatchList when you want a list of cards.** It loads the matches and runs the loop for you. To change a button on every card, edit [MatchCard.jsx](src/components/MatchCard.jsx) once.

### Show a list on any screen

In a file under `src/screens`, put this import at the top.

```jsx
import MatchList from '../components/MatchList';
```

Inside the screen's `return (...)`, pick **one** of these lines. Putting two lists on the same screen loads the history twice.

| What you want | JSX to use |
| --- | --- |
| All match cards | `<MatchList />` |
| Only the latest five cards | `<MatchList limit={5} />` |
| The compact cards already on Home | `<MatchList home limit={5} />` |
| The same Home cards with Show events | `<MatchList home limit={5} showEvents />` |
| Only favourites | `<MatchList favoritesOnly />` |
| Full History with its header and stats | `<MatchList page />` |

**Practice task** — Show events on Home. In [HomeScreen.jsx](src/screens/HomeScreen.jsx), find `<MatchList home limit={5} />`. Add `showEvents` before `/>`. The button appears when `show_history_events` is enabled. Remove `showEvents` to go back. The preview still shows up to four events per card.

### Where do matches and match come from?

Imagine the saved list has matches 26 and 25. Follow the data in [MatchList.jsx](src/components/MatchList.jsx).

1. `loadMatches()` calls `fetchAllMatches()` in [api.js](src/services/api.js). It asks for the list and then for each card's details.
2. `setSavedMatches(data || [])` keeps that list in React. `matches` is the list to display after applying favourites and the optional limit.
3. `for (const match of matches)` runs twice. First, `match` holds the entire record for 26. Then it holds the record for 25. Each includes the teams, score and events.
4. In `match={match}`, the word on the left names the input on MatchCard. The value in braces comes from the loop.
5. Inside the card, `<MatchEvents match={match} />` uses that same record. Clicking **Goals** filters the events already in memory. It makes no extra history request.

**To add a button**, open [MatchCard.jsx](src/components/MatchCard.jsx) and find `Add a button beside Show events`. Inside the `history-links` row, try this.

```jsx
<button type="button" onClick={() => alert(match.batchId || match.matchId)}>
  Show ID
</button>
```

Clicking on match 25 shows `25`. A combined match shows its batch ID. The row keeps the click from also opening the summary.

### Exam example – open the teams’ records from a match card

In [MatchCard.jsx](src/components/MatchCard.jsx), find the line just below **Show Highlights**.

```jsx
{/* <PerformanceButton match={match} /> */}
```

To show the links in History and Favorites, replace that line with this one.

```jsx
<PerformanceButton match={match} />
```

1. The loop in [MatchList.jsx](src/components/MatchList.jsx) hands one whole match to each card. That record already includes `match.teams`. This works for a single upload and a group of clips.
2. If `team_performance` is enabled, the button reads the teams. For Argentina against France the card can show **Argentina performance** and **France performance**. With that flag off, it shows neither link.
3. Suppose the match ID is 25 and France’s team ID is 39. The optional link opens `/performance` and sends `state={{ teamId: id }}`. The address stays the same for every team.
4. [PerformanceScreen.jsx](src/screens/PerformanceScreen.jsx) uses that ID once when it loads the records. A team button inside Performance already has the whole record, so it calls `chooseRecord(item)` directly.

**On another screen** under `src/screens`, add the import below. Inside the return, use the same button line wherever you already have one match. If your variable is called `matchData`, write `match={matchData}`.

```jsx
import { PerformanceButton } from '../components/MatchCard';
```

For a general link that opens the Performance page without choosing a team, use `<PerformanceButton />`. It follows the existing team and player performance switches.

### Reuse a smaller part

These examples use data already available at the indicated spot. From a screen, import a component by name, for example `import Scoreboard from '../components/Scoreboard';`. Inside `src/components`, use `'./Scoreboard'`. Keep the existing feature checks around each component.

| Which part | What to write | Where to find its input |
| --- | --- | --- |
| [Score on a card](src/components/MatchCard.jsx) | `<CardScore match={match} />` | One match. Import `{ CardScore }` from the same file as PerformanceButton. Add `home` for the compact version. |
| [Event filters and clips](src/components/MatchEvents.jsx) | `<MatchEvents match={match} />` | One record in MatchCard |
| [Who was fouled](src/components/MatchEvents.jsx) | `<FouledPlayer player={details?.fouledPlayer} />` | Import `{ FouledPlayer }` and use the result of `goalOrFoulDetails`. |
| [Total goals and fouls](src/components/MatchTotals.jsx) | `<MatchTotals matches={matches} />` | The visible list in MatchList. Uncomment the example above the stats bar to practise. |
| [Teams and score](src/components/Scoreboard.jsx) | `<Scoreboard match={matchData} />` | The loaded match in MatchSummaryScreen |
| [Highlights and captions](src/components/MatchHighlights.jsx) | `<MatchHighlights match={matchData} team={team} />` | That same match and the selected team |
| [Written summary](src/components/WrittenSummary.jsx) | `<WrittenSummary match={matchData} batchId={batchId} team={team} />` | Inside the existing `showWrittenSummary` check |
| [Pass totals and players](src/components/PassDetails.jsx) | `<PassDetails match={matchData} team={team} />` | The match with its saved events and the selected team |
| [Performance chart](src/components/PerformanceChart.jsx) | `<PerformanceChart data={record.matches} />` | The selected player or team in PerformanceScreen |

`MatchTotals` counts the records you give it. For example, two matches with three goals each give six goals. The visible stats bar uses `statsBar` and counts all visible events, including any saved passes.

For an unknown button, press **Ctrl+Shift+F** in VS Code and search for its text. Read the function beside `onClick` or `onSubmit`. For a page, look in [App.jsx](src/App.jsx). For a request, find its URL in [api.js](src/services/api.js), then search for the path in the [Python routers](backend/backend/routers).

## Where do I edit a feature?

| Exam task | Start here | What to change |
| --- | --- | --- |
| Change a label or button | The screen in [src/screens](src/screens) | Search for the text. The function next to `onClick` runs when you click. |
| Add a field to an upload | [UploadScreen.jsx](src/screens/UploadScreen.jsx) | Find `startUpload`. Add the input and its `form.append` line here. |
| Change the URL or method | [api.js](src/services/api.js) | Find the function the screen calls. Look for `request(path, method)` or `postJson(path, fields)`. For upload progress, see `sendVideoForm`. |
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
export function signIn(credentials) {
  return postJson('/api/users/login', credentials);
}
```

`credentials` holds the email and password. `postJson` turns the fields into JSON text with `JSON.stringify` and chooses `POST`. `request` uses the browser’s `fetch` to send it. `readResponse` reads the reply with `response.json()` and reports errors. To read History, `fetchAllMatches` calls `fetchHistory`, which uses `request('/api/history', 'GET')`.

## Switch between guest mode and sign-in

Open [features.yaml](backend/features.yaml) and find `authentication`. Change only the line below it, save, and refresh the app.

| Setting | After Splash | Account buttons | History |
| --- | --- | --- | --- |
| `enabled: no` | Home | No Sign In, Sign Up or Logout | All saved matches |
| `enabled: yes` | Sign In | Sign Up and Logout work as before | All saved matches |

[App.jsx](src/App.jsx) loads the switches. [SplashScreen.jsx](src/screens/SplashScreen.jsx) decides which page to open. [api.js](src/services/api.js) sends `GET /api/history` without a user ID in both modes. For example, if users 2 and 7 upload one match each, both users and a guest can see both matches. A signed-in upload can still record its owner.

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

1. In [HomeScreen.jsx](src/screens/HomeScreen.jsx), `flags.home_highlights` and `hasHighlights` decide whether to add the button to `actions`. Clicking it opens `/highlights`.
2. In [Highlights.jsx](src/screens/Highlights.jsx), `chips` holds the visible button names. `chips[0]` is the first available choice.
3. In [api.js](src/services/api.js), `fetchHomeHighlights()` loads the saved matches once. A goal video goes into both `groups.All` and `groups.Goals`. A full reel goes only into `groups['Master Highlights']`.
4. Click **Goals**. React calls `setSelected('Goals')`. Now `groups[selected]` means `groups.Goals`. The page runs `videos.map(renderVideo)` to show each goal.

Each combined match contributes at most one master reel. A match with only individual clips still appears in its event filters.

## Filter the whole Match Summary by team

Open [features.yaml](backend/features.yaml), change the switches, save and refresh the match.

| `summary_team_filter` | `summary_team_chips` | Where to click |
| --- | --- | --- |
| yes | yes | The chips at the top right of the green Match Summary card. The scoreboard stays fixed. |
| yes | no | The team names and shields on the scoreboard. |
| no | either | No filter buttons. Both teams' results appear. |

1. In [MatchSummaryScreen.jsx](src/screens/MatchSummaryScreen.jsx), find `filterNames.map`. Clicking Argentina calls `setSelectedTeam('Argentina')`. When the chips are hidden, [Scoreboard.jsx](src/components/Scoreboard.jsx) uses that same function for its team buttons. Changing teams starts each reel at its first video.
2. In [eventVisibility.js](src/services/eventVisibility.js), `eventsForTeam` keeps Argentina's events. A foul belongs to the team that committed it. For the saved Argentina–France example, Messi's goal and Otamendi's foul remain.
3. The page counts those events and plays their clips in order. The score still shows both teams. The pass list follows the same selection.
4. **Generate written summary** sends `?team=Argentina` through [api.js](src/services/api.js). In [written_summary.py](backend/backend/written_summary.py), `for_team` keeps that team's events before Gemma sees them.

Clicking **All Teams** sets the name to `''`. No saved rows or videos change.

## Save and regenerate a written summary

In [features.yaml](backend/features.yaml), set `save_written_summary` to `enabled: yes` and refresh the app. To follow the code, start with match 25 and **All Teams**.

1. [WrittenSummary.jsx](src/components/WrittenSummary.jsx) calls `fetchSavedWrittenSummary` in [api.js](src/services/api.js). It sends `GET /api/matches/25/written-summary`. A saved paragraph appears immediately, even with Ollama closed.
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
2. In the same file, `getPassDetails` calls `eventPlayer` for the passer and receiver of event 41. Their `label` values are **#11 Alex** and **#7**.
3. In [PassDetails.jsx](src/components/PassDetails.jsx), `PassPair` shows **#11 Alex → #7** under France. With no name or number the label is **Unknown**.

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

1. [MatchHighlights.jsx](src/components/MatchHighlights.jsx) calls `getGoalBuildUp(event, match)` for the goal. It supplies the full match, even if the team pass list is hidden.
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

1. [MatchHighlights.jsx](src/components/MatchHighlights.jsx) calls `renderEvent` for this goal. If `flags.show_assister_on_goal` is on, it calls `getGoalAssister`.
2. [eventVisibility.js](src/services/eventVisibility.js) checks the rows in `match.occurBy`. It needs both `eventId === 9` and `role === 'assister'`. This skips the scorer and any assists from other goals.
3. The screen adds **Assisted by #37 Jocelin Ta Bi** below the goal. With only a name, it shows that name. With no known name, it skips the line.

A saved match can show an existing assist immediately. If the original analysis saved no assist, you need to analyse the video again to try to identify one.

## Find the line to change

In VS Code, press **Ctrl+Shift+F** and search for `Edit here`. Set **Files to include** to `src` to see the main editing points. You can also press **Ctrl+P** and type a file name, then **Ctrl+F** and type the search text below.

**Try one small change first.** Open [HomeScreen.jsx](src/screens/HomeScreen.jsx). Find `<MatchList home limit={5} />`. Change `5` to `3` and save. If you have at least four saved matches, Home now shows three. **See All** still opens the complete list. Change it back to `5` to restore the original display.

| If your task is to change… | Open | Search for |
| --- | --- | --- |
| How long the welcome screen stays open | [SplashScreen.jsx](src/screens/SplashScreen.jsx) | `splashDurationMs` · 3000 means 3 seconds |
| Login or registration | [AuthScreen.jsx](src/screens/AuthScreen.jsx) | `handleSubmit`, then `await signIn` or `await signUp` |
| A button in the bottom bar | [App.jsx](src/App.jsx) | Find `const tabs`. Each entry has a label, a path and an icon. Its path must match a `<Route>`. |
| A button on Home | [HomeScreen.jsx](src/screens/HomeScreen.jsx) | Find `const actions`. The next two `if` statements add optional buttons. |
| Number of events shown on each Home card | [MatchCard.jsx](src/components/MatchCard.jsx) | `eventsPerCard` |
| What clicking a History card opens | [MatchCard.jsx](src/components/MatchCard.jsx) | `navigate(summaryPage` |
| A button below every score in History | [MatchCard.jsx](src/components/MatchCard.jsx) | `Add a button beside Show events` |
| The Goals and Fouls buttons | [MatchEvents.jsx](src/components/MatchEvents.jsx) | Search for `history-filters` for the layout and [getHistoryEvents](src/services/eventVisibility.js) for the rule. |
| How the star and Delete buttons look | [MatchCard.jsx](src/components/MatchCard.jsx) | `className="favorite-match"` or `className="delete-match"` |
| What those buttons do | [MatchCard.jsx](src/components/MatchCard.jsx) | `toggleFavorite` or `handleDelete` |
| Form limits for video count or size | [UploadScreen.jsx](src/screens/UploadScreen.jsx) | `MAX_VIDEOS` and `MAX_GB_PER_VIDEO` |
| How often progress is checked | [ProcessingScreen.jsx](src/screens/ProcessingScreen.jsx) | `JOB_CHECK_MS` for one video or `BATCH_CHECK_MS` for several. This changes how often the page asks for progress. Detection speed stays the same. |
| The written paragraph or its buttons | [WrittenSummary.jsx](src/components/WrittenSummary.jsx) | `className="written-match-summary"` draws the text and buttons. `loadParagraph` reads saved text and `generateSummary` requests a new one. |
| How each reel plays the next clip | [MatchHighlights.jsx](src/components/MatchHighlights.jsx) | Search for `onEnded` on a `<video>`. `playNext` advances only that reel. |
| Highlights from Home or a single match | [Highlights.jsx](src/screens/Highlights.jsx) | `loadVideos` requests all groups. `loadHighlights` requests one match. |
| The caption below a highlight | [MatchHighlights.jsx](src/components/MatchHighlights.jsx) | `clip.events.map(renderEvent)` |
| The shirt number next to a name | [eventVisibility.js](src/services/eventVisibility.js) | `function playerLabel` |
| The number of matches shown before **Show all** | [PerformanceChart.jsx](src/components/PerformanceChart.jsx) | `rows.length > 5` and `rows.slice(0, 5)` |
| Which events count in performance totals | [performance.js](src/services/performance.js) | `function getPerformance` |
| The address for a request | [api.js](src/services/api.js) | Search for the function the screen calls, such as `fetchMatchSummary` |
| A feature switch | [features.yaml](backend/features.yaml) | Find the feature name and its `enabled` value. Save and refresh the page. |

The upload form and server both check limits. The server uses `MAX_CHUNKS` in [batches.py](backend/backend/routers/batches.py) and `MAX_UPLOAD_BYTES` in [processing.py](backend/backend/routers/processing.py). Raising only a form limit cannot raise a server limit.

For a shorter view in VS Code, collapse the **Styles** section using the arrow beside `#region Styles`. This hides the long style definitions in the editor. The running app stays the same.

## Study one feature at a time

Start at [main.jsx](src/main.jsx). It draws `App`. In [App.jsx](src/App.jsx), find the URL in a `Route`. The name after `element` tells you which screen opens. Press **Ctrl+P** in VS Code and type the file name. Within the file, press **Ctrl+F** and search for the function below.

| Step | Open this file | What to follow |
| --- | --- | --- |
| 1. Start | [SplashScreen.jsx](src/screens/SplashScreen.jsx) | Follow the timer and the next page. |
| 2. Sign in or register | [AuthScreen.jsx](src/screens/AuthScreen.jsx) | Both pages use `AuthScreen`. In `handleSubmit`, `isSignUp` decides which API to call. |
| 3. Home | [HomeScreen.jsx](src/screens/HomeScreen.jsx) | `<MatchList home limit={5} />` shows up to five recent cards. |
| 4. History | [MatchHistoryScreen.jsx](src/screens/MatchHistoryScreen.jsx) | Open [MatchList.jsx](src/components/MatchList.jsx). `loadMatches` gets the data. `cards.push` adds one card at a time. |
| 5. Shared card buttons | [MatchCard.jsx](src/components/MatchCard.jsx) | Find `toggleFavorite` or `handleDelete`. [favorites.js](src/services/favorites.js) handles browser and database favorites. |
| 6. Upload | [UploadScreen.jsx](src/screens/UploadScreen.jsx) | Find `startUpload` to edit the form. [api.js](src/services/api.js) remembers the upload across pages. |
| 7. Processing | [ProcessingScreen.jsx](src/screens/ProcessingScreen.jsx) | Read `ProcessingScreen` for one video or `BatchAnalysis` and `renderChunk` for multiple clips. |
| 8. Summary | [MatchSummaryScreen.jsx](src/screens/MatchSummaryScreen.jsx) | `loadSummary` gets one result. Follow `matchData` into Scoreboard, PassDetails, WrittenSummary and MatchHighlights. |
| 9. Highlights | [Highlights.jsx](src/screens/Highlights.jsx) | `navigate('/expanded'` sends a selected match clip to `ExpandedHighlightView`. |
| 10. Performance | [PerformanceScreen.jsx](src/screens/PerformanceScreen.jsx) | Follow `chooseRecord`, `togglePick` and `setTeamFilter`. [performance.js](src/services/performance.js) calculates the totals. |
| 11. Player photos | [PlayerPhotos.jsx](src/screens/PlayerPhotos.jsx) | Follow `choosePlayer`, then `showPhotos`, `uploadPhotos` or `removePhoto`. |

### Where do I change the appearance?

For `className="record-controls"`, search [PerformanceScreen.jsx](src/screens/PerformanceScreen.jsx) for `.record-controls` under `#region Styles`. For `style={styles.card}`, search the same screen for `card:`. [MatchCard.jsx](src/components/MatchCard.jsx) holds shared card styles. See [global.css](src/global.css) for app-wide rules and [theme.js](src/theme.js) for common colors and fonts.

### What happens when I sign in?

1. Each input saves its value in React. Pressing **Sign In** runs `handleSubmit` in [AuthScreen.jsx](src/screens/AuthScreen.jsx).
2. `handleSubmit` calls `signIn({ Email: email, Password: password })`. In [api.js](src/services/api.js), `signIn` sends these values to `POST /api/users/login` using `JSON.stringify`.
3. FastAPI checks the fields against `LoginRequest` before running `login` in [users.py](backend/backend/routers/users.py).
4. `response.json()` reads the reply. On success, React saves the returned account in the browser and opens `/home`. On failure the form shows an error.

## Opening a screen

In [MatchList.jsx](src/components/MatchList.jsx), `useNavigate()`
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

To change the destination of a card, find `let summaryPage = '/summary'` in [MatchCard.jsx](src/components/MatchCard.jsx).
**View full summary** uses that destination too. On the Desktop app, **Show Highlights** sends `match.matchId` and `match.batchId` through `state` to [Highlights.jsx](src/screens/Highlights.jsx). An older `?batch=` link also works.

## Where to look

| Task | React screen or component | Function in api.js | Python file and function |
| --- | --- | --- | --- |
| Sign in | [AuthScreen](src/screens/AuthScreen.jsx) | `signIn` | [users.py](backend/backend/routers/users.py) → `login` |
| Create an account | [AuthScreen](src/screens/AuthScreen.jsx) | `signUp` | [users.py](backend/backend/routers/users.py) → `register` |
| Show history | [MatchList.jsx](src/components/MatchList.jsx) | `fetchAllMatches` | [processing.py](backend/backend/routers/processing.py) → `match_history` |
| Browser favorites | [toggleFavorite](src/components/MatchCard.jsx) | [useFavorites](src/services/favorites.js) → `setFavorite` | [favorites.js](src/services/favorites.js) saves IDs in the browser |
| Database favorites | [toggleFavorite](src/components/MatchCard.jsx) | [useDatabaseFavorites](src/services/favorites.js) → [api.js](src/services/api.js) | [favorites.py](backend/backend/routers/favorites.py) uses SQL |
| Delete a saved match | [handleDelete](src/components/MatchCard.jsx) | `deleteMatch` | [history.py](backend/backend/routers/history.py) → `delete_match` or `delete_batch` |
| Open one match | [MatchSummaryScreen](src/screens/MatchSummaryScreen.jsx) | `fetchMatchSummary` | [processing.py](backend/backend/routers/processing.py) → `get_match_summary` |
| Open a multi-video match | [MatchSummaryScreen](src/screens/MatchSummaryScreen.jsx) | `fetchBatchMatchSummary` | [batches.py](backend/backend/routers/batches.py) → `combined_match` |
| Upload videos | [UploadScreen](src/screens/UploadScreen.jsx) | `uploadVideo` | [processing.py](backend/backend/routers/processing.py) → `submit_file` or [batches.py](backend/backend/routers/batches.py) → `submit_batch` |
| Show the team list | [ProcessingScreen](src/screens/ProcessingScreen.jsx) | `fetchTeams` | [teams.py](backend/backend/routers/teams.py) → `list_teams` |
| Confirm the kits | [ProcessingScreen](src/screens/ProcessingScreen.jsx) | `confirmTeams` | [processing.py](backend/backend/routers/processing.py) → `confirm_teams` |
| Show progress and results | [ProcessingScreen](src/screens/ProcessingScreen.jsx) | `getJobStatus`, `getJobResult` | [processing.py](backend/backend/routers/processing.py) → `job_status`, `job_result` |
| Manage multiple clips | [BatchAnalysis](src/screens/ProcessingScreen.jsx) | `getBatchStatus`, `updateChunk` | [batches.py](backend/backend/routers/batches.py) → `batch_status`, `confirm_chunk`, `retry_chunk`, `exclude_chunk` |
| Play goals or fouls | [MatchHighlights.jsx](src/components/MatchHighlights.jsx) | `getEventVideos` uses the match data already loaded | [export.py](backend/highlights/export.py) → `export_highlights` creates files |
| Write a recap | [generateSummary](src/components/WrittenSummary.jsx) | `fetchWrittenSummary` | [processing.py](backend/backend/routers/processing.py) → `write_match_summary` or [batches.py](backend/backend/routers/batches.py) → `write_batch_summary` |
| Choose a player for photos | [PlayerPhotos](src/screens/PlayerPhotos.jsx) | `fetchRoster` | [players.py](backend/backend/routers/players.py) → `list_photo_players` |
| Manage photos | [PlayerPhotos](src/screens/PlayerPhotos.jsx) | `fetchPlayerPhotos`, `uploadPlayerPhotos`, `deletePlayerPhoto` | [players.py](backend/backend/routers/players.py) |
| Check feature switches | [AppLayout](src/App.jsx) | `fetchFeatures` | [features.py](backend/backend/routers/features.py) → `list_features` reads [features.yaml](backend/features.yaml) |

## Dry run for saving match 25 in the database

1. Set `authentication` and `favorite_matches_backend` to yes in [features.yaml](backend/features.yaml) and refresh. [useFavorites](src/services/favorites.js) chooses SQL for the signed-in account.
2. Sign in as user 2. [users.py](backend/backend/routers/users.py) checks the password and gives the browser a random login token. [favorite_sessions.py](backend/backend/favorite_sessions.py) uses that token to look up user 2 for each request.
3. Click **Favorite** on match 25. [toggleFavorite](src/components/MatchCard.jsx) calls `setFavorite(match, true)`. The code turns match 25 into `"match:25"`. A combined match has one ID such as `"batch:abc"`.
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
2. Press **Favorite**. [toggleFavorite](src/components/MatchCard.jsx) calls `event.stopPropagation()` so the match summary stays closed.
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
6. **Load reference images** runs `showPhotos`. It calls `fetchPlayerPhotos("42")` for `GET /api/players/42/reference-images`. The **Upload reference images** and **Remove** buttons run `uploadPhotos` and `removePhoto`.

## Dry run for match 25

Open **Predictions**. In [MatchList.jsx](src/components/MatchList.jsx), `loadMatches()` calls `fetchAllMatches()` in [api.js](src/services/api.js).

- `GET /api/history` loads the list. In [processing.py](backend/backend/routers/processing.py), `_saved_match_rows` reads `matches`. The SQL expression `match_id AS matchId` gives React the field `matchId`. The `match_history` route groups clips from one batch into a single card.
- `loadMatchCard` loads details once per card. Two single-video matches, 25 and 26, need three match requests in total. The first gets the list, and the other two read `/api/matches/25` and `/api/matches/26`. Settings and database Favorites load separately.
- For matches 25 and 26, `cardRequests` holds two requests in progress. `await Promise.all(cardRequests)` waits for both. Even if 26 finishes first, the first card still belongs to 25. `skipDeleted: true` lets History skip a match deleted while the page was loading.
- `setSavedMatches(data || [])` saves the list in React. In the loop, `cards.push(...)` adds one card and `key={match.batchId || match.matchId || match.M_id}` lets React identify it. The page displays the list with `{cards}`.

1. For match 25 in Predictions, `summaryPage` is `'/summary'` and `summaryData` is `{ matchId: 25, fromFavorites: false }`.
2. Here `cardState` holds `summaryData`. Clicking the card runs `navigate(summaryPage, { state: cardState })`.
3. `MatchSummaryScreen.jsx` reads that value from `location.state` and calls `fetchMatchSummary(25)`.
4. `api.js` sends `GET /api/matches/25`. FastAPI matches `/api/matches/{match_id}` and calls `get_match_summary` with `match_id = 25`.
5. Python sets `parameters = {"match_id": 25}`. SQLAlchemy supplies the value for `:match_id` in each query.
6. `result.mappings()` lets the loop read each column by name. For example, `event["event_type"]` becomes `eventType` in the reply.
7. `readResponse(response)` reads the JSON reply in [api.js](src/services/api.js). `setResult(data)` saves it in React. The summary displays the score, videos and events.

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
In [App.jsx](src/App.jsx), `AppLayout` runs `loadSwitches()` to call `fetchFeatures()` for `GET /api/features`. It passes the switches through `<Outlet>`. History reads them with `useOutletContext()`.
In [MatchEvents.jsx](src/components/MatchEvents.jsx), `flags.show_history_events` controls the button and its event list.

Suppose one match has two goals and one foul.

1. Click **Show events** on match 25. `setSelected('All')` opens its list. The button row uses `stopPropagation()` so the card stays on History.
2. `getHistoryEvents(match)` makes three lists. `groups.All` holds all three events in match order. `groups.Goals` holds two goals and `groups.Fouls` holds one foul.
3. Click **Goals**. `changeFilter('Goals')` saves `'Goals'` in `selected`. React draws the card again. Now `results = groups[selected]` means `results = groups.Goals`. Each card remembers its own choice.
4. `results.map(renderEvent)` runs `renderEvent` twice, once for each goal. Each call returns one `<article>` with the player, team and video from `event.clipFileLocation`.
5. **Hide events** clears the filter for match 25. Opening it again starts on **All**.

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

### Where the four Performance views get their data

1. `fetchAllMatches()` gets the saved matches. `getHistoryRecords()` groups them into records for teams and players. `setRecords(totals)` keeps both lists in React.
2. **Team breakdown** uses `records.teams`. When the loop reaches France, `item` is France’s complete record. The button runs `chooseRecord(item)`, which calls `setSelected(item)`. On the next render, `record` is France. Its graph receives `record.matches`.
3. **Player breakdown** uses the same button and function with `records.players`. A player can also have a team filter.
4. **Team comparison** and **Player comparison** use `picked`, a list of whole records. `togglePick(item)` adds or removes one record. The graph and table both use `tableRows`. Switching back to breakdown keeps the selected record.
5. The address stays at `/performance`. To restore the view on Refresh or Back, the browser remembers the choices for that page. The screen uses fresh results when it reopens. Selecting a name reuses the loaded history. A saved written summary can still have its own request.

### Dry run for Ousmane Dembélé

1. Select **Player Performance**. [PerformanceScreen.jsx](src/screens/PerformanceScreen.jsx) calls `fetchAllMatches()` once when Performance opens. Multiple clips saved as one History entry come back as one match.
2. [performance.js](src/services/performance.js) calls `getPerformance(match)` for each match. For a foul, the row with role `fouler` tells us who committed it. For a goal we use `scorer`.
3. `getHistoryRecords()` uses `addMatch()` to group saved events by the full name when both `player_team_filter` and `player_full_name_match` are on. Otherwise it uses the saved player ID when one is available. Each foul adds one to Dembélé's record and one to France's record.
4. Type `dembele`. `searchName()` makes uppercase and lowercase letters match, removes extra spaces and ignores accents. `filter()` keeps the names that contain the search text.
5. Pick **Ousmane Dembele · France** from the dropdown. The button’s `onClick` sends the player record to `chooseRecord(item)`, and the search box shows his name.
6. The totals appear in `record-heading`. The graph and the **Show match table** button use `record.matches`. To search for France, switch to **Team Performance**.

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
3. In [PerformanceScreen.jsx](src/screens/PerformanceScreen.jsx), the team dropdown calls `setTeamFilter(event.target.value)`. The browser gives React the selected team ID as text. **All teams** gives it an empty string.
4. `playerTeams.find(...)` looks for the selected team. If found, `record = teamRecord` shows just that team’s matches. Otherwise the screen keeps the full player record.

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

1. In [PerformanceScreen.jsx](src/screens/PerformanceScreen.jsx), `showChart` reads the chart switch for the open sheet. The initial overview also checks `showChartInitially`. The line and bar switches control which graph types are available.
2. Match breakdown passes `data={record.matches}`. Comparison passes `data={tableRows}`. In [PerformanceChart.jsx](src/components/PerformanceChart.jsx), `visible.map()` adds a position and a label so matches against the same team stay separate.
3. Recharts uses `dataKey="goals"` for green and `dataKey="fouls"` for orange. The graph buttons change `mode` and keep the same records.

For an exam task asking for ten matches instead of five, change both `rows.length > 5` and `rows.slice(0, 5)` in [PerformanceChart.jsx](src/components/PerformanceChart.jsx).

## What runs automatically

- [main.jsx](src/main.jsx) starts React. [App.jsx](src/App.jsx) decides which screen belongs to a URL.
- [app.py](backend/backend/app.py) starts FastAPI and registers the routers. A route runs when its matching request arrives.
- [database.py](backend/backend/database.py) supplies a database session through `get_db`. [models.py](backend/backend/models.py) describes the tables. [schema.py](backend/backend/schema.py) handles supported updates to existing tables. [schemas.py](backend/backend/schemas.py) checks request fields.
- [api.js](src/services/api.js) remembers which upload is running when you leave a screen. File uploads use a separate browser request so the progress bar and cancellation work.

## Practice task

To add a **Show goals** button for the open match, first check whether the screen already has the data. Here it has `matchData.events`. You can filter that list in the screen without another SQL query.

```js
const goalEvents = (matchData.events || []).filter(event => event.eventType === 'goal');
```

If your teacher asks for a **new API**, follow the same three places as the dry run. Add a route in `processing.py`, a named function in `api.js`, and a button handler in the screen. Use SQL parameters for values such as match IDs.
