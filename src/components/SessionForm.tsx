import { useState, type ReactNode } from 'react';
import { features } from '../features';
import { venueClock, locationInstructionsLimit, locationLimits, simpleLocation, venueAddress, type VenueLocation } from '../locations';
import { LocationPicker, useLocationSupport } from './LocationPicker';
import type { SessionDraft } from '../types';
import { defaultCap, isPositiveInteger, validateSessionDraft } from '../logic';
import { Button, DateTimeField, Field, FieldError, Form, List, ListBlock, ListItem, Notice, Section, SegmentedControl, Stack, Stepper, SwitchRow } from './ui';

export function SessionForm({
  initial,
  editing = false,
  recents,
  lockLocation,
  openLocation,
  canSaveHomeCourt,
  submitLabel,
  onSubmit,
  feedback,
}: {
  initial: SessionDraft;
  editing?: boolean;
  recents?: VenueLocation[];
  lockLocation?: boolean;
  openLocation?: boolean;
  canSaveHomeCourt?: boolean;
  submitLabel: string;
  onSubmit: (draft: SessionDraft) => Promise<void>;
  feedback?: ReactNode;
}) {
  const locations = useLocationSupport();
  const [draft, setDraft] = useState<SessionDraft>(() => ({ ...initial, durationMinutes: initial.durationMinutes ?? 120, venueTimeZone: editing ? initial.venueTimeZone : initial.venueTimeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC' }));
  const [courtsAtCapLink, setCourtsAtCapLink] = useState(Number(initial.cap) === defaultCap(Number(initial.courts)));
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const location = features.venuePicker ? draft.location : simpleLocation(String(draft.venue ?? ''), initial.location);
  const validation = validateSessionDraft({ ...draft, location });
  const savedAddress = features.venuePicker ? '' : venueAddress(location);
  const errors = attempted ? validation.errors : {};
  const now = new Date();
  const inThePast = Boolean(
    !validation.errors.date &&
    !validation.errors.time &&
    `${draft.date.trim()}T${draft.time.trim()}` < venueClock(now, validation.fields?.venueTimeZone),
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

  const invalid = attempted && !validation.fields;

  return (
    <Stack gap={24}>
      <Section title="When">
        <Form>
          <DateTimeField label="Date" mode="date" value={draft.date} error={errors.date} onChange={(value) => set('date', value)} />
          <DateTimeField label="Time" mode="time" value={draft.time} error={errors.time} onChange={(value) => set('time', value)} />
          <Field label="Duration (minutes)" keyboardType="numeric" value={String(draft.durationMinutes)} error={errors.durationMinutes} onChangeText={(value) => set('durationMinutes', value)} />
          {editing ? <Notice>Time zone {initial.venueTimeZone || 'device local'}</Notice> : <Field label="Venue time zone" value={draft.venueTimeZone || ''} autoCapitalize="none" error={errors.venueTimeZone} onChangeText={(value) => set('venueTimeZone', value.trim())} />}
        </Form>
        {inThePast ? <Notice tone="warning">This time has passed, so the game will appear in History.</Notice> : null}
      </Section>

      <Section title="Where">
        {lockLocation ? (
          <List><ListItem icon="location-outline" title={String(draft.venue || 'Venue TBD')} subtitle="The venue can’t change after the game starts." /></List>
        ) : (
          <Form>
            {locations ? (
              <>
                <LocationPicker label="Venue" value={draft.location ?? (draft.venue ? { name: draft.venue } : undefined)}
                  recent={recents} initiallyOpen={openLocation} allowClear onChange={(location) => setDraft((current) => ({ ...current, location, venue: location?.name ?? '' }))} />
                {errors.location ? <ListBlock><FieldError>{errors.location}</FieldError></ListBlock> : null}
                <Field label="Host instructions" value={draft.locationInstructions ?? ''} multiline maxLength={locationInstructionsLimit}
                  onChangeText={(value) => set('locationInstructions', value)} placeholder="Court numbers, parking, or entrance" />
                {canSaveHomeCourt && draft.location ? (
                    <SwitchRow label="Use as home court" description="New games in this group will start here."
                      value={Boolean(draft.useAsHomeCourt)} onChange={(value) => set('useAsHomeCourt', value)} />
                ) : null}
              </>
            ) : (
              <Field label="Venue" value={String(draft.venue ?? '')} onChangeText={(value) => set('venue', value)}
                placeholder="Park or address" maxLength={locationLimits.name} error={errors.location} hint={savedAddress || undefined} />
            )}
          </Form>
        )}
      </Section>

      <Section title="Capacity" footer="The limit starts at four players per court. Extra players join the waitlist.">
        <Form>
          <Stepper label="Courts" error={errors.courts} value={String(draft.courts)} onChange={(value) => set('courts', value)} />
          <Stepper label="Player limit" error={errors.cap} value={String(draft.cap)} onChange={(value) => set('cap', value)} />
        </Form>
      </Section>

      <Section title="Cost">
        <Form>
          <Field label="Court cost" prefix="$" error={errors.totalCost} value={String(draft.totalCost)}
            onChangeText={(value) => set('totalCost', value)} placeholder="0" keyboardType="decimal-pad" />
          <SegmentedControl label="Split" showLabel value={draft.splitMode === 'fixed' ? 'fixed' : 'even'} onChange={(value) => set('splitMode', value)}
            options={[{ value: 'even', label: 'Split evenly' }, { value: 'fixed', label: 'Fixed amount' }]}
            hint={draft.splitMode === 'fixed' ? 'Each player pays the amount you set.' : 'The total is divided among the players who are in.'} />
          {draft.splitMode === 'fixed' ? (
            <Field label="Amount per player" prefix="$" error={errors.fixedPerPlayer} value={String(draft.fixedPerPlayer)}
              onChangeText={(value) => set('fixedPerPlayer', value)} placeholder="0" keyboardType="decimal-pad" />
          ) : null}
        </Form>
      </Section>

      <Stack gap={12}>
        {invalid ? <Notice tone="danger">Check the highlighted fields and try again.</Notice> : null}
        {feedback}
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
      </Stack>
    </Stack>
  );
}
