import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { ThemedText } from '@/components/ui/Text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export const HOLD_OPTIONS = [
  { value: 30, label: '30 s' },
  { value: 60, label: '1 min' },
  { value: 120, label: '2 min' },
  { value: 300, label: '5 min' },
];

/** Screen shapes the preview can show: most halls are 16:9, older screens are close to 4:3. */
export const SCREEN_SHAPES = [
  { value: 16 / 9, label: '16:9 screen' },
  { value: 4 / 3, label: '4:3 screen' },
];

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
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

export function SwitchRow({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.switchRow}>
      <View style={{ flex: 1 }}>
        <ThemedText style={{ fontWeight: '600' }}>{label}</ThemedText>
        {hint ? (
          <ThemedText variant="caption" muted>
            {hint}
          </ThemedText>
        ) : null}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: theme.accent }} accessibilityLabel={label} />
    </View>
  );
}

export const screenStyles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.sm },
  bare: { gap: Spacing.sm },
  row: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  courtRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.md, fontSize: 16 },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  preview: { aspectRatio: 16 / 9, borderRadius: Radius.md, borderWidth: 1, padding: 8, gap: 4, overflow: 'hidden' },
  pvTitle: { color: '#fff', fontWeight: '800', fontSize: 11, textAlign: 'center' },
  pvGrid: { flex: 1, gap: 4 },
  pvRow: { flex: 1, flexDirection: 'row', gap: 4 },
  pvTile: { flex: 1, backgroundColor: '#161A22', borderRadius: 6, padding: 4, justifyContent: 'center' },
  pvCourt: { color: '#94A3B8', fontSize: 8, fontWeight: '800' },
  pvName: { color: '#E2E8F0', fontSize: 8, fontWeight: '700' },
  pvScore: { color: '#fff', fontSize: 10, fontWeight: '900' },
  pvFoot: { color: '#94A3B8', fontSize: 8, textAlign: 'center' },
});

const styles = StyleSheet.create({
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: Radius.full, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44 },
});
