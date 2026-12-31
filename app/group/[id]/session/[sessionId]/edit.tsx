import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { AppFlash } from '../../../../../src/components/AppFlash';
import { GameUnavailableScreen, RestrictedScreen } from '../../../../../src/components/GroupLoadNotice';
import { SessionForm } from '../../../../../src/components/SessionForm';
import { Confirm, Lede, List, Loading, Page, Section } from '../../../../../src/components/ui';
import { useApp } from '../../../../../src/context';
import { canRunWeek, weekDelegate } from '../../../../../src/groups';
import { effectiveLocation, recentLocations, venueClock } from '../../../../../src/locations';

export default function EditSessionScreen() {
  const { id, sessionId, editLocation } = useLocalSearchParams<{ id: string; sessionId: string; editLocation?: string }>();
  const router = useRouter();
  const { store, state, ready, setFlash } = useApp();
  const group = state.groups.find((item) => item.id === id);
  const session = group?.sessions.find((item) => item.id === sessionId);
  const profile = state.profile;
  const canceled = session?.canceledAt != null;

  useFocusEffect(useCallback(() => {
    if (canceled) router.dismissTo({ pathname: '/group/[id]/session/[sessionId]', params: { id, sessionId } });
  }, [canceled, id, router, sessionId]));

  if (!ready) return <Loading full />;
  if (!group || !session || !profile) return <GameUnavailableScreen />;

  if (canceled) return null;

  const delegate = weekDelegate(group);
  if (!canRunWeek(group, profile.id)) {
    return <RestrictedScreen message={delegate ? `${delegate.name} is hosting this week, until Sunday.` : 'Only the host can edit games.'} />;
  }

  const location = session.indoors || !session.venue ? effectiveLocation(group, session) : session.location;

  return (
    <Page>
    <Lede>{`Changes appear for everyone in ${group.name}.`}</Lede>
    <SessionForm editing
      recents={recentLocations(group)}
      openLocation={editLocation === '1'}
      lockLocation={`${session.date}T${session.time}` <= venueClock(new Date(), session.venueTimeZone)}
      initial={{
        date: session.date,
        time: session.time,
        durationMinutes: session.durationMinutes,
        venueTimeZone: session.venueTimeZone,
        venue: location?.name ?? session.venue,
        location,
        locationInstructions: session.locationInstructions,
        courts: session.courts,
        cap: session.cap,
        totalCost: session.totalCost,
        splitMode: session.splitMode,
        fixedPerPlayer: session.fixedPerPlayer,
      }}
      submitLabel="Save changes"
      feedback={<AppFlash />}
      onSubmit={async (draft) => {
        try {
          await store.updateSession(group.id, session.id, draft);
          setFlash('Game saved.', { nextScreen: true, tone: 'success' });
          router.dismissTo({ pathname: '/group/[id]/session/[sessionId]', params: { id: group.id, sessionId: session.id } });
        } catch (error) {
          setFlash(error instanceof Error ? error.message : 'Couldn’t save the game.', { tone: 'danger' });
        }
      }}
    />
    <Section footer="Canceled games move to History with their payment records.">
      <List>
    <Confirm
      row
      label="Cancel game"
      prompt="Cancel this game for everyone?"
      confirmLabel="Cancel game"
      cancelLabel="Keep game"
      onConfirm={async () => {
        setFlash('');
        try {
          await store.cancelSession(group.id, session.id);
        } catch (error) {
          setFlash(error instanceof Error ? error.message : 'Couldn’t cancel the game.', { tone: 'danger' });
        }
      }}
    />
      </List>
    </Section>
    </Page>
  );
}
