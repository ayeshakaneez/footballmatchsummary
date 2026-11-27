import { useState } from 'react';
import { resolveVideoUrl } from '../services/api';

export default function PlayerSample({ candidate, enabled }) {
  const images = [...new Set((candidate.sample_images?.length
    ? candidate.sample_images : [candidate.sample_image]).filter(Boolean))];
  const [index, setIndex] = useState(0);
  const current = enabled && images.length ? index % images.length : 0;
  return <div>
    {images.length > 0 ? <img src={resolveVideoUrl(images[current])}
      alt={`Player wearing kit ${candidate.cluster_id}, image ${current + 1} of ${images.length}`} />
      : <p>No player photo available.</p>}
    {enabled && images.length > 1 && <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
      <button type="button" onClick={() => setIndex(current + 1)}
        aria-label={`Show another player wearing kit ${candidate.cluster_id}`}
        style={{ padding: '8px 12px', borderRadius: 8, background: '#e7f5eb', color: '#146c2e', cursor: 'pointer' }}>
        ↻ Refresh player
      </button>
      <span aria-live="polite">{current + 1} / {images.length}</span>
    </div>}
  </div>;
}
