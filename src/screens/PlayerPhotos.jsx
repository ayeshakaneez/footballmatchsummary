import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  fetchRoster, fetchPlayerPhotos, uploadPlayerPhotos, deletePlayerPhoto,
} from '../services/api';

export default function PlayerPhotos() {
  const flags = useOutletContext();

  return (
    <main className="player-photos">
      <Link to="/home">Back to home</Link>
      <h1>Player reference images</h1>
      {flags.loadFailed && <p role="alert">Could not load settings. Refresh to try again.</p>}
      {flags.player_reference_images === false && <p>Player photos are disabled.</p>}
      {flags.player_reference_images && <PhotoForm />}
    </main>
  );
}

function PhotoForm() {
  const [players, setPlayers] = useState([]);
  const [playerId, setPlayerId] = useState('');
  const [gallery, setGallery] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Read the current players from the database each time this page opens.
  useEffect(() => {
    const controller = new AbortController();
    async function loadPlayers() {
      try {
        const players = await fetchRoster(controller.signal);
        if (!controller.signal.aborted) setPlayers(players);
      } catch (error) {
        if (!controller.signal.aborted) setError(error.message);
      }
    }

    loadPlayers();
    return () => controller.abort();
  }, []);

  function choosePlayer(event) {
    setPlayerId(event.target.value);
    setGallery(null);
    setError('');
  }

  // All three buttons update this player's gallery.
  async function updateGallery(action, value) {
    setBusy(true);
    setError('');
    try {
      if (action === 'upload') {
        const form = value;
        const photos = await uploadPlayerPhotos(playerId, new FormData(form));
        setGallery(photos);
        form.reset();
        return;
      }

      if (action === 'remove') {
        const imageId = value;
        await deletePlayerPhoto(playerId, imageId);
      }
      const photos = await fetchPlayerPhotos(playerId);
      setGallery(photos);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  function showPhotos(event) {
    event.preventDefault();
    return updateGallery('load');
  }

  function uploadPhotos(event) {
    event.preventDefault();
    return updateGallery('upload', event.currentTarget);
  }

  return (
    <section>
      <p>Choose a player or enter a player ID to manage up to 10 reference images.</p>
      <form onSubmit={showPhotos}>
        <label>Roster player
          <select value={playerId} onChange={choosePlayer} disabled={busy}>
            <option value="">Choose a player</option>
            {players.map(player => (
              <option key={player.id} value={player.id}>
                {player.team} — #{player.number} {player.name}
              </option>
            ))}
          </select>
        </label>
        <label>Player ID
          <input type="number" min="1" required value={playerId} onChange={choosePlayer} disabled={busy} />
        </label>
        <button disabled={busy}>Load reference images</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {gallery && (
        <div>
          <h2>{gallery.name} · {gallery.team} · #{gallery.jersey_no}</h2>
          <p>{gallery.images.length} of {gallery.max_images} images stored</p>
          <form onSubmit={uploadPhotos}>
            <label>Player photos
              <input type="file" name="images" accept="image/*" multiple required disabled={busy} />
            </label>
            <button disabled={busy}>Upload reference images</button>
          </form>
          {gallery.rejected?.length > 0 && <p>Could not identify a player in {gallery.rejected.join(', ')}.</p>}
          <ul>
            {gallery.images.map(id => (
              <li key={id}>
                {id}
                <button disabled={busy} onClick={() => updateGallery('remove', id)}>Remove</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
