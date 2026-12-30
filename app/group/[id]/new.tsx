import { recentLocations } from '../../../src/locations';
import { useLocalSearchParams } from 'expo-router';
import { AppFlash } from '../../../src/components/AppFlash';
import { GroupLoadScreen, RestrictedScreen } from '../../../src/components/GroupLoadNotice';
import { leaveSheet } from '../../../src/components/navigation';
import { SessionForm } from '../../../src/components/SessionForm';
import { Lede, Page } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import { isCreator, canRunWeek, weekDelegate } from '../../../src/groups';
import { newSessionDraft } from '../../../src/logic';

export default function NewGroupSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { store, state, ready, setFlash } = useApp();
  const group = state.groups.find((item) => item.id === id);
  const profile = state.profile;

  if (!group || !profile) return <GroupLoadScreen issue={ready ? 'missing' : undefined} retrying={false} retry={() => undefined} />;

  const delegate = weekDelegate(group);
  if (!canRunWeek(group, profile.id)) {
    return <RestrictedScreen message={delegate ? `${delegate.name} is hosting this week, until Sunday.` : 'Only the host can schedule games.'} />;
  }

  return (
    <Page>
    <Lede>{`Everyone in ${group.name} will see this game and can reply.`}</Lede>
    <SessionForm
      recents={recentLocations(group)}
      canSaveHomeCourt={isCreator(group, profile.id)}
      initial={{ ...newSessionDraft({ ...group.settings, defaultVenue: group.venue || group.settings.defaultVenue }), ...(group.settings.homeLocation ? { location: group.settings.homeLocation } : {}) }}
      submitLabel="Schedule game"
      feedback={<AppFlash />}
      onSubmit={async (draft) => {
        try {
          const created = await store.createSession(group.id, { ...draft, ...(draft.location ? { venueTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } : {}) });
          setFlash('Game scheduled.', { nextScreen: true, tone: 'success' });
          leaveSheet(`/group/${group.id}/session/${created.id}`);
        } catch (error) {
          setFlash(error instanceof Error ? error.message : 'Couldn’t schedule the game.', { tone: 'danger' });
        }
      }}
    />
    </Page>
  );
}
