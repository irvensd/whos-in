import { useCallback, useRef } from 'react';
import { Alert, Platform } from 'react-native';
import { useApp } from '../context';
import { gameWhen, playerRsvpLabel, quickReplies, type ScheduledGame } from '../schedule';
import type { RsvpReply } from '../types';
import { haptic } from './motion';
import { replyHaptic } from './RsvpButtons';
import { chooseNatively } from './ui';

/** Lets a player press and hold a game to reply without opening it. The browser has no system sheet, so it stays off there. */
export function useQuickReply(viewerId: string | undefined) {
  const { store } = useApp();
  const pending = useRef(false);

  const ask = useCallback(({ group, session }: ScheduledGame) => {
    if (!viewerId || pending.current) return;

    async function save(reply: RsvpReply) {
      if (!viewerId || pending.current) return;
      pending.current = true;
      try {
        const updated = await store.setRsvp(group.id, session.id, viewerId, reply, { toggle: false });
        replyHaptic(updated.sessions.find((item) => item.id === session.id)?.rsvps?.[viewerId] || '');
      } catch (error) {
        haptic.error();
        Alert.alert('Couldn’t save your reply', error instanceof Error ? error.message : 'Check your connection and try again.');
      } finally {
        pending.current = false;
      }
    }

    haptic.tap();
    chooseNatively({
      title: `${group.name}, ${gameWhen(session)}`,
      message: session.rsvps?.[viewerId] ? `Your reply: ${playerRsvpLabel(session, viewerId)}` : undefined,
      options: quickReplies(session, viewerId).map(({ reply, label }) => ({ label, onPress: () => { void save(reply); } })),
    });
  }, [store, viewerId]);

  return Platform.OS === 'web' || !viewerId ? undefined : ask;
}
