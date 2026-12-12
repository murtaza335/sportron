import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { friendlyTournamentError } from '@/lib/tournamentErrors';
import { fetchMyScoringMatches } from '@/services/tournaments';
import type { ScoringQueue } from '@/types';

// Shared 30 s stale-while-revalidate cache so the Tournaments-tab card and the list agree.
let cache: { userId: string; queue: ScoringQueue; at: number } | null = null;
const TTL_MS = 30_000;

/** Matches the signed-in person can score. `enabled` false = never calls the server. Reloads on focus. */
export function useScoringMatches(enabled: boolean) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [state, setState] = useState<{ queue: ScoringQueue | null; error: string | null }>(() => ({
    queue: cache && cache.userId === userId ? cache.queue : null,
    error: null,
  }));
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const queue = await fetchMyScoringMatches();
      cache = { userId, queue, at: Date.now() };
      setState({ queue, error: null });
    } catch (e) {
      // keep whatever is on screen (offline), only report the problem
      setState((s) => ({ queue: s.queue, error: friendlyTournamentError(e) }));
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      if (!enabled || !userId) return;
      if (cache && cache.userId === userId) {
        setState({ queue: cache.queue, error: null });
        if (Date.now() - cache.at < TTL_MS) return;
      }
      void load();
    }, [enabled, userId, load]),
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const updateWelcome = (id: string, enabled: boolean) => {
    const update = (queue: ScoringQueue): ScoringQueue => ({
      ...queue,
      welcomeTournaments: queue.welcomeTournaments.map((t) => t.id === id ? { ...t, enabled } : t),
    });
    if (cache?.userId === userId) cache.queue = update(cache.queue);
    setState((s) => s.queue ? { ...s, queue: update(s.queue) } : s);
  };

  return {
    matches: enabled && userId ? state.queue?.matches ?? null : null,
    welcomeTournaments: enabled && userId ? state.queue?.welcomeTournaments ?? [] : [],
    updateWelcome,
    error: state.error,
    loading: enabled && !!userId && state.queue === null && !state.error,
    refreshing,
    refresh,
  };
}
