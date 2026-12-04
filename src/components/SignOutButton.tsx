import { useState } from 'react';
import { useApp } from '../context';
import { Button } from './ui';

export function SignOutButton({ variant = 'secondary' }: { variant?: 'secondary' | 'ghost' }) {
  const { store, setFlash } = useApp();
  const [pending, setPending] = useState(false);

  return <Button label={pending ? 'Signing out…' : 'Sign out'} variant={variant} disabled={pending}
    onPress={async () => {
      setPending(true);
      try {
        await store.signOut();
        setFlash('');
      } catch (error) {
        setFlash(error instanceof Error ? error.message : 'Could not finish signing out.', { nextScreen: true });
      } finally {
        setPending(false);
      }
    }} />;
}
