import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { SafetyGate, SafetyLoading, safetyError, useSafetyData } from '../../src/components/SafetyControls';
import { Button, Flash, List, ListItem, RadioList, Section, Stack, SwitchRow } from '../../src/components/ui';
import { useApp } from '../../src/context';
import type { InvitePreference, SafetyPreferences } from '../../src/people';

const invitationOptions: { value: InvitePreference; label: string }[] = [
  { value: 'players', label: 'All signed-in players' },
  { value: 'connections', label: 'Connections only' },
  { value: 'nobody', label: 'Nobody' },
];
const visibilityOptions: { value: SafetyPreferences['visibility']; label: string }[] = invitationOptions.slice(0, 2).flatMap((item) =>
  item.value === 'nobody' ? [] : [{ ...item, value: item.value }]);

export default function SafetyRoute() {
  return <SafetyGate><PrivacySettings /></SafetyGate>;
}

function PrivacySettings() {
  const { store } = useApp();
  const router = useRouter();
  const load = useCallback(() => store.playerSafety(), [store]);
  const { data, setData, error, retry } = useSafetyData(load);
  const [draft, setDraft] = useState<SafetyPreferences | null>(null);
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  if (!data) return <SafetyLoading error={error} retry={retry} />;
  const values = draft ?? data;

  async function save() {
    if (!draft || saving) return;
    setSaving(true);
    setFeedback('');
    try {
      setData(await store.savePlayerSafety(draft));
      setDraft(null);
      setFeedback('Privacy settings saved.');
    } catch (problem) {
      setFeedback(safetyError(problem));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Section title="Profile" footer="Signed-in players can find your name and username. A block hides both of your profiles from each other.">
        <RadioList label="Who can see your playing profile" options={visibilityOptions} value={values.visibility}
          onChange={(visibility) => setDraft({ ...values, visibility })} />
      </Section>
      <Section title="Connections">
        <List>
          <SwitchRow label="Allow connection requests" description="Existing connections and pending requests stay available."
            value={values.allowRequests} onChange={(allowRequests) => setDraft({ ...values, allowRequests })} />
        </List>
      </Section>
      <Section title="Invitations" footer="These choices apply to direct invitations when available.">
        <Stack gap={16}>
        <RadioList label="Who can invite you to groups" options={invitationOptions} value={values.groupInvites}
          onChange={(groupInvites) => setDraft({ ...values, groupInvites })} />
        <RadioList label="Who can invite you to games" options={invitationOptions} value={values.gameInvites}
          onChange={(gameInvites) => setDraft({ ...values, gameInvites })} />
        </Stack>
      </Section>
      <Stack gap={12}>
        <Flash text={feedback} tone={feedback === 'Privacy settings saved.' ? 'success' : 'danger'} />
        <Button label={saving ? 'Saving…' : 'Save changes'} disabled={!draft || saving} onPress={() => { void save(); }} />
      </Stack>
      <Section title="Safety">
        <List>
          <ListItem icon="hand-left-outline" title="Blocked players" role="link" onPress={() => router.push('/profile/blocked')} />
          {store.supportsPlayerReports ? <ListItem icon="flag-outline" title="Your reports" role="link" onPress={() => router.push('/profile/reports')} /> : null}
        </List>
      </Section>
    </>
  );
}
