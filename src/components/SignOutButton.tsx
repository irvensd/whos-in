import { useState } from 'react';
import { useApp } from '../context';
import { Button } from './ui';

export function SignOutButton() {
  const { store, setFlash } = useApp();
  const [pending, setPending] = useState(false);

  return <Button label={pending ? 'Signing out…' : 'Sign out'} variant="secondary" icon="log-out-outline" disabled={pending}
    onPress={async () => {
      setPending(true);
      try {
        await store.signOut();
        setFlash('');
      } catch (error) {
        setFlash(error instanceof Error ? error.message : 'Couldn’t finish signing out.', { nextScreen: true, tone: 'danger' });
      } finally {
        setPending(false);
      }
    }} />;
}
