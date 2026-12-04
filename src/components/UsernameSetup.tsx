import { useRef, useState } from 'react';
import { useApp } from '../context';
import { Button, Card, Flash, Hint, Lede, Row, SectionLabel, Title } from './ui';
import { UsernameField, useUsername } from './UsernameField';

export function UsernameSetup() {
  return (
    <Card>
      <Title>Choose your username</Title>
      <Lede>Players can find you with this handle.</Lede>
      <UsernameEditor />
    </Card>
  );
}

export function UsernameSettings() {
  const { state } = useApp();
  const [editing, setEditing] = useState(false);
  return (
    <Card>
      <SectionLabel>Your username</SectionLabel>
      {editing || !state.profile?.username ? (
        <UsernameEditor onSave={() => setEditing(false)} onCancel={state.profile?.username ? () => setEditing(false) : undefined} />
      ) : (
        <>
          <Lede>{`@${state.profile.username}`}</Lede>
          <Button label="Edit username" variant="secondary" onPress={() => setEditing(true)} />
        </>
      )}
    </Card>
  );
}

function UsernameEditor({ onSave, onCancel }: { onSave?: () => void; onCancel?: () => void }) {
  const { store, state } = useApp();
  const [input, setInput] = useState(state.profile?.username ?? state.profile?.requestedUsername ?? '');
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [message, setMessage] = useState('');
  const current = state.profile?.username;
  const { username, status, blocked } = useUsername(input, { current });

  async function save() {
    if (!username || blocked || working.current) return;
    working.current = true;
    setBusy(true);
    setMessage('');
    try {
      await store.saveUsername(username);
      onSave?.();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save your username.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <UsernameField value={input} onChangeText={(next) => { setInput(next); setMessage(''); }} status={status} />
      {current ? <Hint>Your old username stays reserved for you for 30 days.</Hint> : null}
      <Row>
        <Button label={busy ? 'Saving…' : 'Save username'} disabled={busy || blocked || username === current} onPress={save} />
        {onCancel ? <Button label="Cancel" disabled={busy} variant="secondary" onPress={onCancel} /> : null}
      </Row>
      <Flash text={message} />
    </>
  );
}
