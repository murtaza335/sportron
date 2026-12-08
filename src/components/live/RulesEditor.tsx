import { Minus, Plus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BarButton } from '@/components/live/parts';
import { SheetScrollView } from '@/components/motion/Sheet';
import { toast } from '@/components/motion/Toast';
import { BottomSheet } from '@/components/tournaments/BottomSheet';
import { SectionLabel } from '@/components/tournaments/form';
import { ThemedText } from '@/components/ui/Text';
import { Radius, Spacing } from '@/constants/theme';
import { useFlag } from '@/contexts/RemoteConfigContext';
import { useTheme } from '@/hooks/use-theme';
import { alert } from '@/lib/alert';
import { describeRules, expectedBestOf, gameWord, PRESETS,presetsForSport, resolveRules, type Family, type LiveRules, type SetsRules } from '@/lib/live';
import { friendlyTournamentError } from '@/lib/tournamentErrors';
import { updateRound } from '@/services/tournaments';
import { setModuleLiveRules } from '@/services/tournamentsLive';
import type { TournamentModule, TournamentRound } from '@/types';

// ─── Which settings each rule family exposes ─────────────────────────────────────────────────────────────────

type Opt<T> = { value: T; label: string };
type Field =
  | { kind: 'num'; key: string; label: string; min: number; max: number }
  | { kind: 'optnum'; key: string; label: string; min: number; max: number; off: string; step?: number }
  | { kind: 'minutes'; key: string; label: string; min: number; max: number }
  | { kind: 'enum'; key: string; label: string; options: Opt<string | number | boolean | null>[] }
  | { kind: 'list'; key: string; label: string; options: Opt<number[]>[] }
  | { kind: 'multi'; key: string; label: string; options: Opt<string>[] };

