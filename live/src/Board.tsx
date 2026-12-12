import { boardHeightFor, boardModel, boardNeedsFastTick, boardPicture, resolveBoardStyle, type BoardPicture, type LiveBoard, type LiveDisplaySettings, type LiveMatch } from '@live-engine';
import { memo, useEffect, useState } from 'react';
import { useNow } from './hooks';

const FONT = "Arial, Helvetica, 'Liberation Sans', Roboto, sans-serif";

/** The scoreboard layout as SVG: it scales to any tile or TV without re-laying anything out. */
export function Picture({ picture }: { picture: BoardPicture }) {
  return (
    <svg className="board-svg" viewBox={`0 0 ${picture.width} ${picture.height}`} preserveAspectRatio="xMidYMid meet" fontFamily={FONT}>
      <rect x="0" y="0" width={picture.width} height={picture.height} fill={picture.background} />
      {picture.shapes.map((s, i) => {
        switch (s.k) {
          case 'rect':
            return <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r} fill={s.fill ?? 'none'} stroke={s.stroke} strokeWidth={s.sw} />;
          case 'circle':
            return <circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill={s.fill ?? 'none'} stroke={s.stroke} strokeWidth={s.sw} />;
          case 'poly':
            return <polygon key={i} points={s.points} fill={s.fill} />;
          case 'text':
            return (
              <text key={i} x={s.x} y={s.y} fontSize={s.size} fontWeight={s.weight} fill={s.fill} textAnchor={s.anchor}>
                {s.text}
              </text>
            );
        }
      })}
    </svg>
  );
}

/** 10 redraws a second, only while a board shows tenths or the last seconds of a shot clock. */
function useBoardNow(match: LiveMatch, offset: number): number {
  const slow = useNow();
  const [fast, setFast] = useState(0);
  const needsFast = boardNeedsFastTick(match, Math.max(slow, fast) + offset);
  useEffect(() => {
    if (!needsFast) return;
    const t = setInterval(() => setFast(Date.now()), 100);
    return () => clearInterval(t);
  }, [needsFast]);
  // `slow` can be up to a second old when a new score arrives, so take the newest reading we have.
  return Math.max(slow, fast);
}

export interface ProBoardProps {
  match: LiveMatch;
  display: LiveDisplaySettings & Pick<NonNullable<LiveBoard['display']>, 'board'>;
  offset: number;
  /** "waiting for scorer" and similar. */
  note: string | null;
  /** The tile's width / height: the board's canvas follows it so the board fills the tile. */
  aspect: number;
}

function ProBoardView({ match, display, offset, note, aspect }: ProBoardProps) {
  const now = useBoardNow(match, offset);
  const model = boardModel(match, now + offset);
  if (!model) return null;
  const picture = boardPicture(model, resolveBoardStyle(display.board, match.module_id), boardHeightFor(aspect));
  return (
    <div className="board" style={{ background: picture.background }}>
      <Picture picture={picture} />
      {note ? <div className="board-note">{note}</div> : null}
    </div>
  );
}

export const ProBoard = memo(ProBoardView);
