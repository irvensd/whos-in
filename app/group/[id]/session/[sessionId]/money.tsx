import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Avatar, Button, Card, Field, Flash, Hero, Hint, Lede, Row, Screen, textStyles, Title } from '../../../../../src/components/ui';
import { useApp } from '../../../../../src/context';
import { canRunWeek } from '../../../../../src/groups';
import {
  cashAppPayUrl,
  formatMoney,
  formatSessionWhen,
  inOrderIds,
  paidCount,
  payLinksMessage,
  perPlayerFee,
  playerById,
  playerCharge,
  sessionStats,
  stillOwesIds,
  stillOwesText,
  venmoPayUrl,
} from '../../../../../src/logic';
import { copyText, openLink, shareText } from '../../../../../src/share';

export default function MoneyScreen() {
  const { id, sessionId } = useLocalSearchParams<{ id: string; sessionId: string }>();
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const group = state.groups.find((item) => item.id === id);
  const session = group?.sessions.find((item) => item.id === sessionId);
  const profile = state.profile;
  const [venmo, setVenmo] = useState(group?.settings.venmo || '');
  const [cashapp, setCashapp] = useState(group?.settings.cashapp || '');
  const [paying, setPaying] = useState(false);

  if (!group || !session || !profile) {
    return (
      <Screen>
        <Title>Session gone</Title>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const organizer = canRunWeek(group, profile.id);
  const stats = sessionStats(session);
  const fee = perPlayerFee(session);
  const me = group.members.find((member) => member.id === profile.id);
  const iAmIn = session.rsvps?.[profile.id] === 'in';
  const iPaid = Boolean(session.paid?.[profile.id]);
  const charge = playerCharge(fee);
  const showPay = Boolean(me && !me.guest && iAmIn && charge.totalCents > 0);
  const payVenmo = venmoPayUrl(group.settings.venmo, fee, `${formatSessionWhen(session)} pickleball`);
  const payCash = cashAppPayUrl(group.settings.cashapp, fee);
  const inPlayers = inOrderIds(session)
    .map((playerId) => playerById(group.members, playerId))
    .filter((player): player is NonNullable<typeof player> => Boolean(player));
  const unpaid = stillOwesIds(session).length;

  const pay = async () => {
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
      setFlash(error instanceof Error ? error.message : 'The card has not gone through.');
    } finally {
      setPaying(false);
    }
  };

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, gap: 14 }}>
        {showPay ? (
          <Hero
            kicker={iPaid ? "You're paid" : 'You pay'}
            title={`$${formatMoney(charge.totalCents / 100)}`}
            subtitle={iPaid ? 'The card went through.' : `${stats.in} in  ·  $${formatMoney(session.totalCost)} court total`}
          />
        ) : stats.in ? (
          <Hero
            kicker="Each player"
            title={`$${formatMoney(fee)}`}
            subtitle={`${stats.in} in  ·  $${formatMoney(session.totalCost)} total`}
          />
        ) : (
          <View>
            <Title>Money</Title>
            <Lede>Mark players In on the tally to split the fee.</Lede>
          </View>
        )}
        <Flash text={flash} />
        {showPay ? (
          <Card>
            <MoneyLine label="Court share" value={`$${formatMoney(charge.courtCents / 100)}`} />
            <MoneyLine label="Card cost" value={`$${formatMoney(charge.cardCents / 100)}`} />
            <MoneyLine label="Fee" value={`$${formatMoney(charge.feeCents / 100)}`} />
            {iPaid ? (
              <Hint>You're paid. The host still marks anyone who paid on Venmo.</Hint>
            ) : (
              <Button label={paying ? 'Waiting for the card' : `Pay $${formatMoney(charge.totalCents / 100)}`} disabled={paying} onPress={pay} />
            )}
          </Card>
        ) : null}
        <Card>
          <Text style={textStyles.cardTitle}>People without the app</Text>
          <Hint>They pay the host their court share on Venmo or Cash App.</Hint>
          {organizer ? (
            <>
              <Field label="Venmo username" value={venmo} onChangeText={setVenmo} placeholder="yourname" />
              <Field label="Cash App cashtag" value={cashapp} onChangeText={setCashapp} placeholder="yourname" />
              <Button
                label="Save pay handles"
                variant="secondary"
                onPress={async () => {
                  try {
                    await store.updateSettings(group.id, { venmo, cashapp });
                    setFlash('Pay handles saved for the group.');
                  } catch (error) {
                    setFlash(error instanceof Error ? error.message : 'Could not save pay handles.');
                  }
                }}
              />
            </>
          ) : (
            <Hint>
              Venmo {group.settings.venmo ? `@${group.settings.venmo}` : 'not set'} · Cash App{' '}
              {group.settings.cashapp ? `$${group.settings.cashapp}` : 'not set'}
            </Hint>
          )}
          <Row>
            <Button label="Copy Venmo" variant="ghost" disabled={!payVenmo} onPress={async () => setFlash(await copyText(payVenmo))} />
            <Button label="Open Venmo" variant="ghost" disabled={!payVenmo} onPress={async () => setFlash(await openLink(payVenmo))} />
          </Row>
          <Row>
            <Button label="Copy Cash App" variant="ghost" disabled={!payCash} onPress={async () => setFlash(await copyText(payCash))} />
            <Button label="Open Cash App" variant="ghost" disabled={!payCash} onPress={async () => setFlash(await openLink(payCash))} />
          </Row>
          <Button
            label="Share pay message"
            variant="secondary"
            onPress={async () => setFlash(await shareText(payLinksMessage(session, group.settings)))}
          />
        </Card>
        <Card>
          <Text style={textStyles.cardTitle}>Who paid</Text>
          <Hint>
            {paidCount(session)} of {stats.in} paid · {unpaid} still owe. People in the app show paid after their card goes through. You mark anyone who paid on Venmo.
          </Hint>
          {inPlayers.length === 0 ? (
            <Hint>Nobody is In yet.</Hint>
          ) : (
            inPlayers.map((player) => {
              const paid = Boolean(session.paid?.[player.id]);
              return (
                <View key={player.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Avatar name={player.name} />
                  <View style={{ flex: 1 }}>
                    <Text style={textStyles.strong}>{player.name}</Text>
                    <Hint>${formatMoney(fee)}</Hint>
                  </View>
                  {group.members.find((member) => member.id === player.id)?.guest ? (
                    <Button
                      label={paid ? 'Paid' : 'Owes'}
                      variant={paid ? 'primary' : 'ghost'}
                      disabled={!organizer}
                      style={{ flex: 0, minWidth: 92 }}
                      onPress={async () => {
                        try {
                          await store.togglePaid(group.id, session.id, player.id);
                          setFlash('');
                        } catch (error) {
                          setFlash(error instanceof Error ? error.message : 'Could not update that.');
                        }
                      }}
                    />
                  ) : (
                    <Text style={textStyles.strong}>{paid ? 'Paid' : 'Owes'}</Text>
                  )}
                </View>
              );
            })
          )}
          {organizer ? (
            <Button
              label="Share still owes"
              disabled={!unpaid}
              onPress={async () => setFlash(await shareText(stillOwesText(session, group.members, group.settings)))}
            />
          ) : null}
        </Card>
        <Button label="Back to tally" variant="ghost" onPress={() => router.push(`/group/${group.id}/session/${session.id}`)} />
      </ScrollView>
    </Screen>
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
