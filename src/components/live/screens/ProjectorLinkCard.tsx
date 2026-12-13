import { useState, type Dispatch, type SetStateAction } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { BarButton } from '@/components/live/parts';
import { SwitchRow, screenStyles as styles } from '@/components/live/screens/parts';
import { SheetScrollView } from '@/components/motion/Sheet';
import { toast } from '@/components/motion/Toast';
import { BottomSheet } from '@/components/tournaments/BottomSheet';
import { ThemedText } from '@/components/ui/Text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { alert } from '@/lib/alert';
import { share } from '@/lib/share';
import { friendlyTournamentError } from '@/lib/tournamentErrors';
import { setLiveCode, setLivePublic } from '@/services/tournamentsLive';
import type { LiveSettings } from '@/types';

/** The projector link: on/off, address + code, Share, and the change-link sheet. */
export function ProjectorLinkCard({ tournamentId, settings, setSettings }: {
  tournamentId: string;
  settings: LiveSettings;
  setSettings: Dispatch<SetStateAction<LiveSettings | null>>;
}) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [codeSheet, setCodeSheet] = useState(false);
  const [custom, setCustom] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const url = `${settings.base_url.replace(/\/$/, '')}/${settings.live_code}`;

  const toggleLink = (on: boolean) => {
    const run = async () => {
      setBusy(true);
      try {
        const r = await setLivePublic(tournamentId, on);
        setSettings((s) => (s ? { ...s, live_public: r.live_public, live_code: r.live_code } : s));
      } catch (e) {
        toast('Couldn’t change the link', friendlyTournamentError(e), 'error');
      } finally {
        setBusy(false);
      }
    };
    if (on) void run();
    else
      alert('Turn off the projector link?', 'Screens showing it will stop updating. You can turn it back on any time — the link stays the same.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Turn off', style: 'destructive', onPress: () => void run() },
      ]);
  };

  const changeCode = async (code: string | null) => {
    setBusy(true);
    setCodeError(null);
    try {
      const next = await setLiveCode(tournamentId, code);
      setSettings((s) => (s ? { ...s, live_code: next } : s));
      setCodeSheet(false);
      setCustom('');
      toast('Link changed', 'The old link has stopped working.');
    } catch (e) {
      setCodeError(friendlyTournamentError(e));
    } finally {
      setBusy(false);
    }
  };

  const confirmChange = (code: string | null) =>
    alert('Change the link?', 'The old link stops working. Screens using it will need the new one.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Change link', style: 'destructive', onPress: () => void changeCode(code) },
    ]);

  const customValid = /^[a-z0-9][a-z0-9-]{2,22}[a-z0-9]$/.test(custom);

  const input = [styles.input, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.inputBackground }];

  return (
    <>
    <View style={[styles.box, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      <SwitchRow
        label="Projector link"
        hint="Show live scores on a big screen at the venue. No sign-in needed to view it."
        value={settings.live_public}
        onChange={(v) => !busy && toggleLink(v)}
      />

      {settings.live_public && (
        <>
          <View style={[local.linkBox, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <ThemedText variant="caption" muted>
              Open this on the venue PC and press F11
            </ThemedText>
            <ThemedText selectable style={{ fontWeight: '800', fontSize: 16 }}>
              {url}
            </ThemedText>
            <ThemedText variant="caption" muted>
              Code
            </ThemedText>
            <ThemedText selectable style={{ fontWeight: '900', fontSize: 30, letterSpacing: 2 }}>
              {settings.live_code}
            </ThemedText>
            <ThemedText variant="caption" muted>
              One screen per court: add ?court=Court 1 to the link.
            </ThemedText>
          </View>
          <View style={styles.row}>
            <BarButton label="Share link" style={{ flex: 1 }} onPress={() => share({ message: `Live scores screen: ${url}`, url })} />
            <BarButton label="Change link" style={{ flex: 1 }} onPress={() => { setCodeError(null); setCodeSheet(true); }} />
          </View>
        </>
      )}
    </View>

    <BottomSheet visible={codeSheet} onClose={() => setCodeSheet(false)}>
      <SheetScrollView contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.lg }} keyboardShouldPersistTaps="handled">
        <ThemedText variant="heading">Change the link</ThemedText>
        <ThemedText muted>The old link stops working straight away.</ThemedText>
        <BarButton label="New random link" disabled={busy} onPress={() => confirmChange(null)} />
        <ThemedText variant="label" muted>
          Or choose your own
        </ThemedText>
        <TextInput
          value={custom}
          onChangeText={(t) => {
            setCustom(t.toLowerCase().replace(/[^a-z0-9-]/g, ''));
            setCodeError(null);
          }}
          placeholder="e.g. seecs-open"
          placeholderTextColor={theme.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={24}
          style={input}
        />
        <ThemedText variant="caption" muted>
          4–24 letters, numbers or dashes. {settings.base_url.replace(/\/$/, '')}/{custom || 'your-link'}
        </ThemedText>
        {codeError ? <ThemedText style={{ color: theme.error, fontWeight: '600' }}>{codeError}</ThemedText> : null}
        <BarButton label="Use this link" tone="primary" disabled={busy || !customValid} onPress={() => confirmChange(custom)} />
      </SheetScrollView>
    </BottomSheet>
    </>
  );
}

const local = StyleSheet.create({
  linkBox: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md, gap: 2 },
});
