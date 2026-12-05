import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { Options, SafetyGate, SafetyLoading, safetyError, useSafetyData } from '../../src/components/SafetyControls';
import { Button, Card, Flash, Hint, SectionLabel, textStyles } from '../../src/components/ui';
import { useApp } from '../../src/context';
import type { InvitePreference, SafetyPreferences } from '../../src/people';
import { colors } from '../../src/theme';

const invitationOptions: { value: InvitePreference; label: string }[] = [
  { value: 'players', label: 'All signed-in players' },
  { value: 'connections', label: 'My connections only' },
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
      <Card>
        <SectionLabel>Profile</SectionLabel>
        <Hint>Signed-in players can find your name and username. A block hides both of your profiles from each other.</Hint>
        <Options label="Who can see your playing profile?" options={visibilityOptions} selected={values.visibility}
          onSelect={(visibility) => setDraft({ ...values, visibility })} />
      </Card>
      <Card>
        <SectionLabel>Connections</SectionLabel>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={[textStyles.strong, { flex: 1 }]}>Allow connection requests</Text>
          <Switch accessibilityLabel="Allow connection requests" value={values.allowRequests}
            trackColor={{ true: colors.inInk }}
            onValueChange={(allowRequests) => setDraft({ ...values, allowRequests })} />
        </View>
        <Hint>Existing connections and pending requests stay available.</Hint>
      </Card>
      <Card>
        <SectionLabel>Invitations</SectionLabel>
        <Hint>These choices apply to direct invitations when available.</Hint>
        <Options label="Who can invite you to groups?" options={invitationOptions} selected={values.groupInvites}
          onSelect={(groupInvites) => setDraft({ ...values, groupInvites })} />
        <Options label="Who can invite you to games?" options={invitationOptions} selected={values.gameInvites}
          onSelect={(gameInvites) => setDraft({ ...values, gameInvites })} />
      </Card>
      <Button label={saving ? 'Saving…' : 'Save privacy settings'} disabled={!draft || saving} onPress={() => { void save(); }} />
      <Flash text={feedback} />
      <Card>
        <SectionLabel>Safety</SectionLabel>
        <Button label="Blocked Players" variant="secondary" onPress={() => router.push('/profile/blocked')} />
        {store.supportsPlayerReports ? <Button label="My Reports" variant="secondary" onPress={() => router.push('/profile/reports')} /> : null}
      </Card>
    </>
  );
}
