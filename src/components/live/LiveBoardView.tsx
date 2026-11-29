import { useKeepAwake } from 'expo-keep-awake';
import { Maximize2, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScoreboardView } from '@/components/live/ScoreboardView';
import { ThemedText } from '@/components/ui/Text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { boardModel, boardNeedsFastTick, boardPicture, resolveBoardStyle, type BoardPicture, type LiveMatchDetail } from '@/lib/live';

/** Redraw rate follows what moves: tenths ten times a second, clocks twice, otherwise a slow heartbeat. */
function useBoardPicture(match: LiveMatchDetail, serverOffsetMs: number): BoardPicture | null {
  const updated = match.updated_at ? Date.parse(match.updated_at) : 0;
  const [now, setNow] = useState(0);
  const serverNow = now ? now + serverOffsetMs : updated; // before the first tick: the pushed state as it was
  const moving = !!(match.summary?.clock?.running || match.summary?.pause || match.summary?.shot?.running);
  const interval = boardNeedsFastTick(match, serverNow) ? 100 : moving ? 500 : 5000;
  const live = match.state !== 'finished';
  useEffect(() => {
    if (!live) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, interval);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [interval, live, match.seq]);
  const model = boardModel(match, Math.max(serverNow, updated));
  return model ? boardPicture(model, resolveBoardStyle(match.board_style, match.module_id)) : null;
}

/** The board turned sideways to fill a phone held upright. */
function FullScreen({ picture, label, onClose }: { picture: BoardPicture; label: string; onClose: () => void }) {
  useKeepAwake();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const rotate = height > width;
  const longSide = (rotate ? height : width) - (rotate ? insets.top + insets.bottom : insets.left + insets.right);
  const shortSide = (rotate ? width : height) - (rotate ? 0 : insets.top + insets.bottom);
  const boardWidth = Math.min(longSide, (shortSide * picture.width) / picture.height);
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <Pressable style={[styles.full, { backgroundColor: picture.background }]} onPress={onClose} accessibilityLabel="Close full screen">
        <View style={{ width: boardWidth, transform: rotate ? [{ rotate: '90deg' }] : [] }}>
          <ScoreboardView picture={picture} label={label} />
        </View>
        <View style={[styles.close, { top: insets.top + Spacing.sm }]} pointerEvents="none">
          <X size={22} color="#fff" />
        </View>
      </Pressable>
    </Modal>
  );
}

/** The professional scoreboard on the live match screen, in the organiser's chosen look. */
export function LiveBoardView({ match, serverOffsetMs }: { match: LiveMatchDetail; serverOffsetMs: number }) {
  const theme = useTheme();
  const [full, setFull] = useState(false);
  const picture = useBoardPicture(match, serverOffsetMs);
  if (!picture) return null;
  const s = match.summary;
  const label = `Scoreboard. ${match.a?.name ?? 'Side A'} ${s?.a ?? ''}, ${match.b?.name ?? 'Side B'} ${s?.b ?? ''}. ${s?.line ?? ''}`;
  return (
    <View style={{ gap: Spacing.sm }}>
      <Pressable onPress={() => setFull(true)} accessibilityRole="button" accessibilityHint="Opens full screen">
        <ScoreboardView picture={picture} label={label} style={[styles.board, { borderColor: theme.border }]} />
      </Pressable>
      <Pressable onPress={() => setFull(true)} accessibilityRole="button" style={styles.expand} hitSlop={8}>
        <Maximize2 size={18} color={theme.accent} />
        <ThemedText style={{ color: theme.accent, fontWeight: '700' }}>Full screen</ThemedText>
      </Pressable>
      {full && <FullScreen picture={picture} label={label} onClose={() => setFull(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  board: { borderRadius: Radius.md, borderWidth: 1 },
  expand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 36 },
  full: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  close: { position: 'absolute', right: Spacing.md, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(120,120,120,0.45)', alignItems: 'center', justifyContent: 'center' },
});
