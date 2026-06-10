import { useCallback, useEffect, useState } from 'react';
import type { SubredditHealth, HealthResponse, RefreshResponse } from '../../shared/api';

interface HealthState {
  health: SubredditHealth | null;
  loading: boolean;
  refreshing: boolean;
}

export const useHealth = () => {
  const [state, setState] = useState<HealthState>({
    health: null,
    loading: true,
    refreshing: false,
  });

  useEffect(() => {
    const init = async () => {
      try {
        const res = await fetch('/api/health');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: HealthResponse = await res.json();
        setState(prev => ({ ...prev, health: data.health, loading: false }));
      } catch (err) {
        console.error('Failed to load health', err);
        setState(prev => ({ ...prev, loading: false }));
      }
    };
    void init();
  }, []);

  const refresh = useCallback(async () => {
    setState(prev => ({ ...prev, refreshing: true }));
    try {
      const res = await fetch('/api/refresh', { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: RefreshResponse = await res.json();
      setState(prev => ({ ...prev, health: data.health, refreshing: false }));
    } catch (err) {
      console.error('Failed to refresh', err);
      setState(prev => ({ ...prev, refreshing: false }));
    }
  }, []);

  return { ...state, refresh } as const;
};