import { useState } from 'react';
import { View } from 'react-native';
import { locationInstructionsLimit, type VenueLocation } from '../locations';
import { LocationPicker, useLocationSupport } from './LocationPicker';
import type { SessionDraft } from '../types';
import { defaultCap, formatISODate, formatTimeValue, isPositiveInteger, validateSessionDraft } from '../logic';
import { Button, DateTimeField, Field, Hint } from './ui';

export function SessionForm({
  initial,
  recents,
  lockLocation,
  openLocation,
  canSaveHomeCourt,
  submitLabel,
  onSubmit,
}: {
  initial: SessionDraft;
  recents?: VenueLocation[];
  lockLocation?: boolean;
  openLocation?: boolean;
  canSaveHomeCourt?: boolean;
  submitLabel: string;
  onSubmit: (draft: SessionDraft) => Promise<void>;
}) {
  const locations = useLocationSupport();
  const [draft, setDraft] = useState(initial);
  const [courtsAtCapLink, setCourtsAtCapLink] = useState(Number(initial.cap) === defaultCap(Number(initial.courts)));
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const validation = validateSessionDraft(draft);
  const errors = attempted ? validation.errors : {};
  const now = new Date();
  const inThePast = Boolean(
    !validation.errors.date &&
    !validation.errors.time &&
    `${draft.date.trim()}T${draft.time.trim()}` < `${formatISODate(now)}T${formatTimeValue(now)}`,
  );

  function set<K extends keyof SessionDraft>(key: K, value: SessionDraft[K]) {
    setDraft((current) => {
      const next = { ...current, [key]: value };
      if (key === 'courts' && courtsAtCapLink) {
        const courts = Number(value);
        const cap = defaultCap(courts);
        next.cap = isPositiveInteger(courts) && isPositiveInteger(cap) ? cap : '';
      }
      return next;
    });
    if (key === 'cap') setCourtsAtCapLink(Number(value) === defaultCap(Number(draft.courts)));
  }

  return (
    <View style={{ gap: 12 }}>
      <DateTimeField label="Date" mode="date" value={draft.date} error={errors.date} onChange={(value) => set('date', value)} />
      <DateTimeField label="Time" mode="time" value={draft.time} error={errors.time} onChange={(value) => set('time', value)} />
      {inThePast ? <Hint>That time has already passed, so this game will show up under History.</Hint> : null}
      {lockLocation ? <Hint>{draft.venue || 'Venue TBD'}</Hint> : locations ? (
        <>
          <LocationPicker label="Venue" value={draft.location ?? (draft.venue ? { name: draft.venue } : undefined)}
            recent={recents} initiallyOpen={openLocation} allowClear onChange={(location) => setDraft((current) => ({ ...current, location, venue: location?.name ?? '' }))} />
          <Field label="Location instructions" value={draft.locationInstructions ?? ''} multiline maxLength={locationInstructionsLimit}
            onChangeText={(value) => set('locationInstructions', value)} placeholder="Court numbers, parking, or entrance" />
          {canSaveHomeCourt && draft.location ? (
            <Button label={draft.useAsHomeCourt ? '✓ Use as group home court' : 'Use as group home court'}
              accessibilityState={{ selected: Boolean(draft.useAsHomeCourt) }} variant="secondary"
              onPress={() => set('useAsHomeCourt', !draft.useAsHomeCourt)} />
          ) : null}
          {errors.location ? <Hint>{errors.location}</Hint> : null}
        </>
      ) : <Field label="Venue" value={String(draft.venue)} onChangeText={(value) => set('venue', value)} placeholder="Memorial Park" />}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field
            label="Courts"
            error={errors.courts}
            value={String(draft.courts)}
            onChangeText={(value) => set('courts', value)}
            keyboardType="numeric"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label="Cap"
            error={errors.cap}
            value={String(draft.cap)}
            onChangeText={(value) => set('cap', value)}
            keyboardType="numeric"
          />
        </View>
      </View>
      <Hint>Cap starts at four spots per court.</Hint>
      <Field
        label="Total court cost"
        error={errors.totalCost}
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
          error={errors.fixedPerPlayer}
          value={String(draft.fixedPerPlayer)}
          onChangeText={(value) => set('fixedPerPlayer', value)}
          keyboardType="decimal-pad"
        />
      ) : null}
      <Button
        label={saving ? 'Saving…' : submitLabel}
        disabled={saving}
        onPress={async () => {
          setAttempted(true);
          if (!validation.fields || saving) return;
          setSaving(true);
          try {
            await onSubmit({ ...validation.fields, ...(draft.useAsHomeCourt && validation.fields.location ? { useAsHomeCourt: true } : {}) });
          } finally {
            setSaving(false);
          }
        }}
      />
    </View>
  );
}
