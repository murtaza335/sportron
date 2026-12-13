import { Minus, Plus } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';

import { BarButton } from '@/components/live/parts';
import { ScoreboardView } from '@/components/live/ScoreboardView';
import { SheetScrollView } from '@/components/motion/Sheet';
import { toast } from '@/components/motion/Toast';
import { BottomSheet } from '@/components/tournaments/BottomSheet';
import { SectionLabel } from '@/components/tournaments/form';
import { ThemedText } from '@/components/ui/Text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { alert } from '@/lib/alert';
import { haptics } from '@/lib/haptics';
import {
  autoShortName,
  boardHeightFor,
  boardModel,
  boardPicture,
  boardSportOf,
  changeBoard,
  PARTS_BY_SPORT,
  partShown,
  resetBoard,
  resolveBoardStyle,
  sampleBoardMatch,
  SCALE_LIMITS,
  SCALE_STEP,
  SWATCHES,
  type BoardOverrides,
  type BoardSettings,
  type BoardSport,
  type ScaleKey,
  type Swatch,
} from '@/lib/live';
import { friendlyTournamentError } from '@/lib/tournamentErrors';
import { fetchModuleEntries, fetchTournamentDetail } from '@/services/tournaments';
import { fetchShortNames, setShortName } from '@/services/tournamentsLive';
import type { TournamentEntry, TournamentModuleSummary } from '@/types';

/** Saves are sent this long after the last tap, so stepping a size up five times is one request. */
const SAVE_AFTER_MS = 500;

const SPORT_LABELS: Record<BoardSport, string> = { volleyball: 'Volleyball', basketball: 'Basketball', badminton: 'Badminton', table_tennis: 'Table tennis' };

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.chip, { borderColor: selected ? theme.accent : theme.border, backgroundColor: selected ? theme.accent : theme.backgroundElement }]}
    >
      <ThemedText style={{ color: selected ? '#fff' : theme.text, fontWeight: '700' }}>{label}</ThemedText>
    </Pressable>
  );
}

function SizeRow({ label, value, field, onChange }: { label: string; value: number; field: ScaleKey; onChange: (n: number) => void }) {
  const theme = useTheme();
  const [lo, hi] = SCALE_LIMITS[field];
  const button = (delta: number, icon: React.ReactNode, name: string) => {
    const next = Math.max(lo, Math.min(hi, value + delta));
    return (
      <Pressable
        onPress={() => {
          haptics.selection();
          onChange(next);
        }}
        disabled={next === value}
        accessibilityRole="button"
        accessibilityLabel={`${name} ${label}`}
        style={[styles.step, { borderColor: theme.border, backgroundColor: theme.background, opacity: next === value ? 0.4 : 1 }]}
      >
        {icon}
      </Pressable>
    );
  };
  return (
    <View style={styles.sizeRow}>
      <ThemedText style={{ flex: 1, fontWeight: '600' }}>{label}</ThemedText>
      {button(-SCALE_STEP, <Minus size={20} color={theme.text} />, 'Smaller')}
      <ThemedText style={styles.percent} accessibilityLabel={`${label} ${value} percent`}>
        {value}%
      </ThemedText>
      {button(SCALE_STEP, <Plus size={20} color={theme.text} />, 'Bigger')}
    </View>
  );
}

