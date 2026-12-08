import { recentLocations } from '../../../src/locations';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView } from 'react-native';
import { SessionForm } from '../../../src/components/SessionForm';
import { Button, Flash, Lede, Screen } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import { isCreator, canRunWeek, weekDelegate } from '../../../src/groups';
import { newSessionDraft } from '../../../src/logic';

export default function NewGroupSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const group = state.groups.find((item) => item.id === id);
  const profile = state.profile;

  if (!group || !profile) {
    return (
      <Screen>
        <Lede>That group isn't on this phone yet.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const delegate = weekDelegate(group);
  if (!canRunWeek(group, profile.id)) {
    return (
      <Screen>
        <Lede>{delegate ? `${delegate.name} has this week, until Sunday.` : 'The host schedules the games.'}</Lede>
        <Button label="Back" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        <Lede>Everyone in {group.name} will see this and can mark themselves in.</Lede>
        <Flash text={flash} />
        <SessionForm
          recents={recentLocations(group)}
          canSaveHomeCourt={isCreator(group, profile.id)}
          initial={{ ...newSessionDraft({ ...group.settings, defaultVenue: group.venue || group.settings.defaultVenue }), ...(group.settings.homeLocation ? { location: group.settings.homeLocation } : {}) }}
          submitLabel="Schedule game"
          onSubmit={async (draft) => {
            try {
              const created = await store.createSession(group.id, { ...draft, ...(draft.location ? { venueTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } : {}) });
              setFlash('Game scheduled.', { nextScreen: true });
              router.replace(`/group/${group.id}/session/${created.id}`);
            } catch (error) {
              setFlash(error instanceof Error ? error.message : 'Could not schedule the game.');
            }
          }}
        />
      </ScrollView>
    </Screen>
  );
}
