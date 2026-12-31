import { useState } from 'react';
import { formatMoney } from '../logic';
import { manualPaymentMethods, parsePaymentAmount } from '../payments';
import type { ManualPaymentMethod, Member } from '../types';
import { Avatar, Button, Field, Flash, Hint, List, ListItem, RadioList, SearchField, Stack, Text, TextButton } from './ui';

const methodOptions = (Object.keys(manualPaymentMethods) as ManualPaymentMethod[]).map((value) => ({
  value,
  label: manualPaymentMethods[value],
}));

export function RecordPaymentForm({ players, fee, remaining, onRecord, onCancel }: {
  players: Member[];
  fee: number;
  remaining: (id: string) => number;
  onRecord: (memberId: string, method: ManualPaymentMethod, amountCents: number) => Promise<void>;
  onCancel: () => void;
}) {
  const [query, setQuery] = useState('');
  const [memberId, setMemberId] = useState('');
  const [method, setMethod] = useState<ManualPaymentMethod>('cash');
  const [amount, setAmount] = useState(fee > 0 ? formatMoney(fee) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const selected = players.find((player) => player.id === memberId);
  const needle = query.trim().toLowerCase();
  const matches = players.filter((player) => player.name.toLowerCase().includes(needle));
  const amountCents = parsePaymentAmount(amount);
  const amountError = amount.trim() && amountCents == null ? 'Enter a positive amount with up to two decimal places.' : undefined;

  return (
    <Stack gap={16}>
      {selected ? (
        <>
          <List>
            <ListItem title={selected.name} leading={<Avatar name={selected.name} />}
              accessory={<TextButton label="Change" accessibilityLabel="Choose a different player" disabled={saving} onPress={() => setMemberId('')} />} />
          </List>
          {fee > 0 ? <Hint>Balance due ${formatMoney(remaining(selected.id))}</Hint> : null}
          <Field label="Amount received" prefix="$" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" error={amountError} />
          <RadioList
            label="Payment method"
            options={methodOptions}
            value={method}
            disabled={saving}
            onChange={setMethod}
          />
          <Flash text={error} tone="danger" />
          <Button
            label={saving ? 'Saving…' : 'Save payment'}
            disabled={saving || amountCents == null}
            onPress={async () => {
              if (amountCents == null) return;
              setSaving(true);
              setError('');
              try {
                await onRecord(selected.id, method, amountCents);
              } catch (failure) {
                setError(failure instanceof Error ? failure.message : 'Couldn’t record payment.');
              } finally {
                setSaving(false);
              }
            }}
          />
        </>
      ) : (
        <>
          <Text variant="headline" heading={3}>Choose a player</Text>
          {players.length > 8 ? (
            <SearchField label="Find someone" value={query} onChangeText={setQuery} />
          ) : null}
          {players.length > 8 && !needle ? <Hint>Search by name to record a payment.</Hint> : matches.length ? (
            <List>
              {matches.map((player) => (
                <ListItem
                  key={player.id}
                  title={player.name} value={player.guest ? 'Guest' : undefined}
                  leading={<Avatar name={player.name} />}
                  chevron={false}
                  onPress={() => {
                    setMemberId(player.id);
                    setAmount(fee > 0 ? formatMoney(remaining(player.id)) : '');
                    setMethod('cash');
                    setError('');
                  }}
                />
              ))}
            </List>
          ) : null}
          {needle && matches.length === 0 ? <Hint>No unpaid players match that name.</Hint> : null}
        </>
      )}
      <Button label="Cancel" variant="plain" disabled={saving} onPress={onCancel} />
    </Stack>
  );
}