const FIELDS: Record<Family, Field[]> = {
  sets: [
    { kind: 'num', key: 'pointsToWin', label: 'Points to win a game', min: 1, max: 99 },
    { kind: 'enum', key: 'winBy', label: 'Win by', options: [{ value: 1, label: '1' }, { value: 2, label: '2' }] },
    { kind: 'optnum', key: 'cap', label: 'Point cap', min: 2, max: 99, off: 'No cap' },
    { kind: 'optnum', key: 'deciderPoints', label: 'Deciding game to', min: 1, max: 99, off: 'Same' },
    {
      kind: 'enum',
      key: 'serve',
      label: 'Serving',
      options: [
        { value: 'rally_winner', label: 'Rally winner' },
        { value: 'alternate_2', label: 'Every 2' },
        { value: 'alternate_5', label: 'Every 5' },
        { value: 'side_out', label: 'Side-out' },
        { value: 'none', label: 'Not tracked' },
      ],
    },
    { kind: 'optnum', key: 'changeEndsAt', label: 'Remind change of ends at', min: 1, max: 99, off: 'Never' },
    { kind: 'optnum', key: 'intervalAt', label: 'Remind interval at', min: 1, max: 99, off: 'Never' },
    { kind: 'optnum', key: 'intervalSeconds', label: 'Interval countdown (seconds)', min: 15, max: 600, step: 15, off: 'None' },
    { kind: 'optnum', key: 'breakSeconds', label: 'Break between games / sets (seconds)', min: 15, max: 600, step: 15, off: 'None' },
    { kind: 'optnum', key: 'timeoutsPerSet', label: 'Timeouts per side', min: 1, max: 5, off: 'Not counted' },
    { kind: 'enum', key: 'timeoutScope', label: 'Timeouts are counted per', options: [{ value: 'set', label: 'Set / game' }, { value: 'match', label: 'Match' }] },
    { kind: 'optnum', key: 'timeoutSeconds', label: 'Timeout countdown (seconds)', min: 15, max: 180, step: 15, off: 'None' },
    { kind: 'enum', key: 'clock', label: 'Timer', options: [{ value: 'set', label: 'Each set' }, { value: 'match', label: 'Whole match' }, { value: null, label: 'None' }] },
  ],
  tennis: [
    { kind: 'num', key: 'gamesPerSet', label: 'Games per set', min: 2, max: 10 },
    { kind: 'enum', key: 'deuce', label: 'At deuce', options: [{ value: 'advantage', label: 'Advantage' }, { value: 'golden_point', label: 'Golden point' }] },
    { kind: 'num', key: 'tiebreakPoints', label: 'Tiebreak to', min: 5, max: 15 },
    {
      kind: 'enum',
      key: 'finalSet',
      label: 'Deciding set',
      options: [{ value: 'tiebreak', label: 'Tiebreak' }, { value: 'super_tiebreak', label: 'Super tiebreak' }, { value: 'advantage', label: 'No tiebreak' }],
    },
    { kind: 'num', key: 'superTiebreakPoints', label: 'Super tiebreak to', min: 7, max: 15 },
  ],
  timed: [
    { kind: 'num', key: 'periods', label: 'Periods', min: 1, max: 4 },
    { kind: 'minutes', key: 'periodSeconds', label: 'Minutes per period', min: 1, max: 60 },
    { kind: 'enum', key: 'clock', label: 'Clock', options: [{ value: 'down', label: 'Counts down' }, { value: 'up', label: 'Counts up' }, { value: 'none', label: 'No clock' }] },
    { kind: 'list', key: 'buttons', label: 'Score buttons', options: [{ value: [1], label: '+1' }, { value: [1, 2], label: '+1 +2' }, { value: [1, 2, 3], label: '+1 +2 +3' }] },
    { kind: 'optnum', key: 'target', label: 'First to', min: 1, max: 99, off: 'Off' },
    {
      kind: 'enum',
      key: 'overtime',
      label: 'If level',
      options: [
        { value: 'none', label: 'No overtime' },
        { value: 'extra_time', label: 'Extra time' },
        { value: 'repeat_until_winner', label: 'Overtime until a winner' },
        { value: 'golden_goal', label: 'Golden goal' },
      ],
    },
    { kind: 'num', key: 'otPeriods', label: 'Extra-time periods', min: 0, max: 4 },
    { kind: 'minutes', key: 'otSeconds', label: 'Minutes per extra period', min: 1, max: 30 },
    {
      kind: 'enum',
      key: 'shootout',
      label: 'Then',
      options: [{ value: 'none', label: 'Nothing' }, { value: 'penalties', label: 'Penalties' }, { value: 'seven_metre', label: '7 m throws' }, { value: 'shootout', label: 'Shoot-out' }],
    },
    {
      kind: 'multi',
      key: 'counters',
      label: 'Show counters',
      options: [{ value: 'team_fouls', label: 'Team fouls' }, { value: 'timeouts', label: 'Timeouts' }, { value: 'cards', label: 'Cards' }, { value: 'corners', label: 'Corners' }],
    },
    { kind: 'optnum', key: 'timeoutSeconds', label: 'Timeout countdown (seconds)', min: 15, max: 180, step: 15, off: 'None' },
    { kind: 'optnum', key: 'shortBreakSeconds', label: 'Break between periods (seconds)', min: 30, max: 600, step: 10, off: 'None' },
    { kind: 'optnum', key: 'halfTimeSeconds', label: 'Half-time (seconds)', min: 60, max: 1200, step: 60, off: 'None' },
    { kind: 'enum', key: 'shotClock', label: 'Shot clock', options: [{ value: null, label: 'None' }, { value: 24, label: '24 s' }, { value: 30, label: '30 s' }, { value: 12, label: '12 s' }] },
    { kind: 'enum', key: 'shotClockShort', label: 'Second shot-clock reset', options: [{ value: null, label: 'None' }, { value: 14, label: '14 s' }] },
    { kind: 'enum', key: 'tenths', label: 'Tenths in the last minute', options: [{ value: true, label: 'Show' }, { value: false, label: 'Hide' }] },
    { kind: 'enum', key: 'playerFouls', label: 'Player fouls and points', options: [{ value: true, label: 'Track' }, { value: false, label: 'Off' }] },
  ],
  cricket: [
    { kind: 'num', key: 'overs', label: 'Overs per innings', min: 1, max: 50 },
    { kind: 'num', key: 'wickets', label: 'Wickets', min: 1, max: 10 },
    { kind: 'enum', key: 'ballsPerOver', label: 'Balls per over', options: [{ value: 6, label: '6' }, { value: 8, label: '8' }] },
    { kind: 'enum', key: 'wideRuns', label: 'Wide counts', options: [{ value: 0, label: '0' }, { value: 1, label: '1' }, { value: 2, label: '2' }] },
    { kind: 'enum', key: 'noBallRuns', label: 'No-ball counts', options: [{ value: 0, label: '0' }, { value: 1, label: '1' }, { value: 2, label: '2' }] },
  ],
  simple: [
    { kind: 'list', key: 'buttons', label: 'Score buttons', options: [{ value: [1], label: '+1' }, { value: [1, 2], label: '+1 +2' }, { value: [1, 5], label: '+1 +5' }, { value: [1, 2, 3], label: '+1 +2 +3' }] },
    { kind: 'optnum', key: 'target', label: 'First to', min: 1, max: 999, off: 'No target' },
    { kind: 'enum', key: 'clock', label: 'Clock', options: [{ value: 'none', label: 'No clock' }, { value: 'up', label: 'Counts up' }, { value: 'down', label: 'Counts down' }] },
    { kind: 'num', key: 'minutes', label: 'Match length (minutes)', min: 0, max: 180 },
  ],
};

