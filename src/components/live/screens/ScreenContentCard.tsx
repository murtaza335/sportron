import { useRef } from 'react';
import { TextInput, View } from 'react-native';

import { SwitchRow, screenStyles as styles } from '@/components/live/screens/parts';
import { ThemedText } from '@/components/ui/Text';
import { useTheme } from '@/hooks/use-theme';
import { useTournamentFields } from '@/hooks/useTournamentFields';
import { resolveLiveDisplay, type LiveDisplaySettings } from '@/lib/live';
import type { LiveSettings } from '@/types';

/** "What the screen shows": which details appear on the projector, plus its title. */
export function ScreenContentCard({ tournamentId, tournamentName, settings, patch, bare }: {
  tournamentId: string;
  tournamentName: string;
  settings: LiveSettings;
  patch: (p: Partial<LiveDisplaySettings>) => Promise<void>;
  /** No own border / title: used inside a SettingsCard that already has them. */
  bare?: boolean;
}) {
  const theme = useTheme();
  const { fields } = useTournamentFields(tournamentId);
  const display = resolveLiveDisplay(settings.live_display);
  const publicFields = fields.filter((f) => f.is_public && !f.is_core && !f.archived_at);
  // Saved on end-editing AND on blur, so collapsing the card while the field is focused still saves.
  const typed = useRef<string | null>(null);
  const sent = useRef<string | null>(null);
  const commitTitle = () => {
    if (typed.current === null) return;
    const t = typed.current.trim();
    if (t === (sent.current ?? display.title ?? '')) return;
    sent.current = t;
    void patch({ title: t || null });
  };
  const input = [styles.input, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.inputBackground }];

  return (
    <View style={bare ? styles.bare : [styles.box, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      {!bare && (
        <ThemedText variant="label" muted>
          What the screen shows
        </ThemedText>
      )}
      <SwitchRow label="School" hint="Under each name" value={display.show_school} onChange={(v) => void patch({ show_school: v })} />
      {publicFields.map((f) => {
        const on = display.show_fields.includes(f.id);
        return (
          <SwitchRow
            key={f.id}
            label={f.label}
            hint={!on && display.show_fields.length >= 2 ? 'Up to 2 extra fields' : undefined}
            value={on}
            onChange={(v) => {
              if (v && display.show_fields.length >= 2) return;
              void patch({ show_fields: v ? [...display.show_fields, f.id] : display.show_fields.filter((x) => x !== f.id) });
            }}
          />
        );
      })}
      <SwitchRow label="Sport name" value={display.show_module} onChange={(v) => void patch({ show_module: v })} />
      <SwitchRow label="Court" value={display.show_court} onChange={(v) => void patch({ show_court: v })} />
      <SwitchRow label="Up next" value={display.show_up_next} onChange={(v) => void patch({ show_up_next: v })} />
      <SwitchRow label="Recent results" value={display.show_recent} onChange={(v) => void patch({ show_recent: v })} />
      <SwitchRow
        label="“Follow live in the app” footer"
        hint={settings.promo_locked ? 'Always on for this organization’s events' : undefined}
        value={settings.promo_locked || display.show_app_promo}
        disabled={settings.promo_locked}
        onChange={(v) => void patch({ show_app_promo: v })}
      />
      <ThemedText variant="caption" muted>
        Private details like phone, email and CMS ID are never shown.
      </ThemedText>
      <ThemedText variant="label" muted>
        Title
      </ThemedText>
      <TextInput
        defaultValue={display.title ?? ''}
        placeholder={tournamentName}
        placeholderTextColor={theme.placeholder}
        maxLength={60}
        onChangeText={(text) => {
          typed.current = text;
        }}
        onEndEditing={commitTitle}
        onBlur={commitTitle}
        style={input}
      />
    </View>
  );
}
