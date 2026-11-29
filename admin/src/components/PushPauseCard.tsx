import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { rpc, type PushPause } from '../lib/rpc';
import { errorText } from '../lib/errors';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmDialog';

// value = minutes; '' = until someone resumes
const DURATIONS = [
  { value: '15', label: '15 minutes' },
  { value: '60', label: '1 hour' },
  { value: '360', label: '6 hours' },
  { value: '1440', label: '24 hours' },
  { value: '', label: 'Until I turn them back on' },
];

export function pushPauseText(p: PushPause): string {
  return p.until
    ? `Push notifications are paused until ${new Date(p.until).toLocaleString()}.`
    : 'Push notifications are paused until someone turns them back on.';
}

export function PushPauseCard() {
  const toast = useToast();
  const confirm = useConfirm();
  const [state, setState] = useState<PushPause | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [minutes, setMinutes] = useState('60');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await rpc.getPushPause());
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  // Re-check every 30 s so a timed pause that ran out stops showing as active.
  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 30_000);
    return () => clearInterval(id);
  }, [load]);

  async function change(paused: boolean) {
    const chosen = DURATIONS.find((d) => d.value === minutes);
    const res = await confirm({
      title: paused ? 'Pause all push notifications?' : 'Resume push notifications?',
      body: paused
        ? `Nobody will get any push, including chat messages and broadcasts (${minutes ? `for ${chosen?.label}` : 'until you turn them back on'}). Messages and the Activity inbox still work. Skipped pushes are not sent later.`
        : 'New activity sends pushes again. Pushes skipped during the pause are not sent.',
      confirmLabel: paused ? 'Pause pushes' : 'Resume',
      destructive: paused,
      askNote: true,
    });
    if (!res) return;
    setBusy(true);
    try {
      setState(await rpc.setPushPause(paused, paused && minutes ? Number(minutes) : null, res.note));
      toast.success(paused ? 'Push notifications are paused.' : 'Push notifications are on.');
    } catch (err) {
      toast.error(errorText(err));
      await load();
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void change(true);
  }

  return (
    <>
      <h2>Push notifications</h2>
      <form className="card" onSubmit={submit}>
        <p className="muted" style={{ marginTop: 0 }}>
          Temporarily stop every push for everyone. Takes effect immediately.
        </p>
        {error && <p className="error">{error}</p>}
        {state?.active && <div className="banner banner-warn">{pushPauseText(state)}</div>}
        {state && !state.active && (
          <p>
            Push notifications are <strong>on</strong>.
          </p>
        )}
        <label className="field">
          <span>{state?.active ? 'Change how long (counted from now)' : 'Pause for'}</span>
          <select value={minutes} onChange={(e) => setMinutes(e.target.value)}>
            {DURATIONS.map((d) => (
              <option key={d.label} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <div className="row-btns">
          {state?.active && (
            <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void change(false)}>
              Resume now
            </button>
          )}
          <button className="btn btn-danger" type="submit" disabled={busy || !state}>
            {state?.active ? 'Update pause' : 'Pause all pushes'}
          </button>
        </div>
      </form>
    </>
  );
}
