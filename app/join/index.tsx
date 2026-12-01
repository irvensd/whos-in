import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Button, Field, Flash, Lede, Screen } from '../../src/components/ui';
import { useApp } from '../../src/context';

export default function JoinScreen() {
  const router = useRouter();
  const { store, flash, setFlash } = useApp();
  const [code, setCode] = useState('');

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        <Lede>Ask the organizer for the private code. You'll see the same days they do.</Lede>
        <Flash text={flash} />
        <Field label="Group code" value={code} onChangeText={setCode} placeholder="ABC123" />
        <Button
          label="Join group"
          onPress={async () => {
            if (!code.trim()) {
              setFlash('Enter the group code.');
              return;
            }
            try {
              const group = await store.join(code);
              setFlash(`You're in ${group.name}.`, { nextScreen: true });
              router.replace(`/group/${group.id}`);
            } catch (error) {
              setFlash(error instanceof Error ? error.message : 'Could not join that group.');
            }
          }}
        />
      </ScrollView>
    </Screen>
  );
}