// ─── Small controls ──────────────────────────────────────────────────────────────────────────────────────────

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.chip, { borderColor: selected ? theme.accent : theme.border, backgroundColor: selected ? theme.accent : theme.backgroundElement }]}
    >
      <ThemedText style={{ color: selected ? '#fff' : theme.text, fontWeight: '700' }}>{label}</ThemedText>
    </Pressable>
  );
}

function NumControl({ value, min, max, onChange, label, step = 1 }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string; step?: number }) {
  const theme = useTheme();
  const btn = (d: number, icon: React.ReactNode, name: string) => (
    <Pressable
      onPress={() => onChange(Math.max(min, Math.min(max, value + d * step)))}
      accessibilityRole="button"
      accessibilityLabel={`${name} ${label}`}
      style={[styles.stepBtn, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}
    >
      {icon}
    </Pressable>
  );
  return (
    <View style={styles.num}>
      {btn(-1, <Minus size={22} color={theme.text} />, 'Decrease')}
      <ThemedText style={{ minWidth: 44, textAlign: 'center', fontSize: 22, fontWeight: '900' }}>{value}</ThemedText>
      {btn(1, <Plus size={22} color={theme.text} />, 'Increase')}
    </View>
  );
}

const sameList = (a: unknown, b: number[]) => Array.isArray(a) && a.length === b.length && a.every((x, i) => x === b[i]);

function FieldRow({ f, rules, set }: { f: Field; rules: Record<string, unknown>; set: (key: string, v: unknown) => void }) {
  const v = rules[f.key];
  return (
    <View style={{ gap: 6 }}>
      <ThemedText variant="label" muted>
        {f.label}
      </ThemedText>
      {f.kind === 'num' && <NumControl value={Number(v ?? f.min)} min={f.min} max={f.max} label={f.label} onChange={(n) => set(f.key, n)} />}
      {f.kind === 'minutes' && (
        <NumControl value={Math.round(Number(v ?? 0) / 60)} min={f.min} max={f.max} label={f.label} onChange={(n) => set(f.key, n * 60)} />
      )}
      {f.kind === 'optnum' && (
        <View style={styles.wrap}>
          <Chip label={f.off} selected={v == null} onPress={() => set(f.key, null)} />
          <NumControl value={v == null ? f.min : Number(v)} min={f.min} max={f.max} step={f.step} label={f.label} onChange={(n) => set(f.key, n)} />
        </View>
      )}
      {f.kind === 'enum' && (
        <View style={styles.wrap}>
          {f.options.map((o) => (
            <Chip key={String(o.value)} label={o.label} selected={v === o.value} onPress={() => set(f.key, o.value)} />
          ))}
        </View>
      )}
      {f.kind === 'list' && (
        <View style={styles.wrap}>
          {f.options.map((o) => (
            <Chip key={o.label} label={o.label} selected={sameList(v, o.value)} onPress={() => set(f.key, o.value)} />
          ))}
        </View>
      )}
      {f.kind === 'multi' && (
        <View style={styles.wrap}>
          {f.options.map((o) => {
            const list = Array.isArray(v) ? (v as string[]) : [];
            const on = list.includes(o.value);
            return <Chip key={o.value} label={o.label} selected={on} onPress={() => set(f.key, on ? list.filter((x) => x !== o.value) : [...list, o.value])} />;
          })}
        </View>
      )}
    </View>
  );
}

// ─── Section for the module manage screen ────────────────────────────────────────────────────────────────────

/** One-tap choices volleyball organisers ask for: 25 or 15 points, 3 or 2 sets to win. */
function VolleyballQuickChoices({ draft, setField }: { draft: SetsRules; setField: (key: string, v: unknown) => void }) {
  return (
    <>
      <View style={{ gap: 6 }}>
        <ThemedText variant="label" muted>
          Points per set
        </ThemedText>
        <View style={styles.wrap}>
          {[25, 15].map((n) => (
            <Chip key={n} label={`${n} points`} selected={draft.pointsToWin === n} onPress={() => setField('pointsToWin', n)} />
          ))}
        </View>
        <ThemedText variant="caption" muted>
          The deciding set is played to {draft.deciderPoints ?? draft.pointsToWin}.
        </ThemedText>
      </View>
      <View style={{ gap: 6 }}>
        <ThemedText variant="label" muted>
          Sets to win the match
        </ThemedText>
        <View style={styles.wrap}>
          {[3, 2].map((n) => (
            <Chip key={n} label={`${n} sets (best of ${2 * n - 1})`} selected={draft.bestOf === 2 * n - 1} onPress={() => setField('bestOf', 2 * n - 1)} />
          ))}
        </View>
        <ThemedText variant="caption" muted>
          Each round of the draw has its own “best of”, and that decides a match. After saving, you can set all rounds to match.
        </ThemedText>
      </View>
    </>
  );
}

/** Rounds whose "best of" differs from the sport's rules, with a button to bring them in line. */
function RoundsMismatch({ rounds, bestOf, onSaved }: { rounds: TournamentRound[]; bestOf: number; onSaved: () => void | Promise<void> }) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const off = rounds.filter((r) => r.best_of !== bestOf);
  if (off.length === 0) return null;

  const apply = async () => {
    setBusy(true);
    try {
      for (const r of off) {
        await updateRound(r.id, { name: r.name, best_of: bestOf, rules_text: r.rules_text, scheduled_start: r.scheduled_start });
      }
      toast('Rounds updated', `Every round is now best of ${bestOf}.`);
    } catch (e) {
      toast('Couldn’t update every round', friendlyTournamentError(e), 'error');
    } finally {
      setBusy(false);
      await onSaved();
    }
  };

  return (
    <View style={[styles.box, { borderColor: theme.warning, backgroundColor: 'rgba(245,158,11,0.14)' }]} accessibilityRole="alert">
      <ThemedText style={{ fontWeight: '800' }}>
        {off.length} of {rounds.length} rounds are not best of {bestOf}
      </ThemedText>
      <ThemedText>A match plays its round’s “best of”, not the number in these rules. New rounds start at best of 1.</ThemedText>
      <BarButton
        label={busy ? 'Updating…' : `Set all rounds to best of ${bestOf}`}
        disabled={busy}
        onPress={() =>
          alert('Change the rounds?', `All ${rounds.length} rounds will be best of ${bestOf}. Matches already started keep their rules.`, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Change rounds', onPress: () => void apply() },
          ])
        }
      />
    </View>
  );
}

