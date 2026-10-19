import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { Button, Card, Flash, Hint, Lede, Scoreboard, Screen, Title } from '../src/components/ui';
import { useApp } from '../src/context';
import { formatSessionWhen, formatMoney, sessionStats, upcomingSession } from '../src/logic';
import { colors } from '../src/theme';

export default function HomeScreen() {
  const router = useRouter();
  const { store, state, ready, flash, setFlash } = useApp();
  const current = upcomingSession(state.sessions);
  const others = state.sessions
    .filter((session) => session !== current)
    .sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));

  if (!ready) {
    return (
      <Screen>
        <ActivityIndicator color={colors.court} style={{ marginTop: 40 }} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingTop: 16, paddingBottom: 32, gap: 14 }}>
        <Title>Count replies. Book the right courts.</Title>
        <Lede>Paste an invite in the group text you already use. Tap In, Out, or Maybe as people answer. Players never need this app.</Lede>
        <Flash text={flash} />
        {current ? (
          <Card>
            <Text style={{ fontSize: 20, fontWeight: '800', color: colors.ink }}>
              {formatSessionWhen(current)}
              {current.venue ? ` · ${current.venue}` : ''}
            </Text>
            <Hint>
              {sessionStats(current).plannedCourts} planned · cap {sessionStats(current).cap} · $
              {formatMoney(current.totalCost)} court fee
            </Hint>
            <Scoreboard stats={sessionStats(current)} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label="Tally" onPress={() => router.push(`/session/${current.id}`)} />
              <Button label="Money" variant="secondary" onPress={() => router.push(`/session/${current.id}/money`)} />
            </View>
          </Card>
        ) : (
          <Card>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.ink }}>No session yet</Text>
            <Hint>Set the date, courts, and fee. Share the invite. Then tap names as the texts come in.</Hint>
          </Card>
        )}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="New session" onPress={() => router.push('/new')} />
          <Button
            label="Repeat last"
            variant="secondary"
            disabled={!state.sessions.length}
            onPress={() => {
              const created = store.repeatLast();
              if (!created) {
                setFlash('No session to repeat yet.');
                return;
              }
              setFlash('Repeated last week. RSVPs start empty.');
              router.push(`/session/${created.id}`);
            }}
          />
        </View>
        <Button label="Roster and settings" variant="ghost" onPress={() => router.push('/roster')} />
        {others.length ? (
          <View style={{ gap: 10 }}>
            <Text style={{ fontSize: 17, fontWeight: '800', color: colors.ink }}>Other sessions</Text>
            {others.map((session) => {
              const stats = sessionStats(session);
              return (
                <Pressable key={session.id} onPress={() => router.push(`/session/${session.id}`)}>
                  <Card>
                    <Text style={{ fontWeight: '800', color: colors.ink }}>
                      {formatSessionWhen(session)}
                      {session.venue ? ` · ${session.venue}` : ''}
                    </Text>
                    <Hint>
                      {stats.in} in · {stats.waitlist} wait
                    </Hint>
                  </Card>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
