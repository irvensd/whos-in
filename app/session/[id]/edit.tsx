import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView } from 'react-native';
import { SessionForm } from '../../../src/components/SessionForm';
import { Button, Flash, Lede, Screen, Title } from '../../../src/components/ui';
import { useApp } from '../../../src/context';

export default function EditSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const session = state.sessions.find((item) => item.id === id);

  if (!session) {
    return (
      <Screen>
        <Title>Session gone</Title>
        <Lede>That session is not on this phone.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingTop: 16, paddingBottom: 40, gap: 14 }}>
        <Title>Edit session</Title>
        <Lede>Changes stay on this phone.</Lede>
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
          onSubmit={(draft) => {
            store.updateSession(session.id, draft);
            setFlash('Session saved.');
            router.replace(`/session/${session.id}`);
          }}
        />
        <Button
          label="Delete session"
          variant="danger"
          onPress={() => {
            store.deleteSession(session.id);
            setFlash('Session deleted.');
            router.replace('/');
          }}
        />
      </ScrollView>
    </Screen>
  );
}
