import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BarButton } from '@/components/live/parts';
import { ThemedText } from '@/components/ui/Text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTicker } from '@/hooks/useTicker';
import { haptics } from '@/lib/haptics';
import {
  clockElapsed,
  formatClock,
  pauseRemaining,
  shotRemaining,
  type ClockState,
  type Names,
  type Pause,
  type Side,
  type TimedRules,
  type TimedSnapshot,
} from '@/lib/live';

/** Timeout / interval countdown on the referee screen. Buzzes at zero; hidden once it has run out. */
export function PauseBanner({ pause, names, onEnd, disabled }: { pause: Pause | null | undefined; names: Names; onEnd: () => void; disabled?: boolean }) {
  const theme = useTheme();
  const now = useTicker(!!pause, 250);
  const at = now || pause?.startedAt || 0;
  const left = pauseRemaining(pause, at);
  // Buzz once when a countdown we watched running reaches zero (not for one that was already over).
  const watched = useRef<number | null>(null);
  useEffect(() => {
    if (!pause || !now) return;
    if (left > 0) watched.current = pause.startedAt;
    else if (watched.current === pause.startedAt) {
      watched.current = null;
      haptics.warning();
    }
  }, [pause, left, now]);
  if (!pause || left <= 0) return null;
  const title = pause.kind === 'timeout' ? `Timeout${pause.side ? ` · ${names[pause.side]}` : ''}` : 'Interval';
  return (
    <View style={[styles.pause, { borderColor: theme.warning }]} accessibilityLiveRegion="polite">
      <ThemedText numberOfLines={1} style={{ flex: 1, fontWeight: '800' }}>
        {title}
      </ThemedText>
      <ThemedText style={styles.pauseTime} accessibilityLabel={`${title}, ${Math.ceil(left / 1000)} seconds left`}>
        {formatClock(pause.seconds * 1000 - left, 'down', pause.seconds * 1000)}
      </ThemedText>
      {!disabled && <BarButton label="End" onPress={onEnd} />}
    </View>
  );
}

/** The volleyball set timer / racket match timer with a manual start and stop. */
export function TimerBar({
  clock,
  label,
  onStart,
  onStop,
  disabled,
}: {
  clock: ClockState | undefined;
  label: string;
  onStart: () => void;
  onStop: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const running = !!clock?.running;
  const now = useTicker(running, 500);
  const text = formatClock(clock ? clockElapsed(clock, now || clock.ref) : 0, 'up', null);
  return (
    <View style={[styles.bar, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <ThemedText variant="label" muted>
        {label}
      </ThemedText>
      <ThemedText style={styles.barTime} accessibilityLabel={`${label} ${text}`}>
        {text}
      </ThemedText>
      <BarButton label={running ? 'Stop' : 'Start'} disabled={disabled} onPress={running ? onStop : onStart} />
    </View>
  );
}

/** Shot clock with the two reset buttons. Runs and stops with the game clock. */
export function ShotClockBar({
  snap,
  rules,
  onReset,
  disabled,
}: {
  snap: TimedSnapshot;
  rules: TimedRules;
  onReset: (seconds: number) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const running = !!snap.shot?.running;
  const now = useTicker(running, 100);
  const left = shotRemaining(snap, now || snap.shot?.ref || 0);
  const expired = running && left === 0;
  useEffect(() => {
    if (expired) haptics.error();
  }, [expired]);
  if (!rules.shotClock || left == null) return null;
  const text = left < 5000 ? (Math.ceil(left / 100) / 10).toFixed(1) : String(Math.ceil(left / 1000));
  const resets = [rules.shotClock, ...(rules.shotClockShort ? [rules.shotClockShort] : [])];
  return (
    <View style={[styles.bar, { backgroundColor: theme.backgroundElement, borderColor: expired ? theme.error : theme.border }]}>
      <ThemedText variant="label" muted>
        Shot
      </ThemedText>
      <ThemedText style={[styles.barTime, expired && { color: theme.error }]} accessibilityLabel={`Shot clock ${text} seconds`}>
        {text}
      </ThemedText>
      <View style={styles.resets}>
        {resets.map((s) => (
          <BarButton key={s} label={`Reset ${s}`} disabled={disabled} onPress={() => onReset(s)} />
        ))}
      </View>
    </View>
  );
}

/** Tap = take a timeout (starts its countdown). Hold = take one back. */
export function TimeoutButton({
  name,
  side,
  left,
  onTake,
  onUndo,
  disabled,
  compact,
}: {
  name: string;
  side: Side;
  /** Timeouts the side can still take. */
  left: number | null;
  onTake: (side: Side) => void;
  onUndo: (side: Side) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const theme = useTheme();
  const none = left === 0;
  const status = left == null ? '' : none ? 'all used' : `${left} left`;
  return (
    <Pressable
      disabled={disabled}
      onPress={() => {
        if (none) {
          haptics.error();
          return;
        }
        haptics.medium();
        onTake(side);
      }}
      onLongPress={() => {
        haptics.medium();
        onUndo(side);
      }}
      accessibilityRole="button"
      accessibilityLabel={`Timeout for ${name}, ${status}. Hold to take one back`}
      style={({ pressed }) => [
        styles.timeout,
        {
          backgroundColor: none ? 'rgba(245,158,11,0.2)' : theme.backgroundElement,
          borderColor: none ? theme.warning : theme.border,
          opacity: disabled ? 0.4 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <ThemedText numberOfLines={1} style={{ fontWeight: '800' }}>
        {compact ? 'Timeout' : `Timeout ${name}`}
      </ThemedText>
      {status ? (
        <ThemedText variant="caption" muted>
          {status}
        </ThemedText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pause: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginHorizontal: Spacing.sm, marginTop: Spacing.xs, paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: Radius.md, borderWidth: 2, backgroundColor: 'rgba(245,158,11,0.16)' },
  pauseTime: { fontSize: 32, lineHeight: 38, fontWeight: '900', fontVariant: ['tabular-nums'] },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm, marginHorizontal: Spacing.sm, marginTop: Spacing.xs, paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: Radius.md, borderWidth: 1 },
  barTime: { fontSize: 30, lineHeight: 36, fontWeight: '900', fontVariant: ['tabular-nums'], minWidth: 72, textAlign: 'center' },
  resets: { flexDirection: 'row', gap: Spacing.xs },
  timeout: { flex: 1, minWidth: 0, minHeight: 52, paddingHorizontal: Spacing.md, borderRadius: Radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
