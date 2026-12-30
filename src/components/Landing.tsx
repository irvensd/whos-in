import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { CourtSpot } from '../court';
import { space } from '../theme';
import { useTheme } from '../use-theme';
import { Court } from './Court';
import { DemoSignInButtons } from './SignInForm';
import { Button, Icon, Page, Stack, Text, TextButton, type IconName } from './ui';

const features: { icon: IconName; title: string; detail: string }[] = [
  { icon: 'chatbubble-outline', title: 'Share a game', detail: 'Post it in the group text. Players tap In, Out, or Maybe.' },
  { icon: 'people-outline', title: 'Fill the courts', detail: 'Four spots per court to start. Extra players wait in the order they replied.' },
  { icon: 'wallet-outline', title: 'Split the fee', detail: 'Divide it evenly or set an amount. Venmo and Cash App links fill it in.' },
];

const sample = ['Maya', 'Kai', 'Sam', ''];

function sampleCourt(arrived: boolean): CourtSpot[] {
  return sample.map((name, index) => {
    const taken = Boolean(name) && (arrived || index < 2);
    return { key: taken ? name : `open-${index}`, taken, name: taken ? name : '', mine: false };
  });
}

export function Landing({ onCreate, onSignIn }: { onCreate: () => void; onSignIn: () => void }) {
  const router = useRouter();
  const { colors } = useTheme();
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setArrived(true), 700);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Page width="narrow" gap={32} safeTop footer={
      <>
        <Button label="Create account" onPress={onCreate} />
        <Button label="Sign in" variant="plain" onPress={onSignIn} />
      </>
    }>
      <Stack gap={24} style={styles.intro}>
        <Court spots={sampleCourt(arrived)} />
        <Stack gap={8}>
          <Text variant="largeTitle" heading={1} align="center">Who’s In</Text>
          <Text color="secondary" align="center">Games, replies, and court fees for your pickleball group.</Text>
        </Stack>
      </Stack>

      <Stack gap={20} style={styles.features}>
        {features.map(({ icon, title, detail }) => (
          <View key={title} style={styles.feature}>
            <View style={styles.icon}><Icon name={icon} size="large" color={colors.tint} /></View>
            <Stack gap={2} style={styles.copy}>
              <Text variant="headline">{title}</Text>
              <Text variant="subhead" color="secondary">{detail}</Text>
            </Stack>
          </View>
        ))}
      </Stack>

      <DemoSignInButtons />
      <TextButton label="Privacy policy" tone="secondary" link center onPress={() => router.push('/privacy')} />
    </Page>
  );
}

const styles = StyleSheet.create({
  intro: { paddingTop: space[24] },
  features: { paddingHorizontal: space[8] },
  feature: { flexDirection: 'row', alignItems: 'flex-start', gap: space[16] },
  icon: { width: space[32], alignItems: 'center', paddingTop: space[4] },
  copy: { flex: 1, minWidth: 0 },
});
