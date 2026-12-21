import { goalOrFoulDetails, isEventVisible, highlightForScreen } from './eventVisibility.js';

// Look up the function your screen calls. Each request shows the method and the Python route.
// GET reads, POST sends data, PUT adds a favorite and DELETE removes something.
const hostname = typeof window === 'undefined' ? 'localhost' : window.location.hostname;
const server = import.meta.env?.VITE_API_BASE_URL || 'http://' + hostname + ':8001';
const API_BASE = server.endsWith('/') ? server.slice(0, -1) : server;

// #region Sign In, Sign Up and Favorites
// Accounts — routers/users.py
export function signIn(credentials) {
  return request('POST', '/api/users/login', { data: credentials });
}

export function signUp(user) {
  return request('POST', '/api/users/register', { data: user });
}

export function signOut(token) {
  return request('POST', '/api/users/logout', { token });
}

// The server chooses the guest list when sign-in is off. Only personal lists need a token.
export function fetchFavorites(token, signal) {
  return request('GET', '/api/favorites', { token, signal });
}

export function addFavorite(cardId, token) {
  return request('PUT', '/api/favorites/' + encodeURIComponent(cardId), { token });
}

export function removeFavorite(cardId, token) {
  return request('DELETE', '/api/favorites/' + encodeURIComponent(cardId), { token });
}
// #endregion

// #region Teams, feature flags and player photos — teams.py, features.py and players.py
export function fetchTeams(signal) {
  return request('GET', '/api/teams', { signal });
}

export function fetchPlayerTeams() {
  return request('GET', '/api/players/roster-teams');
}

export function fetchFeatures(signal) {
  return request('GET', '/api/features', { signal });
}

export function fetchRoster(signal) {
  return request('GET', '/api/players/roster', { signal });
}

function playerPhotosPath(playerId) {
  return '/api/players/' + encodeURIComponent(playerId) + '/reference-images';
}

export function fetchPlayerPhotos(playerId) {
  return request('GET', playerPhotosPath(playerId));
}

export function uploadPlayerPhotos(playerId, form) {
  return request('POST', playerPhotosPath(playerId), { form });
}

export function deletePlayerPhoto(playerId, photoId) {
  const path = playerPhotosPath(playerId) + '/' + encodeURIComponent(photoId);
  return request('DELETE', path);
}
// #endregion

// #region Processing and team confirmation
// Video analysis — routers/processing.py
export function getJobStatus(jobId, signal) {
  return request('GET', '/api/processing/status/' + encodeURIComponent(jobId), { signal });
}

export function confirmTeams(jobId, names) {
  const path = '/api/processing/confirm-teams/' + encodeURIComponent(jobId);
  return request('POST', path, { data: names });
}

export async function getJobResult(jobId, signal) {
  const data = await request('GET', '/api/processing/result/' + encodeURIComponent(jobId), { signal });
  if (!data.result) throw new Error('The backend returned no analysis result.');
  return data.result;
}

// Multiple videos — routers/batches.py
function batchPath(batchId) {
  return '/api/batches/' + encodeURIComponent(batchId);
}

export function getBatchStatus(batchId, signal) {
  return request('GET', batchPath(batchId), { signal });
}

export function updateChunk(batchId, chunkId, action, data) {
  const path = batchPath(batchId) + '/chunks/' + encodeURIComponent(chunkId) + '/' + action;
  return request('POST', path, { data });
}

export function retryBatchHighlight(batchId) {
  return request('POST', batchPath(batchId) + '/retry-highlight');
}

export function fetchBatchMatchSummary(batchId, signal) {
  return request('GET', batchPath(batchId) + '/match', { signal });
}
// #endregion

// #region Match Summary and deletion
// Saved matches and summaries in routers/processing.py. Deletion uses routers/history.py.
function matchPath(matchId) {
  return '/api/matches/' + encodeURIComponent(matchId);
}

export function deleteMatch(match) {
  if (match.batchId) {
    return request('DELETE', batchPath(match.batchId));
  }
  const id = match.matchId || match.M_id;
  if (!id) throw new Error('This card has no match ID.');
  return request('DELETE', matchPath(id));
}

export async function fetchMatchSummary(matchId) {
  try {
    return await request('GET', matchPath(matchId));
  } catch {
    // A freshly completed upload can still display its live result.
    return null;
  }
}

function writtenSummaryPath(matchId, batchId, team) {
  const match = batchId ? batchPath(batchId) : matchPath(matchId);
  let path = match + '/written-summary';
  if (team) path += '?team=' + encodeURIComponent(team);
  return path;
}

// GET reads the saved paragraph. POST asks Gemma to write a new one.
export function fetchSavedWrittenSummary(matchId, batchId, signal, team = '') {
  return request('GET', writtenSummaryPath(matchId, batchId, team), { signal });
}

export function fetchWrittenSummary(matchId, batchId, signal, team = '') {
  return request('POST', writtenSummaryPath(matchId, batchId, team), { signal });
}
// #endregion