/** "Live scoring rules": preset + the family's settings. Applies to matches started afterwards. */
export function ModuleRulesSection({
  module,
  rounds,
  onSaved,
}: {
  module: TournamentModule;
  rounds?: TournamentRound[];
  onSaved: () => void | Promise<void>;
}) {
  const theme = useTheme();
  const enabled = useFlag('live_scoring', false);
  const doublesModule = module.participant_type === 'team' && module.roster_max === 2;
  const current = useMemo(
    () => resolveRules({ sport: module.sport, sportKey: module.sport_key, liveRules: module.live_rules ?? null, doublesModule }),
    [module.sport, module.sport_key, module.live_rules, doublesModule],
  );
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<LiveRules>(current);
  const [busy, setBusy] = useState(false);
  const { mine, rest } = useMemo(() => presetsForSport(module.sport, module.sport_key), [module.sport, module.sport_key]);
  const scoringGames = (module.scoring_mode ?? (['table_tennis', 'badminton', 'tennis', 'squash', 'pickleball'].includes(module.sport) ? 'games' : 'score')) === 'games';
  const allowed = (id: string) => !scoringGames || ['sets', 'tennis'].includes(PRESETS[id].family);

  if (!enabled) return null;

  const roundsShouldBe = expectedBestOf(module.sport, module.sport_key, module.live_rules);

  const choosePreset = (id: string) => {
    const next = { ...PRESETS[id] } as LiveRules;
    if (next.family === 'sets' && next.serveOrder && doublesModule) {
      next.doubles = true;
    }
    setDraft(next);
  };
  const setField = (key: string, v: unknown) => setDraft((d) => ({ ...d, [key]: v }) as LiveRules);

  const save = async (rules: LiveRules | null) => {
    setBusy(true);
    try {
      await setModuleLiveRules(module.id, rules);
      toast('Scoring rules saved', 'New live matches use them.');
      setOpen(false);
      await onSaved();
    } catch (e) {
      toast('Couldn’t save', friendlyTournamentError(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: Spacing.sm }}>
      <SectionLabel>Live scoring rules</SectionLabel>
      <View style={[styles.box, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
        <ThemedText style={{ fontWeight: '700' }}>{describeRules(current)}</ThemedText>
        <ThemedText variant="caption" muted>
          {module.live_rules ? 'Custom rules for this sport.' : 'Standard rules.'} “Best of” comes from each round. Changes apply to matches started afterwards.
        </ThemedText>
        <BarButton
          label="Change rules"
          onPress={() => {
            setDraft(current);
            setOpen(true);
          }}
        />
      </View>
      {rounds && roundsShouldBe != null && module.status !== 'completed' && module.status !== 'cancelled' && (
        <RoundsMismatch rounds={rounds} bestOf={roundsShouldBe} onSaved={onSaved} />
      )}

      <BottomSheet visible={open} onClose={() => setOpen(false)} height="92%">
        <SheetScrollView contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }} keyboardShouldPersistTaps="handled">
          <ThemedText variant="heading">Scoring rules</ThemedText>
          <ThemedText muted>{describeRules(draft)}</ThemedText>

          <View style={{ gap: 6 }}>
            <ThemedText variant="label" muted>
              Format
            </ThemedText>
            <View style={styles.wrap}>
              {mine.filter((p) => allowed(p.id)).map((p) => (
                <Chip key={p.id} label={p.label} selected={draft.preset === p.id} onPress={() => choosePreset(p.id)} />
              ))}
            </View>
            {rest.filter((p) => allowed(p.id)).length > 0 && (
              <>
                <ThemedText variant="caption" muted>
                  Other formats
                </ThemedText>
                <View style={styles.wrap}>
                  {rest.filter((p) => allowed(p.id)).map((p) => (
                    <Chip key={p.id} label={p.label} selected={draft.preset === p.id} onPress={() => choosePreset(p.id)} />
                  ))}
                </View>
              </>
            )}
          </View>

          {draft.family === 'sets' && gameWord(draft) === 'Set' && <VolleyballQuickChoices draft={draft} setField={setField} />}

          {FIELDS[draft.family].map((f) => (
            <FieldRow key={f.key} f={f} rules={draft as unknown as Record<string, unknown>} set={setField} />
          ))}

          <BarButton label={busy ? 'Saving…' : 'Save rules'} tone="primary" disabled={busy} style={{ minHeight: 60 }} onPress={() => void save(draft)} />
          {module.live_rules ? <BarButton label="Use the sport’s standard rules" disabled={busy} onPress={() => void save(null)} /> : null}
        </SheetScrollView>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, alignItems: 'center' },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: Radius.full, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  num: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  stepBtn: { width: 44, height: 44, borderRadius: Radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
