import { useRouter } from 'expo-router';
import { ScrollView } from 'react-native';
import { SessionForm } from '../src/components/SessionForm';
import { Flash, Lede, Screen, Title } from '../src/components/ui';
import { useApp } from '../src/context';
import { newSessionDraft } from '../src/logic';

export default function NewSessionScreen() {
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingTop: 16, paddingBottom: 40, gap: 14 }}>
        <Title>New session</Title>
        <Lede>This becomes the invite and the tally.</Lede>
        <Flash text={flash} />
        <SessionForm
          initial={newSessionDraft(state.settings)}
          submitLabel="Create session"
          onSubmit={(draft) => {
            if (!draft.date || !draft.time) {
              setFlash('Date and time are required.');
              return;
            }
            const created = store.createSession(draft);
            setFlash('Session ready. Share the invite next.');
            router.replace(`/session/${created.id}`);
          }}
        />
      </ScrollView>
    </Screen>
  );
}
