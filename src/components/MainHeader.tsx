import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GroupInvitationsEntry } from './GroupInvitationControls';
import { textStyles } from './ui';
import { avatarInitials } from '../player-profile';
import { colors } from '../theme';

export function MainHeader({ title, profile }: { title: string; profile: { id: string; name: string } }) {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">{title}</Text>
        <GroupInvitationsEntry key={profile.id} />
        <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={() => router.push('/profile')}
          style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}>
          <Text style={styles.initials}>{avatarInitials(profile.name)}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: colors.canvas },
  header: { alignSelf: 'center', width: '100%', maxWidth: 680, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingTop: 6, paddingBottom: 10 },
  title: { ...textStyles.strong, flex: 1, minWidth: 0, fontSize: 22, fontWeight: '700', letterSpacing: -0.6 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.inSoft, alignItems: 'center', justifyContent: 'center' },
  initials: { ...textStyles.strong, color: colors.inInk, fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.65 },
});
