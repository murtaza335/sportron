import { SaveFormat } from 'expo-image-manipulator';
import { ChevronDown, ChevronUp, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { WelcomePreview } from '@/components/live/WelcomePreview';
import { WelcomeToggle } from '@/components/live/WelcomeToggle';
import { BarButton } from '@/components/live/parts';
import { toast } from '@/components/motion/Toast';
import { SectionLabel } from '@/components/tournaments/form';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { ThemedText } from '@/components/ui/Text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { alert } from '@/lib/alert';
import { uploadImageFromUri } from '@/lib/cloudinary';
import {
  resolveWelcome, WELCOME_BACKGROUNDS, type LiveWelcomeSettings, type WelcomeBackground,
  type WelcomeDefaults, type WelcomeGuest,
} from '@/lib/live';
import { pickImage } from '@/lib/pickImage';
import { friendlyTournamentError } from '@/lib/tournamentErrors';
import { setLiveWelcome } from '@/services/tournamentsLive';

const TEXT_FIELDS = [
  { key: 'kicker', label: 'Line above title', limit: 40 },
  { key: 'title', label: 'Title', limit: 80 },
  { key: 'subtitle', label: 'Subtitle', limit: 120 },
  { key: 'guests_label', label: 'Guests heading', limit: 40 },
] as const;

interface Props {
  tournamentId: string;
  defaults: WelcomeDefaults;
  saved: LiveWelcomeSettings;
  onSaved: (saved: LiveWelcomeSettings) => void;
  onToggled: (enabled: boolean) => void;
  /** Reports whether there are unsaved edits (false again after saving or unmounting). */
  onDirtyChange?: (dirty: boolean) => void;
  /** Inside a SettingsCard: no box or title of its own (the card draws them). */
  bare?: boolean;
}

export function WelcomeSection({ tournamentId, defaults, saved, onSaved, onToggled, onDirtyChange, bare }: Props) {
  const theme = useTheme();
  const [changes, setChanges] = useState<LiveWelcomeSettings>({});
  const [busy, setBusy] = useState(false);
  const draft = { ...saved, ...changes };
  const mode = draft.mode ?? 'template';
  const guests = draft.guests ?? [];
  const missingGuestName = guests.some((guest) => !guest.name.trim() && guest.role?.trim());
  const dirty = (Object.keys(changes) as (keyof LiveWelcomeSettings)[]).some(
    (key) => JSON.stringify(changes[key] ?? null) !== JSON.stringify(saved[key] ?? null),
  );
  const dirtyCallback = useRef(onDirtyChange);
  useEffect(() => {
    dirtyCallback.current = onDirtyChange;
  });
  useEffect(() => {
    dirtyCallback.current?.(dirty);
  }, [dirty]);
  useEffect(() => () => dirtyCallback.current?.(false), []);
  const inputStyle = [styles.input, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.inputBackground }];
  const patch = (next: LiveWelcomeSettings) => {
    if (!busy) setChanges((current) => ({ ...current, ...next }));
  };

  const editGuest = (index: number, field: keyof WelcomeGuest, value: string) =>
    patch({ guests: guests.map((guest, i) => i === index ? { ...guest, [field]: value } : guest) });

  const moveGuest = (index: number, direction: number) => {
    const reordered = guests.slice();
    const other = index + direction;
    [reordered[index], reordered[other]] = [reordered[other], reordered[index]];
    patch({ guests: reordered });
  };

  const chooseImage = async (key: 'image_url' | 'logo_url') => {
    const uri = await pickImage();
    if (uri) setChanges((current) => ({ ...current, [key]: uri }));
  };

  const save = async () => {
    if (busy || !dirty || missingGuestName) return;
    setBusy(true);
    const payload: LiveWelcomeSettings = { ...changes };
    try {
      for (const { key } of TEXT_FIELDS) {
        if (key in payload) payload[key] = payload[key]?.trim() || null;
      }
      if (payload.guests) {
        payload.guests = payload.guests
          .filter(({ name }) => name.trim())
          .map(({ name, role }) => ({ name: name.trim(), role: role?.trim() || null }));
      }
      for (const key of ['logo_url', 'image_url'] as const) {
        const uri = payload[key];
        if (uri && !uri.startsWith('https://res.cloudinary.com/')) {
          const options = key === 'image_url' ? { maxWidth: 1920, quality: 0.88 } : { maxWidth: 640, format: SaveFormat.PNG };
          const uploaded = await uploadImageFromUri(uri, undefined, options, 'welcome');
          if (!uploaded) throw new Error('Failed to upload the welcome screen image.');
          payload[key] = uploaded;
          setChanges((current) => ({ ...current, [key]: uploaded }));
        }
      }
      const result = await setLiveWelcome(tournamentId, payload);
      onSaved(result);
      setChanges({});
      toast('Welcome screen saved');
    } catch (e) {
      alert('Couldn’t save the welcome screen', friendlyTournamentError(e));
    } finally {
      setBusy(false);
    }
  };

  const imageButtons = (key: 'image_url' | 'logo_url', label: string) => (
    <View style={styles.row}>
      <BarButton
        label={draft[key] ? `Change ${label}` : `Choose ${label}`}
        onPress={() => void chooseImage(key)}
        disabled={busy}
        style={styles.flex}
      />
      {draft[key] ? <BarButton label="Remove" accessibilityLabel={`Remove ${label}`} disabled={busy} onPress={() => patch({ [key]: null })} /> : null}
    </View>
  );

  return (
    <View style={bare ? styles.bare : [styles.box, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      {!bare && <SectionLabel>Welcome screen</SectionLabel>}
      <ThemedText variant="caption" muted>Fills the TV while no match is live.</ThemedText>
      <WelcomeToggle tournamentId={tournamentId} value={!!saved.enabled} onChanged={onToggled} />
      <SegmentedControl
        options={[{ value: 'template', label: 'Template' }, { value: 'image', label: 'Own image' }]}
        value={mode}
        onChange={(next) => patch({ mode: next })}
      />
      {mode === 'template' ? (
        <>
          <ThemedText variant="label">Background</ThemedText>
          <View style={styles.chips}>
            {(Object.keys(WELCOME_BACKGROUNDS) as WelcomeBackground[]).map((key) => {
              const selected = (draft.background ?? 'night') === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  disabled={busy}
                  onPress={() => patch({ background: key })}
                  style={[styles.chip, { borderColor: selected ? theme.accent : theme.border, backgroundColor: selected ? theme.accent : theme.background }]}
                >
                  <ThemedText style={{ color: selected ? '#fff' : theme.text, fontWeight: '700' }}>{WELCOME_BACKGROUNDS[key].label}</ThemedText>
                </Pressable>
              );
            })}
          </View>
          {TEXT_FIELDS.map(({ key, label, limit }) => (
            <View key={key} style={styles.field}>
              <ThemedText variant="caption">{label}</ThemedText>
              <TextInput
                accessibilityLabel={label}
                style={inputStyle}
                placeholder={defaults[key] || 'Tournament dates and location'}
                placeholderTextColor={theme.placeholder}
                value={draft[key] ?? ''}
                maxLength={limit}
                editable={!busy}
                onChangeText={(value) => patch({ [key]: value })}
              />
            </View>
          ))}
          {imageButtons('logo_url', 'logo')}
          <ThemedText variant="label">Guests</ThemedText>
          {guests.map((guest, index) => (
            <View key={index} style={[styles.guest, { borderColor: theme.border }]}>
              <View style={styles.row}>
                <ThemedText variant="caption" style={styles.flex}>Guest {index + 1}</ThemedText>
                <Pressable style={styles.icon} accessibilityRole="button" accessibilityLabel={`Move guest ${index + 1} up`} disabled={busy || index === 0} onPress={() => moveGuest(index, -1)}>
                  <ChevronUp size={20} color={index === 0 ? theme.border : theme.text} />
                </Pressable>
                <Pressable style={styles.icon} accessibilityRole="button" accessibilityLabel={`Move guest ${index + 1} down`} disabled={busy || index === guests.length - 1} onPress={() => moveGuest(index, 1)}>
                  <ChevronDown size={20} color={index === guests.length - 1 ? theme.border : theme.text} />
                </Pressable>
                <Pressable style={styles.icon} accessibilityRole="button" accessibilityLabel={`Remove guest ${index + 1}`} disabled={busy} onPress={() => patch({ guests: guests.filter((_, i) => i !== index) })}>
                  <X size={20} color={theme.error} />
                </Pressable>
              </View>
              <TextInput accessibilityLabel={`Guest ${index + 1} name`} placeholder="Name" placeholderTextColor={theme.placeholder} style={inputStyle} value={guest.name} maxLength={60} editable={!busy} onChangeText={(value) => editGuest(index, 'name', value)} />
              <TextInput accessibilityLabel={`Guest ${index + 1} title or role`} placeholder="Title or role (optional)" placeholderTextColor={theme.placeholder} style={inputStyle} value={guest.role ?? ''} maxLength={80} editable={!busy} onChangeText={(value) => editGuest(index, 'role', value)} />
            </View>
          ))}
          <BarButton label="Add guest" disabled={busy || guests.length === 6} onPress={() => patch({ guests: [...guests, { name: '' }] })} />
        </>
      ) : (
        <>
          <ThemedText variant="caption" muted>Use a 16:9 poster for the best fit.</ThemedText>
          {imageButtons('image_url', 'poster')}
          <SegmentedControl
            options={[{ value: 'contain', label: 'Show whole image' }, { value: 'cover', label: 'Fill screen' }]}
            value={draft.image_fit ?? 'contain'}
            onChange={(next) => patch({ image_fit: next })}
          />
        </>
      )}
      <ThemedText variant="label">Preview · 16:9</ThemedText>
      <WelcomePreview content={resolveWelcome(draft, defaults)} />
      {missingGuestName ? <ThemedText variant="caption" style={{ color: theme.error }}>Enter a name for each guest with a title or role.</ThemedText> : null}
      <BarButton label={busy ? 'Saving…' : 'Save welcome screen'} tone="primary" disabled={busy || !dirty || missingGuestName} onPress={() => void save()} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.sm },
  bare: { gap: Spacing.sm },
  field: { gap: Spacing.xs },
  input: { minHeight: 44, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.sm, fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  flex: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: { minHeight: 40, paddingHorizontal: Spacing.sm, borderRadius: Radius.full, borderWidth: 1, justifyContent: 'center' },
  guest: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm, gap: Spacing.xs },
  icon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
