import { ChevronDown } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from 'react-native-reanimated';

import { Collapsible } from '@/components/motion/Collapsible';
import { PressableScale } from '@/components/motion/PressableScale';
import { ThemedText } from '@/components/ui/Text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Duration } from '@/lib/motion';

/**
 * A collapsible settings card: title + one-line summary + chevron. Controlled (`open` / `onToggle`) so the page can
 * guard a collapse that would throw away unsaved work. Closed content is unmounted (see `Collapsible`).
 */
export function SettingsCard({ title, summary, open, onToggle, children }: {
  title: string;
  summary?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const chevron = useAnimatedStyle(() => ({
    transform: [{ rotate: reduced ? (open ? '180deg' : '0deg') : withTiming(open ? '180deg' : '0deg', { duration: Duration.base }) }],
  }));

  return (
    <View style={[styles.card, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      <PressableScale
        onPress={onToggle}
        haptic="selection"
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={summary ? `${title}. ${summary}` : title}
        style={styles.head}
      >
        <View style={{ flex: 1 }}>
          <ThemedText style={{ fontWeight: '700' }}>{title}</ThemedText>
          {summary ? (
            <ThemedText variant="caption" muted numberOfLines={1}>
              {summary}
            </ThemedText>
          ) : null}
        </View>
        <Animated.View style={chevron}>
          <ChevronDown size={20} color={theme.textSecondary} />
        </Animated.View>
      </PressableScale>
      <Collapsible open={open} style={styles.body}>
        {children}
      </Collapsible>
    </View>
  );
}

// Flat on Android (no elevation): this card sits in the page flow and fades with the screen.
const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: Radius.md, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.md, minHeight: 56 },
  body: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.md },
});
