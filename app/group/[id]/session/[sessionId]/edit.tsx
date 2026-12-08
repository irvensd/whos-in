import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView } from 'react-native';
import { SessionForm } from '../../../../../src/components/SessionForm';
import { Button, Confirm, Flash, Lede, Screen } from '../../../../../src/components/ui';
import { useApp } from '../../../../../src/context';
import { canRunWeek, weekDelegate } from '../../../../../src/groups';
import { effectiveLocation, recentLocations, venueClock } from '../../../../../src/locations';
import { gameVenue } from '../../../../../src/schedule';

export default function EditSessionScreen() {
  const { id, sessionId } = useLocalSearchParams<{ id: string; sessionId: string }>();
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const group = state.groups.find((item) => item.id === id);
  const session = group?.sessions.find((item) => item.id === sessionId);
  const profile = state.profile;
  const canceled = session?.canceledAt != null;

  useFocusEffect(useCallback(() => {
    if (canceled) router.dismissTo({ pathname: '/group/[id]/session/[sessionId]', params: { id, sessionId } });
  }, [canceled, id, router, sessionId]));

  if (!group || !session || !profile) {
    return (
      <Screen>
        <Lede>That day is not in this group.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  if (canceled) return null;

  const delegate = weekDelegate(group);
  if (!canRunWeek(group, profile.id)) {
    return (
      <Screen>
        <Lede>{delegate ? `${delegate.name} has this week, until Sunday.` : 'The host sets the courts, the cap, and the fee.'}</Lede>
        <Button label="Back to the day" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        <Lede>Changes show up for everyone in {group.name}.</Lede>
        <Flash text={flash} />
        <SessionForm
          recents={recentLocations(group)}
          lockLocation={`${session.date}T${session.time}` <= venueClock(new Date(), session.venueTimeZone)}
          initial={{
            date: session.date,
            time: session.time,
            venue: session.indoors ? gameVenue(group, session) : session.venue,
            location: session.indoors ? effectiveLocation(group, session) : session.location,
            locationInstructions: session.locationInstructions,
            courts: session.courts,
            cap: session.cap,
            totalCost: session.totalCost,
            splitMode: session.splitMode,
            fixedPerPlayer: session.fixedPerPlayer,
          }}
          submitLabel="Save day"
          onSubmit={async (draft) => {
            try {
              await store.updateSession(group.id, session.id, draft);
              setFlash('Day saved.', { nextScreen: true });
              router.replace(`/group/${group.id}/session/${session.id}`);
            } catch (error) {
              setFlash(error instanceof Error ? error.message : 'Could not save the day.');
            }
          }}
        />
        <Confirm
          label="Cancel game"
          prompt="Cancel this game? It will move to History with its payment records."
          confirmLabel="Yes, cancel game"
          cancelLabel="Keep game"
          onConfirm={async () => {
            setFlash('');
            try {
              await store.cancelSession(group.id, session.id);
            } catch (error) {
              setFlash(error instanceof Error ? error.message : 'Could not cancel the game.');
            }
          }}
        />
      </ScrollView>
    </Screen>
  );
}