// #region Home and Match History
// History is shared. Both guests and signed-in users request the same list without user_id.
export async function fetchAllMatches() {
  const matches = await request('GET', '/api/history');
  // Start all requests together. Promise.all keeps them in history order.
  const requests = matches.map(loadHistoryCard);
  const cards = await Promise.all(requests);
  return cards.filter(card => card !== null);
}

// Another tab can delete a match while History is loading.
async function loadHistoryCard(match) {
  try {
    return await loadMatchCard(match);
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

export async function fetchLatestMatch() {
  const matches = await request('GET', '/api/history');
  if (matches.length === 0) return null;
  return loadMatchCard(matches[0]);
}

// Turn one saved match or batch into one card for Home, History and Performance.
async function loadMatchCard(match) {
  let summary;
  if (match.batchId) {
    summary = await fetchBatchMatchSummary(match.batchId);
  } else {
    summary = await request('GET', matchPath(match.matchId));
  }
  // Match each score to the correct team, even if SQL returns a different order.
  const scores = [];
  const plays = summary.play || [];
  for (const team of summary.teams || []) {
    const score = plays.find(row => row.teamId === team.teamId);
    if (score) scores.push(score);
  }

  const events = summary.events || [];
  const eventCount = events.filter(isEventVisible).length;
  return { ...match, ...summary, play: scores, eventCount };
}
// #endregion

// #region Highlights
export function resolveVideoUrl(rawPath) {
  if (!rawPath) return '';
  let clean = String(rawPath).replace(/\\/g, '/');
  if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
  if (!clean.startsWith('/')) clean = '/' + clean;
  return `${API_BASE}${clean}`;
}

// Events can share a reel. Older matches use their individual clips in order.
export function getEventVideos(events, type) {
  const videos = [];
  for (const event of events) {
    const eventType = event.eventType || event.event;
    if (eventType !== type) continue;
    const path = event.typeReelUrl || event.clipFileLocation || event.clip_url;
    const url = resolveVideoUrl(path);
    if (url && !videos.includes(url)) videos.push(url);
  }
  return videos;
}

// Home uses the same saved matches as History. A batch already counts as one match.
export async function fetchHomeHighlights() {
  const matches = await fetchAllMatches();
  const groups = { All: [], Goals: [], Fouls: [], 'Master Highlights': [] };

  for (const match of matches) {
    const reel = match.reelUrl || match.reel?.url;
    if (reel) {
      groups['Master Highlights'].push({ match, videoPath: resolveVideoUrl(reel) });
    }

    for (const event of match.events || []) {
      const details = goalOrFoulDetails(event, match.occurBy);
      const path = event.clipFileLocation || event.video_path || event.VideoPath || event.clip_url;
      if (!details || !path) continue;

      const clip = { match, event, details, videoPath: resolveVideoUrl(path) };
      groups.All.push(clip);
      if (details.label === 'Goal') groups.Goals.push(clip);
      if (details.label === 'Foul') groups.Fouls.push(clip);
    }
  }
  return groups;
}

export async function fetchHighlights(matchId, batchId) {
  try {
    let summaries;
    if (batchId) {
      summaries = [await fetchBatchMatchSummary(batchId)];
    } else if (matchId) {
      summaries = [await fetchMatchSummary(matchId)];
    } else {
      summaries = await fetchAllMatches();
    }

    const highlights = [];
    for (const summary of summaries) {
      if (!summary) continue;
      let clipNumber = 0;
      for (const event of summary.events || []) {
        const path = event.clipFileLocation || event.video_path || event.VideoPath;
        if (!path) continue;
        clipNumber += 1;
        const videoPath = resolveVideoUrl(path);
        highlights.push(highlightForScreen(summary, event, videoPath, clipNumber));
      }
    }
    return highlights;
  } catch (error) {
    console.error('Error fetching highlights:', error);
    return [];
  }
}
// #endregion

// #region Upload a match
// Video upload. Add new fields in UploadScreen.jsx. This sends the form unchanged.
export async function uploadVideo(form, onAccepted) {
  const key = accountKey();
  if (getActiveAnalysis() || transfers.get(key)?.type === 'uploading') return;

  // One video starts a job. Multiple videos start one batch.
  let path = '/api/processing/submit-file';
  let field = 'video';
  if (form.has('videos')) {
    path = '/api/batches';
    field = 'videos';
  }
  const files = form.getAll(field);

  let bytes = 0;
  for (const file of files) bytes += file.size;
  let label = files[0].name;
  if (files.length > 1) label = files.length + ' match chunks';

  const controller = new AbortController();
  const transfer = { type: 'uploading', controller, progress: 0, label, bytes };
  transfers.set(key, transfer);
  notify();

  function showProgress(progress) {
    if (controller.signal.aborted) return;
    transfers.set(key, { ...transfer, progress });
    notify();
  }

  try {
    const result = await sendVideoForm(path, form, showProgress, controller.signal);
    if (controller.signal.aborted) return;

    let record = { type: 'job', id: result.job_id, fileName: label };
    if (result.batch_id) {
      record = { type: 'batch', id: result.batch_id, fileName: label };
    }
    transfers.delete(key);

    // Only the account that started the upload should see its result.
    if (key === accountKey() && onAccepted) onAccepted(record);
    saveAnalysis(key, record);
  } catch (error) {
    if (controller.signal.aborted) return;
    transfers.set(key, { type: 'error', message: error.message || 'Upload failed.' });
    notify();
  }
}
// #endregion

// #region Send requests and read the response
// Shared network code. The functions above choose the URL and the fields.
async function request(method, path, options = {}) {
  const settings = { method, signal: options.signal };

  // Sign In and team confirmation send JSON. Player photos send FormData.
  if (options.data !== undefined) {
    settings.headers = { 'Content-Type': 'application/json' };
    settings.body = JSON.stringify(options.data);
  }
  if (options.form) settings.body = options.form;
  if (options.token) {
    settings.headers = settings.headers || {};
    settings.headers.Authorization = 'Bearer ' + options.token;
  }

  const response = await fetch(API_BASE + path, settings);
  let data = {};
  try {
    data = await response.json();
  } catch {
    // A successful delete may have no response body.
  }
  if (response.ok) return data;

  // FastAPI reports a message or a list of invalid fields.
  let message = data.detail || data.message || 'Backend request failed (' + response.status + ').';
  if (Array.isArray(data.detail)) {
    const messages = [];
    for (const field of data.detail) messages.push(field.msg);
    message = messages.join('; ');
  }
  const error = new Error(message);
  error.status = response.status;
  throw error;
}
// #endregion

// #region Upload progress, cancel and resume
// Resume or cancel. Transfers live in memory while files are being sent.
// After the server accepts them, save the ID so a refresh can reopen the job.
const transfers = new Map();
const changeEvent = 'footy-upload-changed';

function accountKey() {
  const user = JSON.parse(localStorage.getItem('user') || 'null');
  const account = user?.userId ?? user?.email ?? 'guest';
  return 'footy.activeAnalysis.' + account;
}

function notify() {
  window.dispatchEvent(new Event(changeEvent));
}

export function getActiveAnalysis() {
  const raw = localStorage.getItem(accountKey());
  if (!raw) return null;
  try {
    const record = JSON.parse(raw);
    if (!record?.id) return null;
    if (record.type === 'job' || record.type === 'batch') return record;
    return null;
  } catch {
    return null;
  }
}

function saveAnalysis(key, record) {
  localStorage.setItem(key, JSON.stringify(record));
  notify();
}

export function rememberAnalysis(type, id, fileName = '') {
  saveAnalysis(accountKey(), { type, id, fileName });
}

export function forgetAnalysis(type, id) {
  // A response from an old job must never clear a newer job.
  const saved = getActiveAnalysis();
  if (saved?.type === type && saved.id === id) {
    localStorage.removeItem(accountKey());
    notify();
  }
}

export function getUploadState() {
  const savedJob = getActiveAnalysis();
  if (savedJob) return savedJob;
  return transfers.get(accountKey()) || null;
}

// Our event updates this tab. The browser's storage event updates other tabs.
export function watchUpload(setState) {
  function refresh() {
    setState(getUploadState());
  }

  window.addEventListener(changeEvent, refresh);
  window.addEventListener('storage', refresh);
  refresh();
  return () => {
    window.removeEventListener(changeEvent, refresh);
    window.removeEventListener('storage', refresh);
  };
}

export function cancelTransfer() {
  const key = accountKey();
  const transfer = transfers.get(key);
  transfers.delete(key);
  transfer?.controller?.abort();
  notify();
}

// XMLHttpRequest lets the progress bar follow the upload and lets Cancel stop it.
function sendVideoForm(path, form, onProgress, signal) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', API_BASE + path);
    const abort = () => xhr.abort();
    xhr.upload.onprogress = event => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };

    // The returned job_id or batch_id opens the correct processing screen.
    xhr.onload = () => {
      let data;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        reject(new Error('Invalid upload response from the backend.'));
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        const message = typeof data?.detail === 'string' ? data.detail : 'Upload failed.';
        reject(new Error(message));
        return;
      }
      if (!data?.job_id && !data?.batch_id) {
        reject(new Error('The backend did not return an analysis ID.'));
        return;
      }
      resolve(data);
    };
    xhr.onerror = () => reject(new Error('Upload failed. Check the backend connection.'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    xhr.onloadend = () => signal.removeEventListener('abort', abort);
    if (signal.aborted) {
      reject(new DOMException('Upload cancelled', 'AbortError'));
      return;
    }
    signal.addEventListener('abort', abort, { once: true });
    xhr.send(form);
  });
}
// #endregion
