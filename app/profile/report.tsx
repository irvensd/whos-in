import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Options, SafetyGate, safetyError } from '../../src/components/SafetyControls';
import { Button, Card, Field, Flash, Hint, Title } from '../../src/components/ui';
import { useApp } from '../../src/context';
import { reportReasons, validReport, type ReportReason } from '../../src/people';
import { playerProfileId } from '../../src/player-profile';

const reasons = (Object.keys(reportReasons) as ReportReason[]).map((value) => ({ value, label: reportReasons[value] }));

export default function ReportPlayerRoute() {
  const { playerId } = useLocalSearchParams();
  const id = playerProfileId(playerId);
  return <SafetyGate reports>{id ? <ReportForm key={id} playerId={id} /> : <Hint>This player is unavailable.</Hint>}</SafetyGate>;
}

function ReportForm({ playerId }: { playerId: string }) {
  const { store, state } = useApp();
  const router = useRouter();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState('');
  const tooLong = Array.from(details.trim()).length > 1000;
  if (playerId === state.profile?.id) return <Card><Hint>Choose another player to report.</Hint></Card>;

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
    <Card>
      <Title>Report submitted</Title>
      <Button label="View My Reports" onPress={() => router.replace('/profile/reports')} />
    </Card>
  ) : (
    <Card>
      <Options label="Why are you reporting this player?" options={reasons} selected={reason} onSelect={setReason} />
      <Field label="Additional details (optional)" placeholder="Tell us what happened…" value={details}
        onChangeText={setDetails} multiline error={tooLong ? 'Use 1,000 characters or fewer.' : undefined} />
      <Hint>Your report is private to you and authorized reviewers.</Hint>
      <Flash text={problem} />
      <Button label={sending ? 'Submitting…' : 'Submit report'} disabled={!reason || sending || tooLong} onPress={() => { void submit(); }} />
    </Card>
  );
}
