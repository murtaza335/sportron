import { WelcomeSection } from '@/components/live/WelcomeSection';
import { ScoreboardLookSection } from '@/components/live/ScoreboardLookSection';
import { CourtsLayoutCard } from '@/components/live/screens/CourtsLayoutCard';
import { ProjectorLinkCard } from '@/components/live/screens/ProjectorLinkCard';
import { ScreenContentCard } from '@/components/live/screens/ScreenContentCard';
import { SectionLabel } from '@/components/tournaments/form';
import { Spacing } from '@/constants/theme';
import { useFlag } from '@/contexts/RemoteConfigContext';
import { useLiveSettings } from '@/hooks/useLiveSettings';
import { setLiveDisplay } from '@/services/tournamentsLive';
import { View } from 'react-native';

/**
 * Tournament admins: the projector link (on by default), its address, what the screen shows and how courts are laid out.
 * Every switch saves on change (optimistic, reverts with a toast on error).
 */
export function ProjectorCard({ tournamentId, tournamentName, tournamentUpdatedAt }: {
  tournamentId: string;
  tournamentName: string;
  tournamentUpdatedAt: string;
}) {
  const enabled = useFlag('live_scoring', false);
  const proBoards = useFlag('pro_scoreboards', false);
  const { settings, unavailable, setSettings, patchDisplay: patch } = useLiveSettings(tournamentId, tournamentUpdatedAt);

  if (unavailable || !settings) return null;

  const welcome = settings.can_edit_welcome && settings.welcome_defaults && settings.live_welcome ? (
    <WelcomeSection
      key={tournamentId}
      tournamentId={tournamentId}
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
    />
  ) : null;
  if (!enabled) return welcome;

  return (
    <View style={{ gap: Spacing.sm }}>
      <SectionLabel>Projector screen</SectionLabel>
      <ProjectorLinkCard tournamentId={tournamentId} settings={settings} setSettings={setSettings} />

      {/* `board` is only there once the server has the scoreboard settings (migration 147) */}
      {proBoards && settings.live_display.board !== undefined && (
        <ScoreboardLookSection
          tournamentId={tournamentId}
          saved={settings.live_display.board}
          onSave={async (board) => {
            const next = await setLiveDisplay(tournamentId, { board });
            setSettings((s) => (s ? { ...s, live_display: next } : s));
          }}
        />
      )}

      {settings.live_public && (
        <>
          <ScreenContentCard tournamentId={tournamentId} tournamentName={tournamentName} settings={settings} patch={patch} />
          <CourtsLayoutCard tournamentName={tournamentName} settings={settings} patch={patch} />
        </>
      )}

      {welcome}
    </View>
  );
}
