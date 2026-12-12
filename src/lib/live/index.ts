// Live scoring engine — pure TypeScript (see docs/live-match/PLAN.md §5). Safe to import from the app and from live/.
export * from './types';
export * from './clock'; // includes pauseRemaining
export * from './format';
export * from './presets';
export * from './engine';
export * from './timeline';
export { summarize, type SummaryOptions } from './summary';
export { toResult, type ResultOptions } from './result';
export { isGamePoint, isMatchPoint, isDecidingGame, setsNotices, setsNeeded, gameTarget, serviceCall, memberIndex, upcomingServer, canChooseServer, type ServiceCall } from './families/sets';
export { shotRemaining, shotVisible } from './families/timed';
export { tennisSetsNeeded } from './families/tennis';
export { periodName, periodLimitMs, timeoutLimit, timeoutsAllowed, timeoutsLeft, shootoutNext, shootoutWinner, shootoutScore, inBonus, timedElapsed } from './families/timed';
export { runsNeeded, ballsLeft, maxBalls, inningsScore, inningsOvers, sideRuns } from './families/cricket';
export * from './display';
export * from './resultForm';
export * from './boardTypes';
export * from './boardState';
export * from './layout';
export * from './scoreboard';
export * from './welcome';
