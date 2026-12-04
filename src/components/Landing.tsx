import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { DemoSignInButtons } from './SignInForm';
import { Button, Card, Eyebrow, Hint, Lede, Title, textStyles } from './ui';

export function Landing({ onCreate, onSignIn }: { onCreate: () => void; onSignIn: () => void }) {
  return (
    <View style={styles.root}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View>
          <View style={styles.mark}>
            <Ionicons name="tennisball" size={26} color={colors.limeInk} />
          </View>
          <Eyebrow>Pickleball</Eyebrow>
          <Title>Who's in.</Title>
          <Lede>Games, replies, and court fees for your group, all in one place.</Lede>
        </View>

        <Card>
          <Hint>Share a game in the group text. Players tap In, Out, or Maybe.</Hint>
          <Hint>The cap starts at four spots per court. Anyone past that waits, in the order they tapped.</Hint>
          <Hint>The court fee splits evenly, or the host sets an amount. Venmo and Cash App links include it.</Hint>
        </Card>

        <DemoSignInButtons />
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.footerInner}>
          <Button label="Create account" onPress={onCreate} style={styles.action} />
          <Button label="Sign in" variant="secondary" onPress={onSignIn} style={styles.action} />
          <Link href="/privacy" asChild>
            <Pressable accessibilityRole="link" hitSlop={8} style={styles.privacy}>
              <Text style={styles.privacyLabel}>Privacy policy</Text>
            </Pressable>
          </Link>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 720,
    paddingTop: 28,
    paddingBottom: 28,
    gap: 22,
  },
  mark: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: 12,
  },
  footerInner: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 720,
    gap: 10,
  },
  action: { flexGrow: 0, flex: 0 },
  privacy: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  privacyLabel: { ...textStyles.strong, color: colors.muted },
});
