import { ChevronDown, ChevronUp, Plus, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { BarButton } from '@/components/live/parts';
import { Chip, HOLD_OPTIONS, SCREEN_SHAPES, screenStyles as styles } from '@/components/live/screens/parts';
import { ThemedText } from '@/components/ui/Text';
import { useTheme } from '@/hooks/use-theme';
import { gridFor, resolveLiveDisplay, type LiveDisplaySettings } from '@/lib/live';
import type { LiveSettings } from '@/types';

/**
 * A miniature of the projector in the chosen screen shape, drawn with the same layout rule the hall uses. The title
 * and footer rows take about an eighth of the height, so the tiles share a slightly wider area than the screen.
 */
function Preview({ d, title, shape }: { d: LiveDisplaySettings; title: string; shape: number }) {
  const theme = useTheme();
  const courts = d.courts.length ? d.courts : ['Court 1', 'Court 2', 'Court 3'];
  const g = gridFor(Math.min(courts.length, d.max_per_page), d.layout, shape / 0.86);
  const tiles = courts.slice(0, d.max_per_page);
  return (
    <View style={[styles.preview, { aspectRatio: shape, backgroundColor: '#0B0D12', borderColor: theme.border }]}>
      <ThemedText numberOfLines={1} style={styles.pvTitle}>
        {d.title || title}
      </ThemedText>
      <View style={styles.pvGrid}>
        {Array.from({ length: g.rows }).map((_, r) => (
          <View key={r} style={styles.pvRow}>
            {Array.from({ length: g.cols }).map((__, c) => {
              const name = tiles[r * g.cols + c];
              return (
                <View key={c} style={[styles.pvTile, { opacity: name ? 1 : 0 }]}>
                  <ThemedText style={styles.pvCourt}>{d.show_court ? name : ''}</ThemedText>
                  <ThemedText style={styles.pvName}>Ali Khan{d.show_school ? ' · School' : ''}</ThemedText>
                  <ThemedText style={styles.pvScore}>21 · 14   17</ThemedText>
                  <ThemedText style={styles.pvName}>Usman Tariq</ThemedText>
                  <ThemedText style={styles.pvScore}>18 · 21   15</ThemedText>
                </View>
              );
            })}
          </View>
        ))}
      </View>
      <ThemedText numberOfLines={1} style={styles.pvFoot}>
        {[d.show_up_next ? 'Up next · 4:30 Hamza vs Faraz' : null, d.show_app_promo ? 'Follow live in the Sportron app' : null].filter(Boolean).join('   ·   ')}
      </ThemedText>
    </View>
  );
}

/** Courts & layout: pinned courts, layout, courts per screen, final hold and a live preview. */
export function CourtsLayoutCard({ tournamentName, settings, patch, bare }: {
  tournamentName: string;
  settings: LiveSettings;
  patch: (p: Partial<LiveDisplaySettings>) => Promise<void>;
  /** No own border / title: used inside a SettingsCard that already has them. */
  bare?: boolean;
}) {
  const theme = useTheme();
  const [previewShape, setPreviewShape] = useState(SCREEN_SHAPES[0].value);
  const [courtInput, setCourtInput] = useState('');
  const display = resolveLiveDisplay(settings.live_display);

  const moveCourt = (i: number, d: number) => {
    const list = display.courts.slice();
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    void patch({ courts: list });
  };
  const addCourt = (name: string) => {
    const n = name.trim();
    if (!n || display.courts.some((c) => c.toLowerCase() === n.toLowerCase()) || display.courts.length >= 12) return;
    void patch({ courts: [...display.courts, n] });
    setCourtInput('');
  };


  const input = [styles.input, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.inputBackground }];

  return (
    <View style={bare ? styles.bare : [styles.box, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      {!bare && (
        <ThemedText variant="label" muted>
          Courts & layout
        </ThemedText>
      )}
      <ThemedText variant="caption" muted>
        Pinned courts always keep their place on the screen, in this order.
      </ThemedText>
      {display.courts.map((c, i) => (
        <View key={c} style={styles.courtRow}>
          <ThemedText style={{ flex: 1, fontWeight: '700' }}>{c}</ThemedText>
          <Pressable onPress={() => moveCourt(i, -1)} hitSlop={8} accessibilityLabel={`Move ${c} up`} style={styles.iconBtn}>
            <ChevronUp size={20} color={theme.text} />
          </Pressable>
          <Pressable onPress={() => moveCourt(i, 1)} hitSlop={8} accessibilityLabel={`Move ${c} down`} style={styles.iconBtn}>
            <ChevronDown size={20} color={theme.text} />
          </Pressable>
          <Pressable onPress={() => void patch({ courts: display.courts.filter((x) => x !== c) })} hitSlop={8} accessibilityLabel={`Remove ${c}`} style={styles.iconBtn}>
            <X size={20} color={theme.error} />
          </Pressable>
        </View>
      ))}
      <View style={styles.row}>
        <TextInput
          value={courtInput}
          onChangeText={setCourtInput}
          onSubmitEditing={() => addCourt(courtInput)}
          placeholder="Add a court, e.g. Court 4"
          placeholderTextColor={theme.placeholder}
          maxLength={40}
          style={[...input, { flex: 1 }]}
        />
        <BarButton label="Add" icon={<Plus size={18} color={theme.text} />} onPress={() => addCourt(courtInput)} />
      </View>
      {display.courts.length === 0 && (
        <BarButton label="Add Court 1–3" onPress={() => void patch({ courts: ['Court 1', 'Court 2', 'Court 3'] })} />
      )}

      <ThemedText variant="label" muted>
        Layout
      </ThemedText>
      <View style={styles.wrap}>
        {(['auto', 'row', 'grid'] as const).map((l) => (
          <Chip key={l} label={l === 'auto' ? 'Auto' : l === 'row' ? 'Side by side' : 'Grid'} selected={display.layout === l} onPress={() => void patch({ layout: l })} />
        ))}
      </View>
      <ThemedText variant="label" muted>
        Courts per screen
      </ThemedText>
      <View style={styles.wrap}>
        {[2, 3, 4, 6, 8].map((n) => (
          <Chip key={n} label={String(n)} selected={display.max_per_page === n} onPress={() => void patch({ max_per_page: n })} />
        ))}
      </View>
      <ThemedText variant="label" muted>
        Keep FINAL on the court for
      </ThemedText>
      <View style={styles.wrap}>
        {HOLD_OPTIONS.map((o) => (
          <Chip key={o.value} label={o.label} selected={display.final_hold_seconds === o.value} onPress={() => void patch({ final_hold_seconds: o.value })} />
        ))}
      </View>
      <ThemedText variant="label" muted>
        Preview
      </ThemedText>
      <View style={styles.wrap}>
        {SCREEN_SHAPES.map((s) => (
          <Chip key={s.label} label={s.label} selected={previewShape === s.value} onPress={() => setPreviewShape(s.value)} />
        ))}
      </View>
      <Preview d={display} title={tournamentName} shape={previewShape} />
      <ThemedText variant="caption" muted>
        The screen fits itself: courts are arranged and scoreboards stretched to fill whatever screen the link is opened on.
      </ThemedText>
    </View>
  );
}
