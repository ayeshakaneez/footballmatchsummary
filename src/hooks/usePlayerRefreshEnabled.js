import { useEffect, useState } from 'react';
import { backendRequest } from '../services/api';

export default function usePlayerRefreshEnabled() {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    backendRequest('/api/features', { signal: controller.signal })
      .then(data => setEnabled(data.flags?.refresh_player_samples !== false))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return enabled;
}

