import { useEffect, useState } from 'react';

import { useNavigate } from 'react-router-dom';

import { backendRequest } from '../services/api';

import { AppColors, FontFamily } from '../theme';



export default function BackendFeatures() {

  const navigate = useNavigate();

  const [roster, setRoster] = useState([]);

  useEffect(() => { fetch('/roster.json').then(r => r.json()).then(setRoster).catch(() => {}); }, []);

  const [profile, setProfile] = useState(null);
  const [teams, setTeams] = useState([]);

  const [features, setFeatures] = useState(null);

  const [gallery, setGallery] = useState(null);

  const [playerId, setPlayerId] = useState('');

  const [error, setError] = useState('');

  const [busy, setBusy] = useState(false);

  const [search, setSearch] = useState('');

  useEffect(() => {

    const abort = new AbortController();

    Promise.all([backendRequest('/api/teams', { signal: abort.signal }), backendRequest('/api/features', { signal: abort.signal })])

      .then(([list, flags]) => { setTeams(list); setFeatures(flags); })

      .catch(e => { if (e.name !== 'AbortError') setError(e.message); });

    return () => abort.abort();

  }, []);

  async function run(action) {

    setBusy(true); setError('');

    try { await action(); } catch (e) { setError(e.message); } finally { setBusy(false); }

  }

  const galleryPath = '/api/players/' + encodeURIComponent(playerId) + '/reference-images';

  return <main style={{ fontFamily: FontFamily, color: AppColors.textPrimary, background: AppColors.backgroundLight, minHeight: '100vh', padding: '24px 20px 90px' }}>

    <div style={{ maxWidth: 850, margin: 'auto' }}>

      <button style={button} onClick={() => navigate('/home')}>Back to home</button>

      <h1>Footy AI tools</h1>
      <button style={button} disabled={busy} onClick={() => run(async () => {
        const user = JSON.parse(localStorage.getItem('user') || 'null');
        if (!user?.userId) throw new Error('Sign in to view your profile.');
        setProfile(await backendRequest('/api/users/' + user.userId));
      })}>My profile</button>
      {profile && <p>{profile.username} - {profile.email}</p>}

      {error && <p role="alert">{error}</p>}

      <section style={card}><h2>Analyse a video link</h2>

        <p>Use a direct video file URL, up to 2 GB.</p>

        <form onSubmit={e => { e.preventDefault(); const url = new FormData(e.currentTarget).get('url'); run(async () => {

          const user = JSON.parse(localStorage.getItem('user') || 'null');

          const job = await backendRequest('/api/processing/submit-url', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ video_url: url, user_id: user?.userId }) });

          navigate('/processing', { state: { jobId: job.job_id, fileName: url } });

        }); }}>

          <label>Video URL<input style={input} name="url" type="url" required placeholder="https://example.com/match.mp4" /></label>

          <button style={button} disabled={busy}>Start analysis</button>

        </form>

      </section>

      <section style={card}><h2>Player reference images</h2><p>Add up to 10 player images to help identify a roster player. Choose a roster player or enter a player ID from a saved match.</p>

        <form onSubmit={e => { e.preventDefault(); run(async () => setGallery(await backendRequest(galleryPath))); }}>

          <label>Roster player<select style={input} value={playerId} onChange={e => { setPlayerId(e.target.value); setGallery(null); }}><option value="">Choose a player</option>{roster.map(p => <option key={p.id} value={p.id}>{p.team} — #{p.number} {p.name}</option>)}</select></label>

          <label>Player ID<input style={input} type="number" min="1" required value={playerId} onChange={e => { setPlayerId(e.target.value); setGallery(null); }} /></label>

          <button style={button} disabled={busy}>Load reference images</button>

        </form>

        {gallery && <div><h3>{gallery.name} · {gallery.team} · #{gallery.jersey_no}</h3>

          <p>{gallery.images.length} of {gallery.max_images} images stored</p>

          <form onSubmit={e => { e.preventDefault(); const form = e.currentTarget; run(async () => {

            const result = await backendRequest(galleryPath, { method: 'POST', body: new FormData(form) });

            setGallery(result); form.reset();

          }); }}>

            <label>Player photos<input style={input} type="file" name="images" accept="image/*" multiple required /></label>

            <button style={button} disabled={busy}>Upload reference images</button>

          </form>

          {gallery.rejected?.length > 0 && <p>Could not detect a player in: {gallery.rejected.join(', ')}</p>}

          <ul>{gallery.images.map(id => <li key={id}>{id} <button disabled={busy} onClick={() => run(async () => {

            await backendRequest(galleryPath + '/' + encodeURIComponent(id), { method: 'DELETE' });

            setGallery(await backendRequest(galleryPath));

          })}>Remove</button></li>)}</ul>

        </div>}

      </section>

      <section style={card}><h2>Teams</h2><label>Search teams<input style={input} value={search} onChange={e => setSearch(e.target.value)} /></label>

        <ul>{teams.filter(t => [t.team_name, ...(t.aliases || [])].join(' ').toLowerCase().includes(search.toLowerCase())).map(t => <li key={t.team_id}>{t.team_name} {t.short_code && `(${t.short_code})`}</li>)}</ul>

        {!teams.length && <p>No roster teams loaded.</p>}

      </section>

      <section style={card}><h2>Analysis features</h2><p>These settings are read from the backend feature configuration.</p>

        {features?.warnings?.map(w => <p key={w} role="status">{w}</p>)}

        {features?.features?.map(f => <div key={f.key}><h3>{f.label} — {f.enabled ? 'Enabled' : 'Disabled'}</h3><p>{f.what_it_does}</p></div>)}

      </section>

    </div>

  </main>;

}

const card = { background: AppColors.white, padding: 24, borderRadius: 16, margin: '20px 0', border: '1px solid #e0e0e0' };

const input = { display: 'block', boxSizing: 'border-box', width: '100%', padding: 12, border: '1px solid #ddd', borderRadius: 8, margin: '8px 0 16px', font: 'inherit' };

const button = { background: AppColors.primary, color: AppColors.backgroundDark, border: 0, borderRadius: 8, padding: '10px 18px', font: 'inherit', fontWeight: 600, cursor: 'pointer' };

