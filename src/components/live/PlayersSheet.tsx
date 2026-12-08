import { StyleSheet, View } from 'react-native';

import { BarButton } from '@/components/live/parts';
import { SheetScrollView } from '@/components/motion/Sheet';
import { BottomSheet } from '@/components/tournaments/BottomSheet';
import { ThemedText } from '@/components/ui/Text';
import { SideColors } from '@/constants/liveColors';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { LivePlayer, Side, TimedRules, TimedSnapshot } from '@/lib/live';

/**
 * One side's roster while scoring basketball: credit points or a foul to a player. Points and fouls recorded here
 * also count for the team, so the scorer taps once, not twice.
 */
export function PlayersSheet({
  visible,
  side,
  teamName,
  roster,
  snap,
  rules,
  onScore,
  onFoul,
  onClose,
}: {
  visible: boolean;
  side: Side;
  teamName: string;
  roster: LivePlayer[];
  snap: TimedSnapshot;
  rules: TimedRules;
  onScore: (side: Side, player: string, value: number) => void;
  onFoul: (side: Side, player: string, delta: number) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const max = rules.maxPlayerFouls ?? 5;
  return (
    <BottomSheet visible={visible} onClose={onClose} height="92%">
      <SheetScrollView contentContainerStyle={styles.content}>
        <ThemedText variant="heading" style={{ color: SideColors[side].fg }}>
          {teamName}
        </ThemedText>
        <ThemedText variant="caption" muted>
          Points and fouls here also count for the team. Use −1 to correct a mistake.
        </ThemedText>
        {roster.length === 0 && (
          <ThemedText muted>No players listed. Add them to the team entry to track fouls and points.</ThemedText>
        )}
        {roster.map((p) => {
          const stat = snap.players?.[p.id] ?? { s: side, f: 0, p: 0 };
          const out = stat.f >= max;
          return (
            <View key={p.id} style={[styles.row, { borderColor: out ? theme.error : theme.border, backgroundColor: theme.backgroundElement }]}>
              <View style={styles.head}>
                <ThemedText style={styles.number}>{p.number ?? '–'}</ThemedText>
                <ThemedText numberOfLines={1} style={{ flex: 1, fontWeight: '700' }}>
                  {p.name}
                  {p.captain ? ' (C)' : ''}
                </ThemedText>
                <ThemedText style={{ fontWeight: '800', color: out ? theme.error : theme.text }}>
                  {stat.f} {stat.f === 1 ? 'foul' : 'fouls'} · {stat.p} pts
                </ThemedText>
              </View>
              {out && (
                <ThemedText variant="caption" style={{ color: theme.error, fontWeight: '800' }}>
                  Fouled out — must leave the game
                </ThemedText>
              )}
              <View style={styles.buttons}>
                {rules.buttons.map((v) => (
                  <BarButton
                    key={v}
                    label={`+${v}`}
                    disabled={out || snap.state === 'decided'}
                    style={styles.btn}
                    accessibilityLabel={`${v} points to ${p.name}`}
                    onPress={() => {
                      onScore(side, p.id, v);
                      onClose();
                    }}
                  />
                ))}
                <BarButton
                  label="Foul"
                  tone="primary"
                  disabled={out}
                  style={styles.btn}
                  accessibilityLabel={`Foul on ${p.name}`}
                  onPress={() => {
                    onFoul(side, p.id, 1);
                    onClose();
                  }}
                />
              </View>
              {(stat.f > 0 || stat.p > 0) && (
                <View style={styles.buttons}>
                  {stat.p > 0 && <BarButton label="−1 point" style={styles.btn} onPress={() => onScore(side, p.id, -1)} />}
                  {stat.f > 0 && <BarButton label="−1 foul" style={styles.btn} onPress={() => onFoul(side, p.id, -1)} />}
                </View>
              )}
            </View>
          );
        })}
        <BarButton label="Close" onPress={onClose} />
      </SheetScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: Spacing.sm, paddingBottom: Spacing.xl },
  row: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm, gap: Spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  number: { minWidth: 34, fontSize: 22, lineHeight: 28, fontWeight: '900', textAlign: 'center' },
  buttons: { flexDirection: 'row', gap: Spacing.xs },
  btn: { flex: 1, paddingHorizontal: Spacing.xs },
});
