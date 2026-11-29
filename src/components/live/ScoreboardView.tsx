import { memo } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Polygon, Rect, Text as SvgText } from 'react-native-svg';

import type { BoardPicture } from '@/lib/live';

// A browser's SVG default is a serif font; phones already use their sans-serif system font.
const WEB_FONT = Platform.OS === 'web' ? "Arial, Helvetica, 'Liberation Sans', sans-serif" : undefined;

/**
 * Draws a scoreboard layout (src/lib/live/scoreboard) with react-native-svg — the same shapes the projector draws,
 * scaled to the width it is given, so the organiser's preview is what the hall shows.
 */
function ScoreboardViewImpl({ picture, style, label }: { picture: BoardPicture; style?: StyleProp<ViewStyle>; label?: string }) {
  return (
    <View
      style={[styles.frame, { aspectRatio: picture.width / picture.height, backgroundColor: picture.background }, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label ?? 'Scoreboard'}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${picture.width} ${picture.height}`}>
        <Rect x={0} y={0} width={picture.width} height={picture.height} fill={picture.background} />
        {picture.shapes.map((s, i) => {
          switch (s.k) {
            case 'rect':
              return <Rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r ?? 0} fill={s.fill ?? 'none'} stroke={s.stroke ?? 'none'} strokeWidth={s.sw ?? 0} />;
            case 'circle':
              return <Circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill={s.fill ?? 'none'} stroke={s.stroke ?? 'none'} strokeWidth={s.sw ?? 0} />;
            case 'poly':
              return <Polygon key={i} points={s.points} fill={s.fill} />;
            case 'text':
              return (
                <SvgText
                  key={i}
                  x={s.x}
                  y={s.y}
                  fontSize={s.size}
                  fontWeight={String(s.weight) as '400' | '700' | '900'}
                  fontFamily={WEB_FONT}
                  fill={s.fill}
                  textAnchor={s.anchor}
                >
                  {s.text}
                </SvgText>
              );
          }
        })}
      </Svg>
    </View>
  );
}

export const ScoreboardView = memo(ScoreboardViewImpl);

const styles = StyleSheet.create({
  frame: { width: '100%', overflow: 'hidden' },
});
