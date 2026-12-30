import { leaveSheet } from '../../src/components/navigation';
import { useRef, useState } from 'react';
import { Button, Field, Form, Lede, Page } from '../../src/components/ui';
import { useApp } from '../../src/context';

export default function JoinScreen() {
  const { store, setFlash } = useApp();
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const pending = useRef(false);

  async function join() {
    if (pending.current) return;
    if (!code.trim()) {
      setError('Enter the invite code.');
      return;
    }
    pending.current = true;
    setJoining(true);
    setError('');
    try {
      const group = await store.join(code.trim());
      setFlash(`You’re in ${group.name}.`, { nextScreen: true, tone: 'success' });
      leaveSheet(`/group/${group.id}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Couldn’t join that group.');
    } finally {
      pending.current = false;
      setJoining(false);
    }
  }

  return (
    <Page width="narrow">
      <Lede>Ask the host for the group’s invite code to see and join their games.</Lede>
      <Form>
      <Field label="Invite code" value={code} onChangeText={(value) => { setCode(value); setError(''); }} error={error}
        placeholder="ABC123" autoCapitalize="characters" autoComplete="off" returnKeyType="done" onSubmitEditing={join} />
      </Form>
      <Button label={joining ? 'Joining…' : 'Join group'} disabled={joining} onPress={join} />
    </Page>
  );
}
