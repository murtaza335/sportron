import { useState } from 'react';
import { Image, Platform, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { WELCOME_BACKGROUNDS, type LiveWelcome } from '@/lib/live';

const mark = require('../../../live/src/logo.png');

export function WelcomePreview({ content }: { content: LiveWelcome }) {
  const [width, setWidth] = useState(0);
  const [failedPoster, setFailedPoster] = useState<string | null>(null);
  const poster = content.mode === 'image' && content.image_url !== failedPoster ? content.image_url : null;
  const unit = width * 9 / 16 / 100;
  const palette = WELCOME_BACKGROUNDS[content.background];
  const gradient = `linear-gradient(135deg, ${palette.start}, ${palette.end})`;
  const background = Platform.OS === 'web'
    ? { backgroundImage: gradient } as ViewStyle
    : { experimental_backgroundImage: gradient };
  const text = { color: palette.text, textAlign: 'center' } as const;
  const muted = { color: palette.muted };
  const uppercase = { ...text, ...muted, fontSize: 2 * unit, letterSpacing: 0.24 * unit, fontWeight: '800', textTransform: 'uppercase' } as const;
  const columns = content.guests.length > 3;

  return (
    <View
      accessibilityLabel="16 by 9 welcome screen preview"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.frame, { backgroundColor: poster ? '#090e1e' : palette.end }, !poster && background]}
    >
      {poster ? (
        <Image source={{ uri: poster }} resizeMode={content.image_fit} style={styles.fill} onError={() => setFailedPoster(poster)} />
      ) : width > 0 ? (
        <>
          {content.background === 'cover' && content.cover_url ? (
            <>
              <Image source={{ uri: content.cover_url }} resizeMode="cover" style={styles.fill} />
              <View style={[styles.fill, styles.shade]} />
            </>
          ) : null}
          <View style={[styles.copy, { gap: 1.4 * unit }]}>
            {content.logo_url ? (
              <Image source={{ uri: content.logo_url }} resizeMode="contain" style={{ width: 24 * unit, height: 12 * unit }} />
            ) : null}
            <Text allowFontScaling={false} style={uppercase}>{content.kicker}</Text>
            <Text allowFontScaling={false} style={[text, { fontSize: 7.8 * unit, lineHeight: 8.27 * unit, fontWeight: '900' }]}>
              {content.title}
            </Text>
            {content.subtitle ? (
              <Text allowFontScaling={false} style={[text, muted, { fontSize: 2.9 * unit }]}>{content.subtitle}</Text>
            ) : null}
            {content.guests.length > 0 ? (
              <View style={{ width: '100%', marginTop: 2 * unit, gap: 1.2 * unit }}>
                <Text allowFontScaling={false} style={uppercase}>{content.guests_label}</Text>
                <View style={[styles.guests, { rowGap: 1.3 * unit, columnGap: 3 * unit }]}>
                  {content.guests.map((guest, index) => (
                    <View key={index} style={{ width: columns ? '47%' : '100%' }}>
                      <Text allowFontScaling={false} style={[text, { fontSize: 2.2 * unit, fontWeight: '700' }]}>{guest.name}</Text>
                      {guest.role ? <Text allowFontScaling={false} style={[text, muted, { fontSize: 2.2 * unit }]}>{guest.role}</Text> : null}
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        </>
      ) : null}
      {width > 0 ? (
        <View style={[styles.mark, { right: width * 0.015, bottom: 1.5 * unit, gap: 0.7 * unit, paddingHorizontal: 0.9 * unit }]}>
          <Image source={mark} style={{ width: 3.8 * unit, height: 3.8 * unit }} />
          <Text allowFontScaling={false} style={{ color: '#f1f5f9', fontWeight: '900', fontSize: 2 * unit }}>Sportron</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { aspectRatio: 16 / 9, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  fill: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  shade: { backgroundColor: 'rgba(6, 12, 24, 0.75)' },
  copy: { width: '88%', alignItems: 'center', justifyContent: 'center' },
  guests: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  mark: { position: 'absolute', flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(9, 14, 30, 0.9)', borderRadius: 3 },
});
