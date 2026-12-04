import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SignInForm } from '../src/components/SignInForm';
import { Screen, textStyles } from '../src/components/ui';
import { useApp } from '../src/context';
import { colors } from '../src/theme';

export default function SignInScreen() {
  const router = useRouter();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const { ready, state } = useApp();
  const creating = mode === 'up';

  useEffect(() => {
    if (ready && state.profile) router.replace('/username-setup');
  }, [ready, router, state.profile]);

  if (!ready || state.profile) {
    return (
      <Screen>
        <ActivityIndicator color={colors.court} style={{ marginTop: 40 }} />
      </Screen>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Screen>
        <ScrollView
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.content}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to home"
            hitSlop={8}
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace('/');
            }}
            style={styles.back}
          >
            <Ionicons name="chevron-back" size={22} color={colors.ink} />
            <Text style={textStyles.strong}>Home</Text>
          </Pressable>
          <SignInForm
            key={creating ? 'up' : 'in'}
            initialMode={creating ? 'up' : 'in'}
            title={creating ? 'Create an account' : 'Sign in'}
            description="This account stays yours when you switch phones."
          />
        </ScrollView>
      </Screen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  content: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 720,
    paddingTop: 8,
    paddingBottom: 36,
    gap: 18,
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: 44,
    marginLeft: -6,
    gap: 2,
  },
});
