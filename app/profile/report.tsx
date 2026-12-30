import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { leaveSheet } from '../../src/components/navigation';
import { SafetyGate, safetyError } from '../../src/components/SafetyControls';
import { Button, EmptyState, Field, Flash, Form, Notice, RadioList, Stack } from '../../src/components/ui';
import { useApp } from '../../src/context';
import { reportReasons, validReport, type ReportReason } from '../../src/people';
import { playerProfileId } from '../../src/player-profile';

const reasons = (Object.keys(reportReasons) as ReportReason[]).map((value) => ({ value, label: reportReasons[value] }));

export default function ReportPlayerRoute() {
  const { playerId } = useLocalSearchParams();
  const id = playerProfileId(playerId);
  return <SafetyGate reports>{id ? <ReportForm key={id} playerId={id} /> : <EmptyState icon="person-outline" title="Player unavailable" message="Open a player’s profile to report them." />}</SafetyGate>;
}

function ReportForm({ playerId }: { playerId: string }) {
  const { store, state } = useApp();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState('');
  const tooLong = Array.from(details.trim()).length > 1000;
  if (playerId === state.profile?.id) return <Notice tone="warning">Choose another player to report.</Notice>;

  async function submit() {
    if (!reason || !validReport(reason, details) || sending) return;
    setSending(true);
    setProblem('');
    try {
      await store.submitPlayerReport(playerId, reason, details.trim());
      setSent(true);
    } catch (error) {
      setProblem(safetyError(error));
    } finally {
      setSending(false);
    }
  }

  return sent ? (
    <EmptyState icon="checkmark-circle-outline" title="Report submitted" message="Your report is private to you and authorized reviewers.">
      <Button label="View your reports" onPress={() => leaveSheet('/profile/reports')} />
    </EmptyState>
  ) : (
    <Stack gap={16}>
      <RadioList label="Reason" options={reasons} value={reason} onChange={setReason} />
      <Form>
        <Field label="Details (optional)" placeholder="Describe what happened" value={details}
          hint="Only you and authorized reviewers can see this report."
          onChangeText={setDetails} multiline error={tooLong ? 'Use 1,000 characters or fewer.' : undefined} />
      </Form>
      <Flash text={problem} tone="danger" />
      <Button label={sending ? 'Submitting…' : 'Submit report'} disabled={!reason || sending || tooLong} onPress={() => { void submit(); }} />
    </Stack>
  );
}
