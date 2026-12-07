import { StyleSheet, View } from 'react-native';

import { Banner, BarButton, ScoreHalf } from '@/components/live/parts';
import { PauseBanner, TimeoutButton, TimerBar } from '@/components/live/timers';
import type { LiveScorer } from '@/hooks/useLiveScorer';
import {
  canChooseServer,
  gameWord,
  memberIndex,
  upcomingServer,
  serviceCall,
  setsNotices,
  type LiveRosters,
  type Names,
  type SetsRules,
  type Side,
  type TennisRules,
} from '@/lib/live';
import { Spacing } from '@/constants/theme';

/** Rally sports (table tennis, badminton, squash, pickleball, volleyball) and tennis: two big halves, tap = point. */
export function RallyPanel({
  scorer,
  rules,
  names,
  rosters,
  swapped,
  disabled,
}: {
  scorer: LiveScorer;
  rules: SetsRules | TennisRules;
  names: Names;
  rosters?: LiveRosters;
  swapped: boolean;
  disabled: boolean;
}) {
  const { snap, summary, act } = scorer;
  if (snap.family !== 'sets' && snap.family !== 'tennis') return null;
  const order: Side[] = swapped ? ['b', 'a'] : ['a', 'b'];
  const isTennis = snap.family === 'tennis';
  const sideOut = rules.family === 'sets' && rules.serve === 'side_out';
  const live = snap.state === 'live';
  const unit = rules.family === 'sets' ? gameWord(rules) : 'Set';
  const sets = snap.family === 'sets' && rules.family === 'sets' ? { snap, rules } : null;
  // A doubles pair whose two players we know by name.
  const pair = sets && sets.rules.doubles && sets.rules.serveOrder && rosters?.a.length === 2 && rosters.b.length === 2 ? rosters : null;
  const playerName = (side: Side, n: 1 | 2): string =>
    pair && sets ? pair[side][memberIndex(sets.snap, side, n)].name : `${names[side]} player ${n}`;

  const half = (side: Side) => {
    const serving = summary.server === side;
    return (
      <ScoreHalf
        key={side}
        side={side}
        name={names[side]}
        big={side === 'a' ? summary.a : summary.b}
        midLabel={isTennis ? (live ? 'Games' : 'Sets') : `${unit}s`}
        mid={side === 'a' ? summary.a_mid : summary.b_mid}
        subs={side === 'a' ? summary.a_sub : summary.b_sub}
        serving={serving}
        hint={sideOut && live ? (serving ? 'Serving · tap = point' : 'Tap = side out') : undefined}
        disabled={disabled || snap.state === 'decided'}
        onAdd={() => act({ t: 'point', side })}
        onSub={isTennis ? undefined : () => act({ t: 'unpoint', side })}
        accessibilityLabel={`Point to ${names[side]}. Score ${side === 'a' ? summary.a : summary.b} to ${side === 'a' ? summary.b : summary.a}`}
      />
    );
  };

  // Before the first rally of a game (or between games) the referee can switch who serves: deciding-set toss, mistakes.
  const firstServer = sets && canChooseServer(sets.snap, sets.rules) ? upcomingServer(sets.snap, sets.rules) : null;

  const banners: { text: string; tone?: 'info' | 'warn'; action?: boolean }[] = [];
  if (sets) {
    const call = serviceCall(sets.snap, sets.rules);
    if (call) {
      const who = call.server ? playerName(call.side, call.server) : names[call.side];
      const from = call.court ? ` from the ${call.court} court` : '';
      const to = call.receiver ? ` to ${playerName(call.side === 'a' ? 'b' : 'a', call.receiver)}` : '';
      banners.push({ text: `${who} serves${from}${to}` });
    }
  }
  if (snap.state === 'break') {
    const last = snap.family === 'sets' ? snap.games[snap.games.length - 1] : snap.sets[snap.sets.length - 1];
    if (last) {
      const w: Side = last.a > last.b ? 'a' : 'b';
      banners.push({
        text: `${unit} to ${names[w]} ${last.a}–${last.b}. Tap a side to start the next ${unit.toLowerCase()}.`,
        action: true,
      });
    }
  }
  if (sets) {
    const n = setsNotices(sets.snap, sets.rules);
    if (n.toss) banners.push({ text: `Deciding ${unit.toLowerCase()}: new toss. Use ⇄ Serve if the other side serves first.`, tone: 'warn' });
    if (n.changeEnds) banners.push({ text: 'Change ends', tone: 'warn' });
    else if (n.interval) banners.push({ text: 'Interval — players may take a short break', tone: 'warn' });
    if (sets.rules.serve === 'side_out' && live && summary.line) banners.push({ text: summary.line });
  }

  return (
    <View style={styles.flex}>
      {sets?.rules.clock && (
        <TimerBar
          clock={sets.snap.setClock}
          label={sets.rules.clock === 'set' ? `${unit} time` : 'Match time'}
          disabled={disabled || snap.state === 'decided'}
          onStart={() => act({ t: 'clockStart', at: Date.now() })}
          onStop={() => act({ t: 'clockStop', at: Date.now() })}
        />
      )}
      {sets && <PauseBanner pause={sets.snap.pause} names={names} disabled={disabled} onEnd={() => act({ t: 'endPause' })} />}
      <View style={styles.row}>{order.map(half)}</View>
      {sets && sets.rules.timeoutsPerSet != null && (
        <View style={styles.strip}>
          {order.map((side) => (
            <TimeoutButton
              key={side}
              side={side}
              name={names[side]}
              left={Math.max(0, sets.rules.timeoutsPerSet! - (sets.snap.timeouts?.[side] ?? 0))}
              disabled={disabled || !live}
              onTake={(s) => act({ t: 'takeTimeout', side: s, at: Date.now() })}
              onUndo={(s) => act({ t: 'timeout', side: s, delta: -1 })}
            />
          ))}
        </View>
      )}
      {firstServer && (
        <View style={styles.strip}>
          <BarButton
            label={`⇄ Serve: ${names[firstServer]}`}
            accessibilityLabel={`${names[firstServer]} serves first. Tap to give the serve to the other side`}
            disabled={disabled}
            style={styles.flex}
            onPress={() => act({ t: 'setServer', side: firstServer === 'a' ? 'b' : 'a' })}
          />
        </View>
      )}
      {pair && sets && (
        <View style={styles.strip}>
          {order.map((side) => (
            <BarButton
              key={side}
              label={`⇄ ${playerName(side, 1)} first`}
              accessibilityLabel={`${playerName(side, 1)} is player 1 of ${names[side]}. Tap to swap the pair`}
              disabled={disabled}
              style={styles.flex}
              onPress={() => act({ t: 'swapPlayers', side })}
            />
          ))}
        </View>
      )}
      {banners.length > 0 && (
        <View style={styles.banners}>
          {banners.map((b, i) => (
            <Banner key={i} text={b.text} tone={b.tone} actionLabel={b.action && scorer.canUndo ? 'Undo' : undefined} onAction={scorer.undo} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flex: 1, flexDirection: 'row', marginTop: Spacing.xs },
  banners: { gap: Spacing.xs, padding: Spacing.sm },
  strip: { flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.sm, paddingTop: Spacing.xs },
});
