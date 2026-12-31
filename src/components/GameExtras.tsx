import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useApp } from '../context';
import { canRunWeek, isCreator } from '../groups';
import { askMaybesText, courtPayLinks, courtPayText, nightBeforeSummary, owesSummary, playerOweLine } from '../logic';
import { canMoveIndoors, canMoveOutdoors, gameVenue, type ScheduledGame } from '../schedule';
import { openLink, shareText } from '../share';
import { CourtPayLinks } from './CourtPay';
import { Disclosure, Hint, List, ListItem } from './ui';

/** Payment status for players and hosting tools for organizers, shared by Home and game details. */
export function GameExtras({ group, session, viewerId }: ScheduledGame & { viewerId: string }) {
  const router = useRouter();
  const { store, setFlash } = useApp();
  const [open, setOpen] = useState(false);
  const [moving, setMoving] = useState(false);
  const venue = gameVenue(group, session);
  const runner = canRunWeek(group, viewerId);
  const summary = runner ? nightBeforeSummary(session) : null;
  const askText = summary ? askMaybesText(session, group.members, venue) : null;
  const canMove = runner && canMoveIndoors(group, session);
  const canMoveBack = runner && canMoveOutdoors(group, session);
  const canSeeLedger = runner && group._paymentView !== 'status';
  const hostOwes = canSeeLedger ? owesSummary(session) : null;
  const payText = canSeeLedger ? courtPayText(session, group.settings, venue) : null;
  const playerLine = canSeeLedger ? null : playerOweLine(session, viewerId);
  const hasTools = Boolean(summary || hostOwes || payText || canMove || canMoveBack);

  if (!hasTools && !playerLine) return null;

  const links = courtPayLinks(session, group.settings, viewerId);
  const paid = playerLine === 'Paid.';
  const canPay = Boolean(links.venmo || links.cashapp);

  async function share(message: string) {
    const result = await shareText(message);
    if (result) setFlash(result);
  }

  async function move(indoors: boolean) {
    setMoving(true);
    try {
      await (indoors ? store.moveIndoors(group.id, session.id) : store.moveOutdoors(group.id, session.id));
      setFlash(indoors ? 'Moved indoors.' : 'Moved back outside.', { tone: 'success' });
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'Couldn’t move the game.', { tone: 'danger' });
    } finally {
      setMoving(false);
    }
  }

  return (
    <List>
      {hasTools ? (
        <Disclosure title="Host tools" subtitle={(summary || hostOwes || '').replace(/\.$/, '') || undefined} icon="construct-outline" open={open} onToggle={() => setOpen(!open)}>
          {summary && hostOwes ? <Hint>{hostOwes}</Hint> : null}
          {askText || payText || (hostOwes && isCreator(group, viewerId)) || canMove || canMoveBack ? (
            <List>
              {askText ? <ListItem tone="action" title="Ask the maybes" onPress={() => share(askText)} /> : null}
              {payText ? <ListItem tone="action" title="Share the amount" onPress={() => share(payText)} /> : null}
              {hostOwes && !payText && isCreator(group, viewerId) ? (
                <ListItem tone="action" title="Add a payment link" chevron onPress={() => router.push({ pathname: '/group/[id]/settings', params: { id: group.id } })} />
              ) : null}
              {canMove ? <ListItem tone="action" title="Move indoors" disabled={moving} onPress={() => move(true)} /> : null}
              {canMoveBack ? <ListItem tone="action" title="Move back outside" disabled={moving} onPress={() => move(false)} /> : null}
            </List>
          ) : null}
        </Disclosure>
      ) : null}
      {playerLine ? (
        <ListItem icon={paid ? 'checkmark-circle-outline' : 'wallet-outline'} title={paid ? 'Paid' : playerLine.replace(/\.$/, '')}
          subtitle={paid ? 'Your court fee is settled.' : canPay ? 'Court fee' : 'Ask the host how to pay.'}>
          {!paid && canPay ? (
            <CourtPayLinks venmo={links.venmo} cashapp={links.cashapp} onOpen={async (url) => {
              const result = await openLink(url);
              if (result) setFlash(result);
            }} />
          ) : null}
        </ListItem>
      ) : null}
    </List>
  );
}
