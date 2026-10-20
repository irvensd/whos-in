import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView } from 'react-native';
import { SessionForm } from '../../../../../src/components/SessionForm';
import { Button, Flash, Lede, Screen } from '../../../../../src/components/ui';
import { useApp } from '../../../../../src/context';
import { canRunWeek } from '../../../../../src/groups';

export default function EditSessionScreen() {
  const { id, sessionId } = useLocalSearchParams<{ id: string; sessionId: string }>();
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const group = state.groups.find((item) => item.id === id);
  const session = group?.sessions.find((item) => item.id === sessionId);
  const profile = state.profile;

  if (!group || !session || !profile) {
    return (
      <Screen>
        <Lede>That session is not in this group.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  if (!canRunWeek(group, profile.id)) {
    return (
      <Screen>
        <Lede>The host sets the courts, the cap, and the fee.</Lede>
        <Button label="Back to tally" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        <Lede>Changes show up for everyone in {group.name}.</Lede>
        <Flash text={flash} />
        <SessionForm
          initial={{
            date: session.date,
            time: session.time,
            venue: session.venue,
            courts: session.courts,
            cap: session.cap,
            totalCost: session.totalCost,
            splitMode: session.splitMode,
            fixedPerPlayer: session.fixedPerPlayer,
          }}
          submitLabel="Save session"
          onSubmit={async (draft) => {
            try {
              await store.updateSession(group.id, session.id, draft);
              setFlash('Session saved.');
              router.replace(`/group/${group.id}/session/${session.id}`);
            } catch (error) {
              setFlash(error instanceof Error ? error.message : 'Could not save the session.');
            }
          }}
        />
        <Button
          label="Delete session"
          variant="danger"
          onPress={async () => {
            try {
              await store.deleteSession(group.id, session.id);
              setFlash('Session deleted.');
              router.replace(`/group/${group.id}`);
            } catch (error) {
              setFlash(error instanceof Error ? error.message : 'Could not delete the session.');
            }
          }}
        />
      </ScrollView>
    </Screen>
  );
}
