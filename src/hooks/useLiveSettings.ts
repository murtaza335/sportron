import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import { toast } from '@/components/motion/Toast';
import type { LiveDisplaySettings } from '@/lib/live';
import { friendlyTournamentError } from '@/lib/tournamentErrors';
import { fetchLiveSettings, isLiveUnavailable, setLiveDisplay } from '@/services/tournamentsLive';
import type { LiveSettings } from '@/types';

// Last known settings per tournament, so a second screen (manage row, Screens page) opens without a spinner.
// Every write below updates it; a fresh fetch always follows.
const cache = new Map<string, LiveSettings>();

/**
 * The tournament's live/projector settings for admins, shared by the manage row and the Screens page.
 * `patchDisplay` is optimistic: it shows the change at once and reverts with a toast if the server refuses.
 */
export function useLiveSettings(tournamentId: string | undefined, tournamentUpdatedAt?: string) {
  const [settings, setSettingsState] = useState<LiveSettings | null>(() => (tournamentId ? cache.get(tournamentId) ?? null : null));
  const [unavailable, setUnavailable] = useState(false);
  const [loading, setLoading] = useState(() => !(tournamentId && cache.has(tournamentId)));
  const latest = useRef<LiveSettings | null>(settings);
  const idRef = useRef(tournamentId);

  const apply = useCallback((next: LiveSettings | null) => {
    latest.current = next;
    if (idRef.current) {
      if (next) cache.set(idRef.current, next);
      else cache.delete(idRef.current);
    }
    setSettingsState(next);
  }, []);

  const setSettings: Dispatch<SetStateAction<LiveSettings | null>> = useCallback(
    (v) => apply(typeof v === 'function' ? v(latest.current) : v),
    [apply],
  );

  const load = useCallback(async () => {
    if (!tournamentId) return null;
    try {
      const r = await fetchLiveSettings(tournamentId);
      if (idRef.current === tournamentId) apply(r);
      return r;
    } catch (e) {
      if (isLiveUnavailable(e) && idRef.current === tournamentId) setUnavailable(true);
      return null;
    }
  }, [tournamentId, apply]);

  useEffect(() => {
    idRef.current = tournamentId;
    let alive = true;
    /* eslint-disable react-hooks/set-state-in-effect */
    setLoading(!(tournamentId && cache.has(tournamentId)));
    /* eslint-enable react-hooks/set-state-in-effect */
    if (!tournamentId) return;
    fetchLiveSettings(tournamentId)
      .then((r) => {
        if (alive) apply(r);
      })
      .catch((e) => {
        if (alive && isLiveUnavailable(e)) setUnavailable(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [tournamentId, tournamentUpdatedAt, apply]);

  const patchDisplay = useCallback(
    async (p: Partial<LiveDisplaySettings>) => {
      const before = latest.current;
      if (!before || !tournamentId) return;
      apply({ ...before, live_display: { ...before.live_display, ...p } });
      try {
        const next = await setLiveDisplay(tournamentId, p);
        apply(latest.current ? { ...latest.current, live_display: next } : latest.current);
      } catch (e) {
        apply(before);
        toast('Couldn’t save', friendlyTournamentError(e), 'error');
      }
    },
    [tournamentId, apply],
  );

  return { settings, unavailable, loading, setSettings, patchDisplay, refresh: load };
}
