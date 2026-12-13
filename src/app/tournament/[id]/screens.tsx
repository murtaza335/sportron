import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScoreboardLookSection } from '@/components/live/ScoreboardLookSection';
import { WelcomeSection } from '@/components/live/WelcomeSection';
import { CourtsLayoutCard } from '@/components/live/screens/CourtsLayoutCard';
import { ProjectorLinkCard } from '@/components/live/screens/ProjectorLinkCard';
import { ScreenContentCard } from '@/components/live/screens/ScreenContentCard';
import { SettingsCard } from '@/components/live/screens/SettingsCard';
import { contentSummary, courtsSummary, lookSummary, welcomeSummary } from '@/components/live/screens/summaries';
import { ShowOnScreen } from '@/components/organize/ShowOnScreen';
import { SectionLabel } from '@/components/tournaments/form';
import { ThemedText } from '@/components/ui/Text';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useFlag } from '@/contexts/RemoteConfigContext';
import { useTheme } from '@/hooks/use-theme';
import { useLiveSettings } from '@/hooks/useLiveSettings';
import { useTournament } from '@/hooks/useTournament';
import { useTournamentFields } from '@/hooks/useTournamentFields';
import { alert } from '@/lib/alert';
import { resolveLiveDisplay } from '@/lib/live';
import { setLiveDisplay } from '@/services/tournamentsLive';

type CardKey = 'content' | 'courts' | 'look' | 'welcome';

/** Every screen feature of a tournament: venue TVs, the projector link, what it shows, layout, scoreboard look, welcome screen. */
export default function TournamentScreensScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { detail, loading, isTournamentAdmin } = useTournament(id);
  const liveEnabled = useFlag('live_scoring', false);
  const proBoards = useFlag('pro_scoreboards', false);
  const orgUi = useFlag('organizations', false);
  const { settings, loading: settingsLoading, setSettings, patchDisplay } = useLiveSettings(id, detail?.tournament.updated_at);
  const { fields } = useTournamentFields(id);
  const [openCards, setOpenCards] = useState<Set<CardKey>>(new Set());
  const [welcomeDirty, setWelcomeDirty] = useState(false);
  const navigation = useNavigation();

  // Leaving the page with an unsaved welcome draft asks first (the draft is lost otherwise).
  useEffect(() => {
    if (!welcomeDirty) return;
    return navigation.addListener('beforeRemove', (e) => {
      e.preventDefault();
      alert('Discard changes?', 'Your welcome screen edits have not been saved.', [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(e.data.action) },
      ]);
    });
  }, [welcomeDirty, navigation]);

  if ((loading && !detail) || (!!detail && settingsLoading && !settings)) return <ActivityIndicator color={theme.text} style={{ marginTop: Spacing.xxl }} />;
  if (!detail || !isTournamentAdmin) {
    return (
      <View style={styles.denied}>
        <ThemedText variant="heading">No access</ThemedText>
        <ThemedText muted>Only tournament admins can manage a tournament.</ThemedText>
      </View>
    );
  }

  const t = detail.tournament;
  const orgMode = orgUi && !!t.organization_id;
  const toggle = (key: CardKey) => {
    // Closed content is unmounted, so collapsing the welcome card would drop an unsaved draft.
    if (key === 'welcome' && welcomeDirty && openCards.has('welcome')) {
      alert('Discard changes?', 'Your welcome screen edits have not been saved.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: () => setOpenCards((prev) => { const next = new Set(prev); next.delete('welcome'); return next; }) },
      ]);
      return;
    }
    setOpenCards((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const showLive = liveEnabled && !!settings;
  const showContent = showLive && !!settings?.live_public;
  const board = settings?.live_display.board;
  const showLook = showLive && proBoards && board !== undefined;
  const showWelcome = !!settings && settings.can_edit_welcome && !!settings.welcome_defaults && !!settings.live_welcome;
  const display = settings ? resolveLiveDisplay(settings.live_display) : null;
  const fieldLabels = display ? fields.filter((f) => display.show_fields.includes(f.id)).map((f) => f.label) : [];

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={[styles.content, { paddingBottom: Spacing.xl + insets.bottom }]}
      keyboardShouldPersistTaps="handled"
    >
      {orgMode && <ShowOnScreen detail={detail} />}

      {showLive && settings && (
        <View style={{ gap: Spacing.sm }}>
          <SectionLabel>Projector link</SectionLabel>
          <ProjectorLinkCard tournamentId={id} settings={settings} setSettings={setSettings} />
        </View>
      )}

      {showContent && settings && display && (
        <>
          <SettingsCard
            title="What the screen shows"
            summary={contentSummary(display, { fieldLabels, promoLocked: settings.promo_locked })}
            open={openCards.has('content')}
            onToggle={() => toggle('content')}
          >
            <ScreenContentCard bare tournamentId={id} tournamentName={t.name} settings={settings} patch={patchDisplay} />
          </SettingsCard>
          <SettingsCard title="Courts & layout" summary={courtsSummary(display)} open={openCards.has('courts')} onToggle={() => toggle('courts')}>
            <CourtsLayoutCard bare tournamentName={t.name} settings={settings} patch={patchDisplay} />
          </SettingsCard>
        </>
      )}

      {showLook && settings && board && (
        <SettingsCard title="Scoreboard look" summary={lookSummary(board)} open={openCards.has('look')} onToggle={() => toggle('look')}>
          <ScoreboardLookSection
            bare
            tournamentId={id}
            saved={board}
            onSave={async (board) => {
              const next = await setLiveDisplay(id, { board });
              setSettings((s) => (s ? { ...s, live_display: next } : s));
            }}
          />
        </SettingsCard>
      )}

      {showWelcome && settings?.welcome_defaults && settings.live_welcome && (
        <SettingsCard title="Welcome screen" summary={welcomeSummary(settings.live_welcome)} open={openCards.has('welcome')} onToggle={() => toggle('welcome')}>
          <WelcomeSection
            bare
            key={id}
            tournamentId={id}
            defaults={settings.welcome_defaults}
            saved={settings.live_welcome}
            onSaved={(content) => setSettings((current) => current ? {
              ...current,
              live_welcome: { ...content, enabled: current.live_welcome?.enabled },
            } : current)}
            onToggled={(value) => setSettings((current) => current ? {
              ...current,
              live_welcome: { ...current.live_welcome, enabled: value },
            } : current)}
            onDirtyChange={setWelcomeDirty}
          />
        </SettingsCard>
      )}

      {!orgMode && !showLive && !showWelcome && (
        <View style={styles.denied}>
          <ThemedText variant="heading">Nothing to set up yet</ThemedText>
          <ThemedText muted>Screen settings appear here once live scoring is available for this tournament.</ThemedText>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  denied: { alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.xxxl, paddingHorizontal: Spacing.lg },
  content: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.md, gap: Spacing.md },
});
