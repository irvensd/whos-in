import { useEffect, useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import { Button, Card, Field, Flash, Hint, Lede, Screen, Title } from '../src/components/ui';
import { useApp } from '../src/context';
import { exportRosterPayload, parseRosterImport, playerById } from '../src/logic';
import { exportRosterFile, pickRosterFile } from '../src/share';
import { colors } from '../src/theme';
import type { Player } from '../src/types';

export default function RosterScreen() {
  const { store, state, flash, setFlash } = useApp();
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState('');
  const [draft, setDraft] = useState<Player | null>(null);
  const [settings, setSettings] = useState(state.settings);

  useEffect(() => {
    setSettings(state.settings);
  }, [state.settings]);

  const editing = draft && playerById(state.players, editingId);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingTop: 16, paddingBottom: 40, gap: 14 }}>
        <Title>Roster</Title>
        <Lede>Saved on this phone. Export a copy before you switch devices.</Lede>
        <Flash text={flash} />
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Field label="Player name" value={name} onChangeText={setName} placeholder="Alex" />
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
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.ink }}>No regulars yet</Text>
            <Hint>Save names and pay handles once. They show up every week.</Hint>
          </Card>
        ) : (
          state.players.map((player) => (
            <Card key={player.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 17, fontWeight: '800', color: colors.ink }}>{player.name}</Text>
                  <Hint>
                    {[
                      player.level ? `Level ${player.level}` : '',
                      player.venmo ? `Venmo @${player.venmo}` : '',
                      player.cashapp ? `Cash $${player.cashapp}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'No handles yet'}
                  </Hint>
                </View>
                <Button
                  label="Edit"
                  variant="ghost"
                  style={{ flex: 0, minWidth: 80 }}
                  onPress={() => {
                    setEditingId(player.id);
                    setDraft(player);
                  }}
                />
              </View>
            </Card>
          ))
        )}
        <Card>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.ink }}>Your pay handles</Text>
          <Field
            label="Venmo username"
            value={settings.venmo}
            onChangeText={(value) => setSettings((current) => ({ ...current, venmo: value }))}
            placeholder="yourname"
          />
          <Field
            label="Cash App cashtag"
            value={settings.cashapp}
            onChangeText={(value) => setSettings((current) => ({ ...current, cashapp: value }))}
            placeholder="yourname"
          />
          <Field
            label="Default venue"
            value={settings.defaultVenue}
            onChangeText={(value) => setSettings((current) => ({ ...current, defaultVenue: value }))}
          />
          <Field
            label="Default time (HH:MM)"
            value={settings.defaultTime}
            onChangeText={(value) => setSettings((current) => ({ ...current, defaultTime: value }))}
          />
          <Field
            label="Default courts"
            value={String(settings.defaultCourts)}
            onChangeText={(value) => setSettings((current) => ({ ...current, defaultCourts: Number(value) || 0 }))}
            keyboardType="numeric"
          />
          <Button
            label="Save settings"
            onPress={() => {
              store.updateSettings(settings);
              setFlash('Settings saved.');
            }}
          />
        </Card>
        <Card>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.ink }}>Backup</Text>
          <Hint>Roster and settings only. Sessions stay on this phone.</Hint>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              label="Export"
              variant="secondary"
              onPress={async () => {
                const payload = exportRosterPayload(state);
                setFlash(await exportRosterFile(JSON.stringify(payload, null, 2)));
              }}
            />
            <Button
              label="Import"
              variant="ghost"
              onPress={async () => {
                try {
                  const text = await pickRosterFile();
                  if (!text) return;
                  store.importRoster(parseRosterImport(text));
                  setFlash('Roster imported.');
                } catch {
                  setFlash("Could not read that file. Use a Who's In roster export.");
                }
              }}
            />
          </View>
        </Card>
      </ScrollView>
      <Modal visible={Boolean(editing)} animationType="slide" transparent>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(11,36,27,0.45)' }}>
          <View
            style={{
              backgroundColor: colors.card,
              padding: 16,
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              gap: 10,
            }}
          >
            <Text style={{ fontSize: 20, fontWeight: '800', color: colors.ink }}>Edit {draft?.name}</Text>
            <Field label="Name" value={draft?.name || ''} onChangeText={(value) => setDraft((current) => current && { ...current, name: value })} />
            <Field label="Level" value={draft?.level || ''} onChangeText={(value) => setDraft((current) => current && { ...current, level: value })} />
            <Field label="Venmo" value={draft?.venmo || ''} onChangeText={(value) => setDraft((current) => current && { ...current, venmo: value })} />
            <Field label="Cash App" value={draft?.cashapp || ''} onChangeText={(value) => setDraft((current) => current && { ...current, cashapp: value })} />
            <Button
              label="Save player"
              onPress={() => {
                if (!draft) return;
                store.updatePlayer(draft.id, draft);
                setEditingId('');
                setDraft(null);
                setFlash('Player saved.');
              }}
            />
            <Button
              label="Remove"
              variant="danger"
              onPress={() => {
                if (!draft) return;
                store.removePlayer(draft.id);
                setEditingId('');
                setDraft(null);
                setFlash('Player removed.');
              }}
            />
            <Button
              label="Close"
              variant="ghost"
              onPress={() => {
                setEditingId('');
                setDraft(null);
              }}
            />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
