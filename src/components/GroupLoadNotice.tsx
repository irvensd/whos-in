import { useRouter } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import type { GroupLoadIssue } from '../use-group-view';
import { Button, Hint, Lede, Screen, textStyles, Title } from './ui';

type GroupStatusProps = {
  issue?: GroupLoadIssue;
  retrying: boolean;
  retry: () => void;
};

export function GroupLoadNotice({ issue, retrying, retry, cached }: GroupStatusProps & { cached?: boolean }) {
  if (issue !== 'offline' && issue !== 'failed') return null;

  return (
    <View style={styles.notice}>
      <View role="status" accessibilityLiveRegion="polite" style={styles.message}>
        <Text style={textStyles.strong}>{issue === 'offline' ? 'Offline' : 'Couldn’t load group'}</Text>
        {cached ? <Hint>Showing the last synced details.</Hint> : issue === 'offline' ? <Hint>Can’t reach the group server.</Hint> : null}
      </View>
      <Button label={retrying ? 'Retrying…' : 'Retry'} variant="secondary" style={styles.retry} onPress={retry} disabled={retrying} />
    </View>
  );
}

export function GroupLoadScreen({ issue, retrying, retry }: GroupStatusProps) {
  const router = useRouter();
  if (!issue) {
    return (
      <Screen>
        <ActivityIndicator accessibilityLabel="Loading group" color={colors.court} style={{ marginTop: 40 }} />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.screenBody}>
        {issue === 'private' ? (
          <>
            <Title>Private group</Title>
            <Lede>Ask the organizer for an invite code to open this group.</Lede>
            <Button label="Enter a code" onPress={() => router.push('/join')} />
          </>
        ) : issue === 'missing' ? (
          <>
            <Title>Group unavailable</Title>
            <Lede>This group could not be found.</Lede>
          </>
        ) : (
          <GroupLoadNotice issue={issue} retrying={retrying} retry={retry} />
        )}
        <Button label="Home" variant="ghost" onPress={() => router.replace('/')} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.maybeSoft,
  },
  message: { flex: 1, gap: 2 },
  retry: { flex: 0 },
  screenBody: { paddingTop: 16, gap: 14 },
});