function ColourRow({ label, value, onChange }: { label: string; value: Swatch | null; onChange: (s: Swatch | null) => void }) {
  const theme = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <ThemedText variant="label" muted>
        {label}
      </ThemedText>
      <View style={styles.wrap}>
        <Chip label="Standard" selected={value == null} onPress={() => onChange(null)} />
        {(Object.keys(SWATCHES) as Swatch[]).map((s) => (
          <Pressable
            key={s}
            onPress={() => {
              haptics.selection();
              onChange(s);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${label} ${s}`}
            accessibilityState={{ selected: value === s }}
            style={[styles.swatch, { backgroundColor: SWATCHES[s], borderColor: value === s ? theme.accent : theme.border, borderWidth: value === s ? 4 : 1 }]}
          />
        ))}
      </View>
    </View>
  );
}

/** Scoreboard names for one sport's entries. Empty = the automatic short name (shown as the placeholder). */
function ShortNamesSheet({ module, onClose }: { module: TournamentModuleSummary; onClose: () => void }) {
  const theme = useTheme();
  const [rows, setRows] = useState<{ entries: TournamentEntry[]; names: Record<string, string> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const person = module.sport === 'badminton' || module.sport === 'table_tennis';

  useEffect(() => {
    let alive = true;
    Promise.all([fetchModuleEntries(module.id), fetchShortNames(module.id)])
      .then(([entries, names]) => {
        if (alive) setRows({ entries, names });
      })
      .catch((e) => {
        if (alive) setError(friendlyTournamentError(e));
      });
    return () => {
      alive = false;
    };
  }, [module.id]);

  // What has been typed but not saved yet, by entry id. Closing the sheet saves whatever is left here.
  const typed = useRef(new Map<string, { entry: TournamentEntry; text: string }>());
  const current = useRef<Record<string, string>>({});
  useEffect(() => {
    current.current = rows?.names ?? {};
  }, [rows]);

  const save = async (id: string) => {
    const pending = typed.current.get(id);
    if (!pending) return;
    typed.current.delete(id);
    const { entry, text } = pending;
    if (text.trim() === (current.current[id] ?? '')) return;
    try {
      const saved = await setShortName(id, text);
      current.current = { ...current.current, [id]: saved ?? '' };
      setRows((r) => (r ? { ...r, names: { ...r.names, [id]: saved ?? '' } } : r));
      toast('Saved', saved ? `${entry.name} shows as ${saved}.` : `${entry.name} uses the automatic name.`);
    } catch (e) {
      toast('Couldn’t save', friendlyTournamentError(e), 'error');
    }
  };

  const close = () => {
    [...typed.current.keys()].forEach((id) => void save(id));
    onClose();
  };

  return (
    <BottomSheet visible onClose={close} height="92%">
      <SheetScrollView contentContainerStyle={{ gap: Spacing.sm, paddingBottom: Spacing.xl }} keyboardShouldPersistTaps="handled">
        <ThemedText variant="heading">Short names · {module.name}</ThemedText>
        <ThemedText variant="caption" muted>
          Used when a full name doesn’t fit, or when “Short names” is chosen. Up to 14 characters; leave empty for the automatic one.
        </ThemedText>
        {error ? <ThemedText style={{ color: theme.error }}>{error}</ThemedText> : null}
        {!rows && !error ? <ActivityIndicator color={theme.accent} /> : null}
        {rows?.entries.length === 0 ? <ThemedText muted>No entries yet.</ThemedText> : null}
        {rows?.entries.map((e) => (
          <View key={e.id} style={{ gap: 4 }}>
            <ThemedText numberOfLines={1} style={{ fontWeight: '700' }}>
              {e.name}
            </ThemedText>
            <TextInput
              defaultValue={rows.names[e.id] ?? ''}
              placeholder={autoShortName(e.name, person)}
              placeholderTextColor={theme.placeholder}
              maxLength={14}
              autoCorrect={false}
              returnKeyType="done"
              onChangeText={(text) => typed.current.set(e.id, { entry: e, text })}
              onEndEditing={() => void save(e.id)}
              accessibilityLabel={`Short name for ${e.name}`}
              style={[styles.input, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.inputBackground }]}
            />
          </View>
        ))}
        <BarButton label="Done" onPress={close} />
      </SheetScrollView>
    </BottomSheet>
  );
}

/**
 * The organiser's control over what the hall sees: theme, text sizes, names, colours and visible parts, for every
 * sport or one of them, with a live preview drawn by the same code as the projector.
 */
export function ScoreboardLookSection({
  tournamentId,
  saved,
  onSave,
  bare,
}: {
  tournamentId: string;
  /** Inside a SettingsCard: no box or title of its own (the card draws them). */
  bare?: boolean;
  /** `live_display.board` as stored on the server. */
  saved: BoardSettings;
  /** Stores the whole board setting; rejects when the server refuses it. */
  onSave: (next: BoardSettings) => Promise<void>;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<BoardSettings>(saved);
  const [modules, setModules] = useState<TournamentModuleSummary[]>([]);
  const [moduleId, setModuleId] = useState<string | null>(null);
  const [previewSport, setPreviewSport] = useState<BoardSport>('volleyball');
  // preview only: a 4:3 screen gets the taller board the projector draws for it
  const [previewShape, setPreviewShape] = useState<'wide' | 'standard'>('wide');
  const [namesOpen, setNamesOpen] = useState(false);
  const [now] = useState(() => Date.now());

  // One save at a time; whatever changed meanwhile goes in the next one, so a slow reply never undoes a newer tap.
  const queued = useRef<BoardSettings | null>(null);
  const sending = useRef(false);
  const lastSaved = useRef(saved);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  const flush = async () => {
    if (sending.current) return;
    sending.current = true;
    while (queued.current) {
      const next = queued.current;
      queued.current = null;
      try {
        await onSaveRef.current(next);
        lastSaved.current = next;
      } catch (e) {
        toast('Couldn’t save the scoreboard look', friendlyTournamentError(e), 'error');
        if (!queued.current) setDraft(lastSaved.current);
      }
    }
    sending.current = false;
  };

  const update = (next: BoardSettings) => {
    setDraft(next);
    queued.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS);
  };

  // Leaving the screen mid-edit still saves the last change.
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      void flushRef.current();
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetchTournamentDetail(tournamentId)
      .then((d) => {
        if (alive) setModules(d.modules.filter((m) => boardSportOf(m.sport, m.sport_key)));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open, tournamentId]);

  const module = modules.find((m) => m.id === moduleId) ?? null;
  const sport: BoardSport = (module && boardSportOf(module.sport, module.sport_key)) || previewSport;
  const style = resolveBoardStyle(draft, moduleId);
  const change = (patch: BoardOverrides) => update(changeBoard(draft, moduleId, patch));
  const overridden = moduleId ? !!draft.modules?.[moduleId] : Object.keys(draft).some((k) => k !== 'modules');

  const picture = useMemo(() => {
    const sample = sampleBoardMatch(sport, now, undefined, moduleId ?? 'preview');
    const model = boardModel(sample.match, sample.now);
    return model ? boardPicture(model, resolveBoardStyle(draft, moduleId), boardHeightFor(previewShape === 'wide' ? 16 / 9 : 4 / 3)) : null;
  }, [sport, now, draft, moduleId, previewShape]);

  return (
    <View style={bare ? styles.bare : [styles.box, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      {!bare && (
        <ThemedText variant="label" muted>
          Scoreboard look
        </ThemedText>
      )}
      <ThemedText variant="caption" muted>
        Volleyball, basketball, badminton and table tennis. Set text sizes, names, colours and what the screen shows. Open screens change within a moment.
      </ThemedText>
      <BarButton label="Change the scoreboard look" tone="primary" onPress={() => setOpen(true)} />

      <BottomSheet visible={open} onClose={() => setOpen(false)} height="94%">
        <View style={styles.sticky}>
          {picture && <ScoreboardView picture={picture} style={[styles.preview, { borderColor: theme.border }]} label={`Preview of the ${SPORT_LABELS[sport]} scoreboard`} />}
        </View>
        <SheetScrollView contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }} keyboardShouldPersistTaps="handled">
          <View style={{ gap: 6 }}>
            <SectionLabel>Applies to</SectionLabel>
            <View style={styles.wrap}>
              <Chip label="All sports" selected={!moduleId} onPress={() => setModuleId(null)} />
              {modules.map((m) => (
                <Chip key={m.id} label={m.name} selected={moduleId === m.id} onPress={() => setModuleId(m.id)} />
              ))}
            </View>
            <ThemedText variant="caption" muted>
              Screen shape (preview only — every screen fits itself)
            </ThemedText>
            <View style={styles.wrap}>
              <Chip label="16:9" selected={previewShape === 'wide'} onPress={() => setPreviewShape('wide')} />
              <Chip label="4:3" selected={previewShape === 'standard'} onPress={() => setPreviewShape('standard')} />
            </View>
            {!moduleId && (
              <>
                <ThemedText variant="caption" muted>
                  Preview
                </ThemedText>
                <View style={styles.wrap}>
                  {(Object.keys(SPORT_LABELS) as BoardSport[]).map((s) => (
                    <Chip key={s} label={SPORT_LABELS[s]} selected={previewSport === s} onPress={() => setPreviewSport(s)} />
                  ))}
                </View>
              </>
            )}
          </View>

          <View style={{ gap: 6 }}>
            <SectionLabel>Style</SectionLabel>
            <View style={styles.wrap}>
              {(
                [
                  ['led', 'Classic LED'],
                  ['modern', 'Modern'],
                  ['light', 'Light (bright halls)'],
                ] as const
              ).map(([value, text]) => (
                <Chip key={value} label={text} selected={style.theme === value} onPress={() => change({ theme: value })} />
              ))}
            </View>
          </View>

          <View style={{ gap: Spacing.sm }}>
            <SectionLabel>Text size</SectionLabel>
            <SizeRow label="Names" field="name_scale" value={style.name_scale} onChange={(n) => change({ name_scale: n })} />
            <SizeRow label="Scores" field="score_scale" value={style.score_scale} onChange={(n) => change({ score_scale: n })} />
            <SizeRow label="Clocks" field="clock_scale" value={style.clock_scale} onChange={(n) => change({ clock_scale: n })} />
            <ThemedText variant="caption" muted>
              Text never leaves its box: a very long name stops growing, so use a short name for it.
            </ThemedText>
          </View>

          <View style={{ gap: 6 }}>
            <SectionLabel>Names</SectionLabel>
            <View style={styles.wrap}>
              <Chip label="Full names" selected={style.name_style === 'full'} onPress={() => change({ name_style: 'full' })} />
              <Chip label="Short names" selected={style.name_style === 'short'} onPress={() => change({ name_style: 'short' })} />
            </View>
            <View style={styles.switchRow}>
              <ThemedText style={{ flex: 1, fontWeight: '600' }}>CAPITAL LETTERS</ThemedText>
              <Switch value={style.uppercase} onValueChange={(v) => change({ uppercase: v })} trackColor={{ true: theme.accent }} accessibilityLabel="Capital letters" />
            </View>
            {module ? (
              <BarButton label="Edit short names" onPress={() => setNamesOpen(true)} />
            ) : (
              <ThemedText variant="caption" muted>
                Pick a sport above to edit its short names.
              </ThemedText>
            )}
          </View>

          <View style={{ gap: Spacing.sm }}>
            <SectionLabel>Colours</SectionLabel>
            <ColourRow label="Left side" value={style.colors.a} onChange={(a) => change({ colors: { a } })} />
            <ColourRow label="Right side" value={style.colors.b} onChange={(b) => change({ colors: { b } })} />
          </View>

          <View style={{ gap: 4 }}>
            <SectionLabel>{`Show on the ${SPORT_LABELS[sport].toLowerCase()} board`}</SectionLabel>
            {PARTS_BY_SPORT[sport].map(([part, text]) => (
              <View key={part} style={styles.switchRow}>
                <ThemedText style={{ flex: 1, fontWeight: '600' }}>{text}</ThemedText>
                <Switch
                  value={partShown(style, part, sport)}
                  onValueChange={(v) => change({ show: { [part]: v } })}
                  trackColor={{ true: theme.accent }}
                  accessibilityLabel={text}
                />
              </View>
            ))}
            {sport === 'basketball' && (
              <ThemedText variant="caption" muted>
                Player names appear on the public screen only while this is on. Only names and shirt numbers are shown.
              </ThemedText>
            )}
          </View>

          {overridden && (
            <BarButton
              label={moduleId ? 'Use the settings for all sports' : 'Back to the standard look'}
              tone="danger"
              onPress={() =>
                alert('Reset the look?', moduleId ? `${module?.name ?? 'This sport'} will follow the settings for all sports.` : 'Sizes, colours and parts go back to the standard.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Reset', style: 'destructive', onPress: () => update(resetBoard(draft, moduleId)) },
                ])
              }
            />
          )}
          <BarButton label="Done" onPress={() => setOpen(false)} />
        </SheetScrollView>
        {/* inside the sheet so it stacks on top of it on every platform */}
        {namesOpen && module && <ShortNamesSheet module={module} onClose={() => setNamesOpen(false)} />}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.sm },
  bare: { gap: Spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, alignItems: 'center' },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: Radius.full, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  sticky: { paddingBottom: Spacing.sm },
  preview: { borderRadius: Radius.md, borderWidth: 1 },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 48 },
  step: { width: 48, height: 44, borderRadius: Radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  percent: { minWidth: 56, textAlign: 'center', fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  swatch: { width: 40, height: 40, borderRadius: 20 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.md, fontSize: 16 },
});
