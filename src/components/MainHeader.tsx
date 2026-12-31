import { Stack, useRouter } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../context';
import { features } from '../features';
import { radius, size, space } from '../theme';
import { themedStyles } from '../use-theme';
import { useInvitationCount } from './GroupInvitationControls';
import { barElements, nativeBar, shownActions, type BarActions } from './navigation';
import { PlayerAvatar, useOwnPhoto } from './PlayerProfileScreen';
import { IconButton, Tappable, Text, useContentStyle } from './ui';

type Props = { title: string; wide?: boolean; actions?: BarActions };

/** The top of each tab: screen actions, invitations, and the way into your account. */
export function MainHeader(props: Props) {
  const profile = useApp().state.profile;
  return profile ? <Header key={profile.id} {...props} id={profile.id} name={profile.name} /> : null;
}

function Header({ title, wide, actions = [], id, name }: Props & { id: string; name: string }) {
  const router = useRouter();
  const { top } = useSafeAreaInsets();
  const styles = useStyles();
  const content = useContentStyle(wide ? 'wide' : 'content');
  const count = useInvitationCount();
  const accountLabel = features.social ? 'Your profile' : 'Account settings';
  const openAccount = () => router.push(features.social ? '/profile' : '/you');
  const avatarVersion = useOwnPhoto(features.social);
  const avatar = <PlayerAvatar decorative profile={{ id, name, details: { avatarVersion } }} size={nativeBar ? size.compact : size.touch} />;
  const all: BarActions = [
    ...actions,
    count !== null && { label: count ? `Invitations (${count})` : 'Invitations', icon: 'mail-outline', badge: count, onPress: () => router.push('/invitations') },
  ];

  if (nativeBar) {
    return (
      <Stack.Toolbar placement="right">
        {barElements(all)}
        <Stack.Toolbar.View hidesSharedBackground separateBackground>
          <Tappable label={accountLabel} style={styles.account} feedback="scale" onPress={openAccount}>
            {avatar}
          </Tappable>
        </Stack.Toolbar.View>
      </Stack.Toolbar>
    );
  }

  return (
    <View style={[styles.bar, { paddingTop: top }]}>
      <View style={[content, styles.header]}>
        <Text variant="largeTitle" heading={1} style={styles.title}>{title}</Text>
        {shownActions(all).map((action) => action.onPress ? (
          <View key={action.icon}>
            <IconButton filled icon={action.icon} label={action.label} expanded={action.expanded} onPress={action.onPress} />
            {action.badge ? (
              <View pointerEvents="none" aria-hidden style={styles.badge}>
                <Text variant="tab" numeric allowFontScaling={false} style={styles.badgeText}>{action.badge > 99 ? '99+' : String(action.badge)}</Text>
              </View>
            ) : null}
          </View>
        ) : null)}
        <Tappable label={accountLabel} style={styles.account} feedback="scale" onPress={openAccount}>
          {avatar}
        </Tappable>
      </View>
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  bar: { backgroundColor: colors.canvas },
  header: { flexDirection: 'row', alignItems: 'center', gap: space[8], paddingTop: space[16], paddingBottom: space[12] },
  title: { flex: 1, minWidth: 0 },
  account: { width: size.touch, height: size.touch, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute', top: -space[4], right: -space[4], minWidth: size.icon, height: size.icon, paddingHorizontal: space[4],
    borderRadius: radius.full, backgroundColor: colors.badge, alignItems: 'center', justifyContent: 'center',
  },
  badgeText: { color: colors.onBadge },
}));
