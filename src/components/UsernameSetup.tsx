import { useRef, useState, type ReactNode } from 'react';
import { useApp } from '../context';
import { Button, Flash, Form, Hint, List, ListItem, Page, PageHeader, Section, Stack, TextButton } from './ui';
import { UsernameField, useUsername } from './UsernameField';

export function UsernameSetup({ children }: { children?: ReactNode }) {
  return (
    <Page width="narrow">
      <PageHeader title="Choose your username" description="Players can find you with this handle." />
      <Stack gap={16}>
        <UsernameEditor />
        {children}
      </Stack>
    </Page>
  );
}

export function UsernameSettings() {
  const { state } = useApp();
  const [editing, setEditing] = useState(false);
  return (
    <Section title="Username">
      {editing || !state.profile?.username ? (
        <UsernameEditor saveVariant="secondary" onSave={() => setEditing(false)} onCancel={state.profile?.username ? () => setEditing(false) : undefined} />
      ) : (
        <List>
          <ListItem icon="at-outline" title={`@${state.profile.username}`}
            accessory={<TextButton label="Edit" accessibilityLabel="Edit username" onPress={() => setEditing(true)} />} />
        </List>
      )}
    </Section>
  );
}

function UsernameEditor({ onSave, onCancel, saveVariant = 'primary' }: {
  onSave?: () => void; onCancel?: () => void; saveVariant?: 'primary' | 'secondary';
}) {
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
      setMessage(error instanceof Error ? error.message : 'Couldn’t save your username.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  return (
    <Stack gap={16}>
      <Form><UsernameField value={input} onChangeText={(next) => { setInput(next); setMessage(''); }} status={status} /></Form>
      {current ? <Hint>Your old username stays reserved for you for 30 days.</Hint> : null}
      <Flash text={message} tone="danger" />
      <Stack gap={12}>
        <Button label={busy ? 'Saving…' : 'Save username'} variant={saveVariant} disabled={busy || blocked || username === current} onPress={save} />
        {onCancel ? <Button label="Cancel" disabled={busy} variant="plain" onPress={onCancel} /> : null}
      </Stack>
    </Stack>
  );
}
