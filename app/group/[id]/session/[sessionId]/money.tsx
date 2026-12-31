import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { AppFlash } from '../../../../../src/components/AppFlash';
import { CourtPayLinks } from '../../../../../src/components/CourtPay';
import { GameUnavailableScreen } from '../../../../../src/components/GroupLoadNotice';
import { RecordPaymentForm } from '../../../../../src/components/RecordPaymentForm';
import { Avatar, Badge, Button, Card, Confirm, EmptyState, Hero, List, ListItem, Loading, Notice, Page, Section, Stack } from '../../../../../src/components/ui';
import { useApp } from '../../../../../src/context';
import { canRunWeek, creatorId, isCreator } from '../../../../../src/groups';
import { cashAppPayUrl, formatDate, formatMoney, formatSessionWhen, inOrderIds, paidCount, perPlayerFee, playerById, playerCharge, separateWhen, stillOwesIds, venmoPayUrl } from '../../../../../src/logic';
import { balance, creditCents, isManualPaymentMethod, isPlayerPaid, manualPaymentMethods, paymentRecords, playerPayment } from '../../../../../src/payments';
import { openLink } from '../../../../../src/share';
import type { PaymentRecord } from '../../../../../src/types';

export default function MoneyScreen() {
  const { id, sessionId } = useLocalSearchParams<{ id: string; sessionId: string }>();
  const router = useRouter();
  const { store, state, ready, setFlash } = useApp();
  const group = state.groups.find((item) => item.id === id);
  const session = group?.sessions.find((item) => item.id === sessionId);
  const profile = state.profile;
  const [paying, setPaying] = useState(false);
  const [cards, setCards] = useState(false);
  const [recording, setRecording] = useState(false);
  const [openEntry, setOpenEntry] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    store.cardsConnected().then((connected) => {
      if (!cancel) setCards(connected);
    }).catch(() => {
      if (!cancel) setCards(false);
    });
    return () => { cancel = true; };
  }, [store]);

  if (!ready) return <Loading full />;
  if (!group || !session || !profile) return <GameUnavailableScreen />;

  const canceled = session.canceledAt != null;
  const host = isCreator(group, profile.id);
  const hostId = creatorId(group);
  const canRecord = canRunWeek(group, profile.id) && group._paymentView !== 'status';
  const inIds = inOrderIds(session);
  const inPlayers = inIds.map((playerId) => playerById(group.members, playerId)).filter((player) => player !== null);
  const eligible = canRecord ? group.members.filter((player) => !isPlayerPaid(session, player.id)) : [];
  const history = canRecord ? [...paymentRecords(session)].reverse() : [];
  const fee = perPlayerFee(session);
  const shareAmount = '$' + formatMoney(fee);
  const paid = isPlayerPaid(session, profile.id);
  const receipt = session.payments && playerPayment(session, profile.id);
  const iAmIn = inIds.includes(profile.id);
  const canPay = !canceled && !host && iAmIn && !paid && fee > 0;
  const remaining = balance(session, profile.id, fee);
  const charge = playerCharge(remaining);
  const venmo = venmoPayUrl(group.settings.venmo, remaining, formatSessionWhen(session) + ' pickleball');
  const cashapp = cashAppPayUrl(group.settings.cashapp, remaining);
  const unpaid = stillOwesIds(session).length;
  const shareLine = session.splitMode !== 'fixed' && session.feeLocked != null
    ? 'The share stays at this amount.'
    : inIds.length + ' in, $' + formatMoney(session.totalCost) + ' total';

  const pay = async () => {
    if (!cards || !canPay) return;
    setPaying(true);
    try {
      const started = await store.beginPay(group.id, session.id, Linking.createURL('/pay-return'));
      const result = await WebBrowser.openAuthSessionAsync(started.url, Linking.createURL('/pay-return'));
      if (result.type !== 'success' || !('url' in result) || !result.url || result.url.includes('canceled=1')) {
        setFlash('The card payment didn’t go through.', { tone: 'warning' });
        return;
      }
      await store.finishPay(group.id, session.id, checkoutIdFromReturn(result.url, started.checkoutSessionId));
      setFlash('Payment complete.', { tone: 'success' });
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'The card payment didn’t go through.', { tone: 'danger' });
    } finally {
      setPaying(false);
    }
  };

  const recordForm = recording ? (
    <Card>
      <RecordPaymentForm
        key={session.id}
        players={eligible}
        remaining={(id) => balance(session, id, fee)}
        fee={canceled ? 0 : fee}
        onCancel={() => setRecording(false)}
        onRecord={async (memberId, method, amountCents) => {
          await store.recordPayment(group.id, session.id, memberId, method, amountCents);
          setRecording(false);
          setFlash('Payment recorded.', { tone: 'success' });
        }}
      />
    </Card>
  ) : eligible.length > 0 ? <Button label="Record payment" icon="add" onPress={() => setRecording(true)} /> : null;

  return (
    <Page>
      {canceled ? (
        <Hero title="Game canceled" subtitle={separateWhen(formatSessionWhen(session, true))} detail={paid ? 'You paid' : undefined} />
      ) : paid ? (
        <Hero icon="checkmark-circle" title={receipt?.amountCents == null ? 'Paid' : dollars(creditCents(session, profile.id))} subtitle={receipt?.amountCents == null ? undefined : 'You paid'} detail={receipt ? paymentMethod(receipt) : undefined} />
      ) : inIds.length ? (
        <Hero title={canPay && remaining < fee ? dollars(Math.round(remaining * 100)) + ' left' : fee > 0 ? shareAmount : 'No fee'} subtitle={fee > 0 ? (iAmIn && !host ? 'Your court share' : 'Per player') : undefined} detail={shareLine} />
      ) : (
        <EmptyState icon="wallet-outline" title="No one is in yet" message="The court fee is split once players reply In." />
      )}
      <AppFlash />
      {canPay && (venmo || cashapp) ? (
        <Section title="Pay the host" footer="Ask the host to record your payment once they receive it.">
          <Card>
            <CourtPayLinks venmo={venmo} cashapp={cashapp} onOpen={async (url) => {
              const result = await openLink(url);
              if (result) setFlash(result);
            }} />
          </Card>
        </Section>
      ) : null}
      {canPay && cards ? (
        <Section title="Pay by card">
          <Stack gap={12}>
            <List>
              <ListItem title="Court share" value={dollars(charge.courtCents)} />
              <ListItem title="Card cost" value={dollars(charge.cardCents)} />
              <ListItem title="Fee" value={dollars(charge.feeCents)} />
            </List>
            <Button label={paying ? 'Waiting for payment…' : 'Pay ' + dollars(charge.totalCents) + ' by card'} icon="card-outline" disabled={paying} onPress={pay} />
          </Stack>
        </Section>
      ) : null}
      {canPay && !venmo && !cashapp && !cards ? <Notice>Ask the host how to pay.</Notice> : null}

      {canRecord ? (
        <Section title={canceled ? 'Manual payments' : 'Collection'} description={canceled ? 'Record payments you already received for this game.'
          : inIds.length === 0 ? undefined : fee <= 0 ? 'There is no court fee.'
            : paidCount(session) + ' of ' + inIds.length + ' paid' + (unpaid ? ', ' + unpaid + (unpaid === 1 ? ' still owes' : ' still owe') : '')}>
          <Stack gap={12}>
            {canceled ? null : (
              <List>
                {inPlayers.map((player) => {
                  const entry = isPlayerPaid(session, player.id);
                  const role = player.id === hostId ? 'Host' : player.guest ? 'Guest' : '';
                  const status = entry ? 'Paid' : fee > 0 ? 'Owes ' + dollars(Math.round(balance(session, player.id, fee) * 100)) : 'No fee';
                  return (
                    <ListItem key={player.id} title={player.name} subtitle={role} leading={<Avatar name={player.name} />}
                      accessibilityLabel={[player.name, role, status].filter(Boolean).join(', ')}
                      trailing={<Badge label={status} tone={entry ? 'success' : fee > 0 ? 'warning' : 'neutral'} icon={entry ? 'checkmark' : undefined} />} />
                  );
                })}
              </List>
            )}
            {recordForm}
          </Stack>
        </Section>
      ) : null}

      {!canceled && !venmo && !cashapp && host ? (
        <List>
          <ListItem icon="link-outline" title="Set up payment links" subtitle="Add Venmo or Cash App so players can pay you here."
            onPress={() => router.push({ pathname: '/group/[id]/settings', params: { id: group.id } })} />
        </List>
      ) : null}

      {canRecord ? (
        <Section title="Payment history">
          {history.length === 0 ? <EmptyState icon="receipt-outline" title="No payments yet" message="Recorded payments will appear here." /> : (
            <List>
              {history.map((entry) => {
                const voidable = isManualPaymentMethod(entry.method) && entry.voidedAt == null;
                const open = voidable && openEntry === entry.id;
                return (
                  <ListItem key={entry.id} title={entry.memberName}
                    subtitle={[paymentMethod(entry), entry.recordedAt == null ? '' : formatDate(entry.recordedAt),
                      entry.voidedAt == null ? '' : 'Voided'].filter(Boolean).join(', ')}
                    value={entry.amountCents == null ? 'Amount unavailable' : dollars(entry.amountCents)}
                    expanded={voidable ? open : undefined}
                    onPress={voidable ? () => setOpenEntry(open ? null : entry.id) : undefined}>
                    {open ? (
                      <Confirm
                        label="Void entry"
                        prompt={'Void the recorded payment for ' + entry.memberName + '?'}
                        confirmLabel="Void"
                        cancelLabel="Keep entry"
                        onConfirm={async () => {
                          try {
                            await store.voidPayment(group.id, session.id, entry.id);
                            setOpenEntry(null);
                            setFlash('Payment entry voided.', { tone: 'success' });
                          } catch (error) {
                            setFlash(error instanceof Error ? error.message : 'Couldn’t void payment entry.', { tone: 'danger' });
                          }
                        }}
                      />
                    ) : null}
                  </ListItem>
                );
              })}
            </List>
          )}
        </Section>
      ) : null}
    </Page>
  );
}

function dollars(cents: number) {
  return '$' + formatMoney(cents / 100);
}

function paymentMethod(entry: PaymentRecord): string {
  if (entry.method === 'card') return 'Card';
  if (entry.method === 'legacy') return 'Previously marked paid';
  return manualPaymentMethods[entry.method];
}

function checkoutIdFromReturn(url: string, fallback: string): string {
  const match = url.match(/[?&]checkout=([^&]+)/);
  const value = match ? decodeURIComponent(match[1]) : '';
  if (!value || value.includes('CHECKOUT_SESSION_ID')) return fallback;
  return value;
}
