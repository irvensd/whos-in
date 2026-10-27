import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Avatar, Button, Card, Flash, Hero, Hint, Lede, Screen, textStyles, Title } from '../../../../../src/components/ui';
import { useApp } from '../../../../../src/context';
import { canRunWeek } from '../../../../../src/groups';
import { formatMoney, inOrderIds, paidCount, perPlayerFee, playerById, playerCharge, sessionStats, stillOwesIds } from '../../../../../src/logic';
import { colors } from '../../../../../src/theme';

export default function MoneyScreen() {
  const { id, sessionId } = useLocalSearchParams<{ id: string; sessionId: string }>();
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const group = state.groups.find((item) => item.id === id);
  const session = group?.sessions.find((item) => item.id === sessionId);
  const profile = state.profile;
  const [paying, setPaying] = useState(false);
  const [cards, setCards] = useState(false);

  useEffect(() => {
    let cancel = false;
    store
      .cardsConnected()
      .then((connected) => {
        if (!cancel) setCards(connected);
      })
      .catch(() => {
        if (!cancel) setCards(false);
      });
    return () => {
      cancel = true;
    };
  }, [store]);

  if (!group || !session || !profile) {
    return (
      <Screen>
        <Title>Day gone</Title>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const organizer = canRunWeek(group, profile.id);
  const stats = sessionStats(session);
  const fee = perPlayerFee(session);
  const locked = session.splitMode !== 'fixed' && session.feeLocked != null;
  const me = group.members.find((member) => member.id === profile.id);
  const iAmIn = session.rsvps?.[profile.id] === 'in';
  const iPaid = Boolean(session.paid?.[profile.id]);
  const charge = playerCharge(fee);
  const showCard = Boolean(cards && me && !me.guest && iAmIn && charge.totalCents > 0);
  const handles = payHandles(group.settings.venmo, group.settings.cashapp);
  const inPlayers = inOrderIds(session)
    .map((playerId) => playerById(group.members, playerId))
    .filter((player): player is NonNullable<typeof player> => Boolean(player));
  const unpaid = stillOwesIds(session).length;
  const shareLine = locked ? 'The share stays at this amount.' : `${stats.in} in  ·  $${formatMoney(session.totalCost)} court total`;

  const pay = async () => {
    if (!cards) return;
    setPaying(true);
    try {
      const started = await store.beginPay(group.id, session.id, Linking.createURL('/pay-return'));
      const result = await WebBrowser.openAuthSessionAsync(started.url, Linking.createURL('/pay-return'));
      if (result.type !== 'success' || !('url' in result) || !result.url || result.url.includes('canceled=1')) {
        setFlash('The card has not gone through.');
        return;
      }
      const checkoutSessionId = checkoutIdFromReturn(result.url, started.checkoutSessionId);
      await store.finishPay(group.id, session.id, checkoutSessionId);
      setFlash("You're paid.");
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The card has not gone through.';
      setFlash(message.includes('not connected') ? '' : message);
    } finally {
      setPaying(false);
    }
  };

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        {iAmIn && me && !me.guest && fee > 0 ? (
          <Hero
            kicker={iPaid ? (showCard ? "You're paid" : 'You paid') : 'You pay'}
            title={`$${formatMoney(showCard ? charge.totalCents / 100 : fee)}`}
            subtitle={iPaid && showCard ? 'The card went through.' : shareLine}
          />
        ) : stats.in ? (
          <Hero kicker="Each player" title={`$${formatMoney(fee)}`} subtitle={shareLine} />
        ) : (
          <View>
            <Title>Money</Title>
            <Lede>Mark in on the day to split the fee.</Lede>
          </View>
        )}
        <Flash text={flash} />
        {showCard ? (
          <Card>
            <MoneyLine label="Court share" value={`$${formatMoney(charge.courtCents / 100)}`} />
            <MoneyLine label="Card cost" value={`$${formatMoney(charge.cardCents / 100)}`} />
            <MoneyLine label="Fee" value={`$${formatMoney(charge.feeCents / 100)}`} />
            {iPaid ? (
              <Hint>You're paid.</Hint>
            ) : (
              <Button label={paying ? 'Waiting for the card' : `Pay $${formatMoney(charge.totalCents / 100)}`} disabled={paying} onPress={pay} />
            )}
          </Card>
        ) : null}
        <Hint>{handles ? `People without the app pay the host. ${handles}` : 'People without the app pay the host on Venmo or Cash App.'}</Hint>
        <Card>
          <Text style={textStyles.cardTitle}>Who paid</Text>
          <Hint>
            {paidCount(session)} of {stats.in} paid{unpaid ? ` · ${unpaid} still owe` : ''}.
          </Hint>
          {inPlayers.length === 0 ? (
            <Hint>Nobody is in yet.</Hint>
          ) : (
            inPlayers.map((player) => {
              const paid = Boolean(session.paid?.[player.id]);
              const guest = group.members.find((member) => member.id === player.id)?.guest;
              const label = paid ? 'Paid' : 'Owes';
              return (
                <View key={player.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Avatar name={player.name} />
                  <View style={{ flex: 1 }}>
                    <Text style={textStyles.strong}>{player.name}</Text>
                    <Hint>${formatMoney(fee)}</Hint>
                  </View>
                  {guest && organizer ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={async () => {
                        try {
                          await store.togglePaid(group.id, session.id, player.id);
                          setFlash('');
                        } catch (error) {
                          setFlash(error instanceof Error ? error.message : 'Could not update that.');
                        }
                      }}
                    >
                      <Text style={{ ...textStyles.strong, color: colors.faint }}>{label}</Text>
                    </Pressable>
                  ) : (
                    <Text style={{ ...textStyles.strong, color: paid ? colors.ink : colors.faint }}>{label}</Text>
                  )}
                </View>
              );
            })
          )}
        </Card>
      </ScrollView>
    </Screen>
  );
}

function payHandles(venmo?: string, cashapp?: string): string {
  const parts = [
    venmo?.trim() ? `Venmo @${venmo.trim().replace(/^@/, '')}` : '',
    cashapp?.trim() ? `Cash App $${cashapp.trim().replace(/^\$/, '')}` : '',
  ].filter(Boolean);
  return parts.join('  ·  ');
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
