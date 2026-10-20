import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView } from 'react-native';
import { SessionForm } from '../../../src/components/SessionForm';
import { Button, Flash, Lede, Screen } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import { canRunWeek } from '../../../src/groups';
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

  if (!canRunWeek(group, profile.id)) {
    return (
      <Screen>
        <Lede>Only the host can start a day. They can hand courts and payment to someone for this week.</Lede>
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
          initial={newSessionDraft({ ...group.settings, defaultVenue: group.venue || group.settings.defaultVenue })}
          submitLabel="Create session"
          onSubmit={async (draft) => {
            if (!draft.date || !draft.time) {
              setFlash('Date and time are required.');
              return;
            }
            try {
              const created = await store.createSession(group.id, draft);
              setFlash('Session is live for the group.');
              router.replace(`/group/${group.id}/session/${created.id}`);
            } catch (error) {
              setFlash(error instanceof Error ? error.message : 'Could not create the session.');
            }
          }}
        />
      </ScrollView>
    </Screen>
  );
}
