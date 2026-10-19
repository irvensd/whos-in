import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Badge, Button, Card, Chip, Field, Flash, Hint, Lede, Scoreboard, Screen, Title } from '../../../src/components/ui';
import { useApp } from '../../../src/context';
import { formatSessionWhen, inviteText, lineupText, sessionStats } from '../../../src/logic';
import { shareText } from '../../../src/share';
import { colors } from '../../../src/theme';
import type { RsvpStatus } from '../../../src/types';

const chips: { value: RsvpStatus; label: string; tone: 'in' | 'out' | 'maybe' | 'wait' }[] = [
  { value: 'in', label: 'In', tone: 'in' },
  { value: 'out', label: 'Out', tone: 'out' },
  { value: 'maybe', label: 'Maybe', tone: 'maybe' },
  { value: 'waitlist', label: 'Wait', tone: 'wait' },
];

function statusLabel(status: string, waitIndex = 0) {
  if (status === 'in') return { label: 'In', tone: 'in' as const };
  if (status === 'out') return { label: 'Out', tone: 'out' as const };
  if (status === 'maybe') return { label: 'Maybe', tone: 'maybe' as const };
  if (status === 'waitlist') return { label: waitIndex ? `Wait ${waitIndex}` : 'Wait', tone: 'wait' as const };
  return { label: 'No reply', tone: 'wait' as const };
}

export default function TallyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { store, state, flash, setFlash } = useApp();
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const session = state.sessions.find((item) => item.id === id);

  if (!session) {
    return (
      <Screen>
        <Title>Session gone</Title>
        <Lede>That session is not on this phone.</Lede>
        <Button label="Home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const stats = sessionStats(session);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingTop: 16, paddingBottom: 40, gap: 12 }}>
        <Title>Tally</Title>
        <Lede>
          {formatSessionWhen(session)}
          {session.venue ? ` · ${session.venue}` : ''}
        </Lede>
        <Flash text={flash} />
        {note ? <Hint>{note}</Hint> : null}
        <Scoreboard stats={stats} />
        <Hint>
          {stats.in} of {stats.cap} spots filled · {stats.courtsNeeded} courts needed
          {stats.plannedCourts ? ` · ${stats.plannedCourts} planned` : ''}
        </Hint>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            label="Share invite"
            variant="secondary"
            onPress={async () => setFlash(await shareText(inviteText(session)))}
          />
          <Button
            label="Copy lineup"
            variant="ghost"
            onPress={async () => setFlash(await shareText(lineupText(session, state.players)))}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Money" variant="ghost" onPress={() => router.push(`/session/${session.id}/money`)} />
          <Button label="Edit" variant="ghost" onPress={() => router.push(`/session/${session.id}/edit`)} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Field label="Add a player" value={name} onChangeText={setName} placeholder="Name" />
          </View>
          <Button
            label="Add"
            style={{ flex: 0, minWidth: 84 }}
            onPress={() => {
              const trimmed = name.trim();
              if (!trimmed) return;
              store.addPlayer({ name: trimmed });
              setName('');
              setFlash(`${trimmed} added.`);
            }}
          />
        </View>
        {state.players.length === 0 ? (
          <Card>
            <Text style={{ fontWeight: '800', color: colors.ink, fontSize: 18 }}>No players yet</Text>
            <Hint>Add the regulars. Then tap In, Out, or Maybe as texts land.</Hint>
          </Card>
        ) : (
          state.players.map((player) => {
            const status = session.rsvps?.[player.id] || '';
            const waitIndex = status === 'waitlist' ? (session.waitlistOrder || []).indexOf(player.id) + 1 : 0;
            const badge = statusLabel(status, waitIndex);
            return (
              <Card key={player.id}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View>
                    <Text style={{ fontSize: 17, fontWeight: '800', color: colors.ink }}>{player.name}</Text>
                    <Hint>{player.level ? `Level ${player.level}` : 'Regular'}</Hint>
                  </View>
                  <Badge label={badge.label} tone={badge.tone} />
                </View>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {chips.map((chip) => (
                    <Chip
                      key={chip.value}
                      label={chip.label}
                      tone={chip.tone}
                      on={status === chip.value}
                      onPress={() => {
                        const before = session.rsvps?.[player.id] || '';
                        store.setRsvp(session.id, player.id, chip.value);
                        const after = store.getState().sessions.find((item) => item.id === session.id);
                        const next = after?.rsvps?.[player.id] || '';
                        if (before === 'waitlist' && next === 'in') setNote(`${player.name} moved off the waitlist.`);
                        else if (next === 'waitlist' && before !== 'waitlist') setNote(`Full. ${player.name} is on the waitlist.`);
                        else setNote('');
                        setFlash('');
                      }}
                    />
                  ))}
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>
    </Screen>
  );
}
