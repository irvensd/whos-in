import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Button, Field, Flash, Hint, Lede, Row, Screen } from '../src/components/ui';
import { useApp } from '../src/context';
import type { GroupVisibility } from '../src/types';

export default function NewGroupScreen() {
  const router = useRouter();
  const { store, flash, setFlash } = useApp();
  const [name, setName] = useState('');
  const [venue, setVenue] = useState('');
  const [visibility, setVisibility] = useState<GroupVisibility>('private');

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        <Lede>Public groups show up in search. Private groups stay closed unless someone has the code.</Lede>
        <Flash text={flash} />
        <Field label="Group name" value={name} onChangeText={setName} placeholder="Tuesday night" />
        <Field label="Home court" value={venue} onChangeText={setVenue} placeholder="Memorial Park" />
        <Row>
          <Button label="Private" variant={visibility === 'private' ? 'primary' : 'ghost'} onPress={() => setVisibility('private')} />
          <Button label="Public" variant={visibility === 'public' ? 'primary' : 'ghost'} onPress={() => setVisibility('public')} />
        </Row>
        <Hint>
          {visibility === 'private'
            ? 'Only people with the code can open it.'
            : 'Anyone can search for it, open the days, and join.'}
        </Hint>
        <Button
          label="Create group"
          onPress={async () => {
            if (!name.trim()) {
              setFlash('Name the group.');
              return;
            }
            try {
              const group = await store.createGroup({ name, venue, visibility });
              setFlash(visibility === 'public' ? 'Public group is searchable.' : 'Private group ready. Share the code.', { nextScreen: true });
              router.replace(`/group/${group.id}`);
            } catch (error) {
              setFlash(error instanceof Error ? error.message : 'Could not create the group.');
            }
          }}
        />
      </ScrollView>
    </Screen>
  );
}
