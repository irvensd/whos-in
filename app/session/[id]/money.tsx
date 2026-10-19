import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { Button, Card, Flash, Hint, Lede, Screen, Title } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import {
  cashAppPayUrl,
  formatMoney,
  formatSessionWhen,
  inOrderIds,
  paidCount,
  payLinksMessage,
  perPlayerFee,
  playerById,
  sessionStats,
  stillOwesIds,
  stillOwesText,
  venmoPayUrl,
} from '../../../src/logic';
import { copyText, openLink, shareText } from '../../../src/share';
import { colors } from '../../../src/theme';

export default function MoneyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const session = state.sessions.find((item) => item.id === id);

  if (!session) {
    return (
      <Screen>
        <Title>Session gone</Title>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const stats = sessionStats(session);
  const fee = perPlayerFee(session);
  const venmo = venmoPayUrl(state.settings.venmo, fee, `${formatSessionWhen(session)} pickleball`);
  const cash = cashAppPayUrl(state.settings.cashapp, fee);
  const inPlayers = inOrderIds(session)
    .map((playerId) => playerById(state.players, playerId))
    .filter((player): player is NonNullable<typeof player> => Boolean(player));
  const unpaid = stillOwesIds(session).length;

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingTop: 16, paddingBottom: 40, gap: 14 }}>
        <Title>Money</Title>
        <Lede>
          {stats.in
            ? `$${formatMoney(fee)} each · ${stats.in} In · $${formatMoney(session.totalCost)} total`
            : 'Mark players In on the tally to split the fee.'}
        </Lede>
        <Flash text={flash} />
        <Card>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.ink }}>Pay the organizer</Text>
          <Hint>Links open Venmo or Cash App. No money moves through this app.</Hint>
          {!state.settings.venmo && !state.settings.cashapp ? (
            <Hint>Add your handles in Roster so the links fill in.</Hint>
          ) : null}
          <Text style={{ color: colors.muted }}>
            Venmo {state.settings.venmo ? `@${state.settings.venmo}` : 'not set'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              label="Copy"
              variant="ghost"
              disabled={!venmo}
              onPress={async () => setFlash(await copyText(venmo))}
            />
            <Button
              label="Open"
              variant="ghost"
              disabled={!venmo}
              onPress={async () => setFlash(await openLink(venmo))}
            />
          </View>
          <Text style={{ color: colors.muted }}>
            Cash App {state.settings.cashapp ? `$${state.settings.cashapp}` : 'not set'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              label="Copy"
              variant="ghost"
              disabled={!cash}
              onPress={async () => setFlash(await copyText(cash))}
            />
            <Button
              label="Open"
              variant="ghost"
              disabled={!cash}
              onPress={async () => setFlash(await openLink(cash))}
            />
          </View>
          <Button
            label="Share pay message"
            variant="secondary"
            onPress={async () => setFlash(await shareText(payLinksMessage(session, state.settings)))}
          />
        </Card>
        <Card>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.ink }}>Who paid</Text>
          <Hint>
            {paidCount(session)} of {stats.in} paid · {unpaid} still owe
          </Hint>
          {inPlayers.length === 0 ? (
            <Hint>Nobody is In yet.</Hint>
          ) : (
            inPlayers.map((player) => {
              const paid = Boolean(session.paid?.[player.id]);
              return (
                <View key={player.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View>
                    <Text style={{ fontWeight: '800', color: colors.ink }}>{player.name}</Text>
                    <Hint>${formatMoney(fee)}</Hint>
                  </View>
                  <Button
                    label={paid ? 'Paid' : 'Owes'}
                    variant={paid ? 'primary' : 'ghost'}
                    style={{ flex: 0, minWidth: 92 }}
                    onPress={() => {
                      store.togglePaid(session.id, player.id);
                      setFlash('');
                    }}
                  />
                </View>
              );
            })
          )}
          <Button
            label="Share still owes"
            disabled={!unpaid}
            onPress={async () => setFlash(await shareText(stillOwesText(session, state.players, state.settings)))}
          />
        </Card>
        <Button label="Back to tally" variant="ghost" onPress={() => router.push(`/session/${session.id}`)} />
      </ScrollView>
    </Screen>
  );
}
