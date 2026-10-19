import { useState } from 'react';
import { Text, View } from 'react-native';
import type { SessionDraft } from '../types';
import { defaultCap } from '../logic';
import { Button, DateField, Field, TimeField } from './ui';
import { colors } from '../theme';

export function SessionForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial: SessionDraft;
  submitLabel: string;
  onSubmit: (draft: SessionDraft) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [courtsAtCapLink, setCourtsAtCapLink] = useState(Number(initial.cap) === defaultCap(Number(initial.courts)));

  function set<K extends keyof SessionDraft>(key: K, value: SessionDraft[K]) {
    setDraft((current) => {
      const next = { ...current, [key]: value };
      if (key === 'courts' && courtsAtCapLink) {
        next.cap = defaultCap(Number(value) || 0);
      }
      return next;
    });
    if (key === 'cap') setCourtsAtCapLink(Number(value) === defaultCap(Number(draft.courts)));
  }

  return (
    <View style={{ gap: 12 }}>
      <DateField label="Date" value={String(draft.date)} onChange={(value) => set('date', value)} />
      <TimeField label="Time" value={String(draft.time)} onChange={(value) => set('time', value)} />
      <Field label="Venue" value={String(draft.venue)} onChangeText={(value) => set('venue', value)} placeholder="Memorial Park" />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field
            label="Courts"
            value={String(draft.courts)}
            onChangeText={(value) => set('courts', value)}
            keyboardType="numeric"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label="Cap"
            value={String(draft.cap)}
            onChangeText={(value) => set('cap', value)}
            keyboardType="numeric"
          />
        </View>
      </View>
      <Text style={{ color: colors.muted, fontSize: 13 }}>Cap starts at 4 per court. Overflow goes to the waitlist.</Text>
      <Field
        label="Total court cost"
        value={String(draft.totalCost)}
        onChangeText={(value) => set('totalCost', value)}
        keyboardType="decimal-pad"
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          label="Even split"
          variant={draft.splitMode === 'even' ? 'primary' : 'ghost'}
          onPress={() => set('splitMode', 'even')}
        />
        <Button
          label="Fixed each"
          variant={draft.splitMode === 'fixed' ? 'primary' : 'ghost'}
          onPress={() => set('splitMode', 'fixed')}
        />
      </View>
      {draft.splitMode === 'fixed' ? (
        <Field
          label="Fixed amount each"
          value={String(draft.fixedPerPlayer)}
          onChangeText={(value) => set('fixedPerPlayer', value)}
          keyboardType="decimal-pad"
        />
      ) : null}
      <Button label={submitLabel} onPress={() => onSubmit(draft)} />
    </View>
  );
}
