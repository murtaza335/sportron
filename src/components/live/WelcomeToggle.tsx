import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { toast } from '@/components/motion/Toast';
import { ThemedText } from '@/components/ui/Text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { alert } from '@/lib/alert';
import { requireAuth } from '@/lib/requireAuth';
import { friendlyTournamentError } from '@/lib/tournamentErrors';
import { setWelcomeEnabled } from '@/services/tournamentsLive';

interface Props {
  tournamentId: string;
  tournamentName?: string;
  value: boolean;
  onChanged: (enabled: boolean) => void;
}

export function WelcomeToggle({ tournamentId, tournamentName, value, onChanged }: Props) {
  const theme = useTheme();
  const [pending, setPending] = useState(false);

  const change = async (next: boolean) => {
    if (pending || !requireAuth()) return;
    setPending(true);
    try {
      const enabled = await setWelcomeEnabled(tournamentId, next);
      onChanged(enabled);
      toast(enabled ? 'Welcome screen on' : 'Welcome screen off');
    } catch (e) {
      alert('Couldn’t change the welcome screen', friendlyTournamentError(e));
    } finally {
      setPending(false);
    }
  };

  return (
    <View style={[styles.row, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <View style={styles.label}>
        {tournamentName ? <ThemedText style={styles.name}>{tournamentName}</ThemedText> : null}
        <ThemedText variant={tournamentName ? 'caption' : 'body'} muted={!!tournamentName}>
          Welcome screen on TV · {value ? 'On' : 'Off'}
        </ThemedText>
      </View>
      <Switch
        accessibilityLabel={tournamentName ? `Welcome screen on TV for ${tournamentName}` : 'Welcome screen on TV'}
        trackColor={{ true: theme.accent }}
        value={value}
        disabled={pending}
        onValueChange={(next) => void change(next)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm },
  label: { flex: 1, paddingLeft: Spacing.xs },
  name: { fontWeight: '700' },
});
