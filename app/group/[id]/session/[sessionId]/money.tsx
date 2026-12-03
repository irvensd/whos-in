import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { RecordPaymentForm } from '../../../../../src/components/RecordPaymentForm';
import { Avatar, Button, Card, Confirm, Flash, Hero, Hint, Lede, Screen, textStyles, Title } from '../../../../../src/components/ui';
import { useApp } from '../../../../../src/context';
import { canRunWeek, creatorId, isCreator } from '../../../../../src/groups';
import { cashAppPayUrl, formatMoney, formatSessionWhen, inOrderIds, paidCount, perPlayerFee, playerById, playerCharge, stillOwesIds, venmoPayUrl } from '../../../../../src/logic';
import { isManualPaymentMethod, isPlayerPaid, manualPaymentMethods, paymentRecords, playerPayment } from '../../../../../src/payments';
import { colors, tap } from '../../../../../src/theme';
import type { PaymentRecord } from '../../../../../src/types';

export default function MoneyScreen() {
  const { id, sessionId } = useLocalSearchParams<{ id: string; sessionId: string }>();
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const group = state.groups.find((item) => item.id === id);
  const session = group?.sessions.find((item) => item.id === sessionId);
  const profile = state.profile;
  const [paying, setPaying] = useState(false);
  const [cards, setCards] = useState(false);
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    let cancel = false;
    store.cardsConnected().then((connected) => {
      if (!cancel) setCards(connected);
    }).catch(() => {
      if (!cancel) setCards(false);
    });
    return () => { cancel = true; };
  }, [store]);

  if (!group || !session || !profile) {
    return (
      <Screen>
        <Title>Day gone</Title>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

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
  const charge = playerCharge(fee);
  const venmo = venmoPayUrl(group.settings.venmo, fee, formatSessionWhen(session) + ' pickleball');
  const cashapp = cashAppPayUrl(group.settings.cashapp, fee);
  const unpaid = stillOwesIds(session).length;
  const shareLine = session.splitMode !== 'fixed' && session.feeLocked != null
    ? 'The share stays at this amount.'
    : inIds.length + ' in  ·  $' + formatMoney(session.totalCost) + ' court total';

  const pay = async () => {
    if (!cards || !canPay) return;
    setPaying(true);
    try {
      const started = await store.beginPay(group.id, session.id, Linking.createURL('/pay-return'));
      const result = await WebBrowser.openAuthSessionAsync(started.url, Linking.createURL('/pay-return'));
      if (result.type !== 'success' || !('url' in result) || !result.url || result.url.includes('canceled=1')) {
        setFlash('The card has not gone through.');
        return;
      }
      await store.finishPay(group.id, session.id, checkoutIdFromReturn(result.url, started.checkoutSessionId));
      setFlash("You're paid.");
    } catch (error) {
      setFlash(error instanceof Error ? error.message : 'The card has not gone through.');
    } finally {
      setPaying(false);
    }
  };

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        {canceled ? (
          <Hero kicker="Money" title="Canceled" subtitle={[formatSessionWhen(session, true), paid ? 'You’re paid.' : ''].filter(Boolean).join(' · ')} />
        ) : paid ? (
          <Hero kicker="Your payment" title={receipt?.amountCents == null ? 'Paid' : dollars(receipt.amountCents)} subtitle={receipt ? paymentMethod(receipt) : undefined} />
        ) : inIds.length ? (
          <Hero kicker={iAmIn && !host ? 'Your court share' : 'Each player'} title={fee > 0 ? shareAmount : 'No fee'} subtitle={shareLine} />
        ) : (
          <View>
            <Title>Money</Title>
            <Lede>Mark in on the day to split the fee.</Lede>
          </View>
        )}
        <Flash text={flash} />
        {canPay && (venmo || cashapp) ? (
          <Card>
            <Text style={textStyles.cardTitle}>Pay the host</Text>
            {venmo ? <PaymentLink href={venmo} label="Pay with Venmo" /> : null}
            {cashapp ? <PaymentLink href={cashapp} label="Pay with Cash App" /> : null}
            <Hint>Ask the host to record your payment once they receive it.</Hint>
          </Card>
        ) : null}
        {canPay && cards ? (
          <Card>
            <MoneyLine label="Court share" value={dollars(charge.courtCents)} />
            <MoneyLine label="Card cost" value={dollars(charge.cardCents)} />
            <MoneyLine label="Fee" value={dollars(charge.feeCents)} />
            <Button label={paying ? 'Waiting for the card' : 'Pay ' + dollars(charge.totalCents) + ' by card'} disabled={paying} onPress={pay} />
          </Card>
        ) : null}
        {canPay && !venmo && !cashapp && !cards ? <Hint>Ask the host how to pay.</Hint> : null}
        {!canceled && !venmo && !cashapp && host ? (
          <View style={{ gap: 8 }}>
            <Hint>Add Venmo or Cash App so players can pay you here.</Hint>
            <Button label="Set up payment links" variant="ghost" onPress={() => router.push({ pathname: '/group/[id]/settings', params: { id: group.id } })} />
          </View>
        ) : null}

        {canRecord ? (
          <Card>
            <Text style={textStyles.cardTitle}>{canceled ? 'Manual payments' : 'Collection'}</Text>
            {canceled ? (
              <Hint>Record payments you already received for this game.</Hint>
            ) : (
              <>
                <Hint>
                  {inIds.length === 0 ? 'Nobody is marked in.' : fee <= 0 ? 'There is no court fee.' :
                    paidCount(session) + ' of ' + inIds.length + ' paid' + (unpaid ? ' · ' + unpaid + (unpaid === 1 ? ' still owes.' : ' still owe.') : '.')}
                </Hint>
                {inPlayers.map((player) => {
                  const entry = playerPayment(session, player.id);
                  return (
                    <View key={player.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <Avatar name={player.name} />
                      <View style={{ flex: 1 }}>
                        <Text style={textStyles.strong}>{player.name}</Text>
                        {player.id === hostId ? <Hint>Host</Hint> : player.guest ? <Hint>Guest</Hint> : null}
                      </View>
                      <Text style={[textStyles.strong, { color: entry ? colors.inInk : colors.muted }]}>
                        {entry ? 'Paid' : fee > 0 ? 'Owes ' + shareAmount : 'No fee'}
                      </Text>
                    </View>
                  );
                })}
              </>
            )}
            {canRecord && eligible.length > 0 && !recording ? (
              <Button label="Record payment" variant="secondary" onPress={() => setRecording(true)} />
            ) : null}
            {canRecord && recording ? (
              <RecordPaymentForm
                key={session.id}
                players={eligible}
                fee={canceled ? 0 : fee}
                onCancel={() => setRecording(false)}
                onRecord={async (memberId, method, amountCents) => {
                  await store.recordPayment(group.id, session.id, memberId, method, amountCents);
                  setRecording(false);
                  setFlash('Payment recorded.');
                }}
              />
            ) : null}
          </Card>
        ) : null}

        {canRecord ? (
        <Card>
          <Text style={textStyles.cardTitle}>Payment history</Text>
          {history.length === 0 ? <Hint>No payments recorded yet.</Hint> : null}
          {history.map((entry) => (
            <View key={entry.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={textStyles.strong}>{entry.memberName}</Text>
                  <Hint>
                    {[paymentMethod(entry), entry.recordedAt == null ? '' : new Date(entry.recordedAt).toLocaleDateString(),
                      entry.voidedAt == null ? '' : 'Voided'].filter(Boolean).join(' · ')}
                  </Hint>
                </View>
                <Text style={textStyles.strong}>{entry.amountCents == null ? 'Amount unavailable' : dollars(entry.amountCents)}</Text>
              </View>
              {canRecord && isManualPaymentMethod(entry.method) && entry.voidedAt == null ? (
                <View style={{ alignSelf: 'flex-start' }}>
                  <Confirm
                    label="Void entry"
                    prompt={'Void the recorded payment for ' + entry.memberName + '?'}
                    confirmLabel="Void"
                    cancelLabel="Keep entry"
                    onConfirm={async () => {
                      try {
                        await store.voidPayment(group.id, session.id, entry.id);
                        setFlash('Payment entry voided.');
                      } catch (error) {
                        setFlash(error instanceof Error ? error.message : 'Could not void payment entry.');
                      }
                    }}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </Card>
        ) : null}
      </ScrollView>
    </Screen>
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

function PaymentLink({ href, label }: { href: `https://${string}`; label: string }) {
  return (
    <Link href={href} target="_blank" rel="noopener noreferrer" asChild>
      <Pressable style={({ pressed }) => ({
        minHeight: tap, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12,
        borderRadius: 12, backgroundColor: pressed ? colors.inSoft : colors.wash,
      })}>
        <Text style={textStyles.strong}>{label}</Text>
      </Pressable>
    </Link>
  );
}

function checkoutIdFromReturn(url: string, fallback: string): string {
  const match = url.match(/[?&]checkout=([^&]+)/);
  const value = match ? decodeURIComponent(match[1]) : '';
  if (!value || value.includes('CHECKOUT_SESSION_ID')) return fallback;
  return value;
}

function MoneyLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Hint>{label}</Hint>
      <Text style={textStyles.strong}>{value}</Text>
    </View>
  );
}
