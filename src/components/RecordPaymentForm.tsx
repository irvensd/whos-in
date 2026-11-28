import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { formatMoney } from '../logic';
import { manualPaymentMethods, parsePaymentAmount } from '../payments';
import { colors } from '../theme';
import type { ManualPaymentMethod, Member } from '../types';
import { Button, Field, Hint, textStyles } from './ui';

export function RecordPaymentForm({ players, fee, onRecord, onCancel }: {
  players: Member[];
  fee: number;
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

  return (
    <View style={{ gap: 12 }}>
      {selected ? (
        <>
          <Text style={textStyles.strong}>{selected.name}</Text>
          <Button label="Choose a different player" variant="ghost" disabled={saving} onPress={() => setMemberId('')} />
          <Field label="Amount received ($)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
          {amount.trim() && amountCents == null ? <Hint>Enter a positive amount with up to two decimal places.</Hint> : null}
          <View accessibilityRole="radiogroup" accessibilityLabel="Payment method" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(Object.keys(manualPaymentMethods) as ManualPaymentMethod[]).map((option) => (
              <Pressable
                key={option}
                accessibilityRole="radio"
                accessibilityState={{ checked: method === option, disabled: saving }}
                disabled={saving}
                onPress={() => setMethod(option)}
                style={{ backgroundColor: method === option ? colors.lime : colors.wash, borderRadius: 12, padding: 12 }}
              >
                <Text style={textStyles.strong}>{manualPaymentMethods[option]}</Text>
              </Pressable>
            ))}
          </View>
          <Button
            label={saving ? 'Saving…' : 'Record as paid'}
            disabled={saving || amountCents == null}
            onPress={async () => {
              if (amountCents == null) return;
              setSaving(true);
              setError('');
              try {
                await onRecord(selected.id, method, amountCents);
              } catch (failure) {
                setError(failure instanceof Error ? failure.message : 'Could not record payment.');
              } finally {
                setSaving(false);
              }
            }}
          />
          {error ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text> : null}
        </>
      ) : (
        <>
          <Text style={textStyles.strong}>Choose a player</Text>
          {players.length > 8 ? <Field label="Find a player" value={query} onChangeText={setQuery} placeholder="Player name" /> : null}
          {players.length > 8 && !needle ? <Hint>Search by name to record a payment.</Hint> : (
            matches.map((player) => (
              <Button
                key={player.id}
                label={player.guest ? `${player.name} · Guest` : player.name}
                variant="secondary"
                onPress={() => {
                  setMemberId(player.id);
                  setAmount(fee > 0 ? formatMoney(fee) : '');
                  setMethod('cash');
                  setError('');
                }}
              />
            ))
          )}
          {needle && matches.length === 0 ? <Hint>No unpaid players match that name.</Hint> : null}
        </>
      )}
      <Button label="Cancel" variant="ghost" disabled={saving} onPress={onCancel} />
    </View>
  );
}
