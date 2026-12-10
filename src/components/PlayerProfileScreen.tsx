import AsyncStorage from '@react-native-async-storage/async-storage';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../context';
import { publicInviteOrigin } from '../invites';
import type { PlayerAction } from '../people';
import { avatarInitials, playerProfileLink, profileSuggestions, type PlayerProfile } from '../player-profile';
import { copyText, shareText } from '../share';
import { colors } from '../theme';
import { SignOutButton } from './SignOutButton';
import { Button, Card, Confirm, Flash, Hint, Lede, Row, Screen, SectionLabel, textStyles, Title } from './ui';

export function ProfileScroll({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) {
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const scroll = (
    <ScrollView
      automaticallyAdjustKeyboardInsets={!footer && Platform.OS === 'ios'}
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={footer ? [styles.page, styles.editPage] : styles.page}
    >
      {children}
    </ScrollView>
  );

  return (
    <Screen>
      {footer ? (
        <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={headerHeight}>
          {scroll}
          <View style={styles.footer}>{footer}</View>
        </KeyboardAvoidingView>
      ) : scroll}
    </Screen>
  );
}

export function usePlayerProfile(target: string | null) {
  const { store } = useApp();
  const [state, setState] = useState<{ profile: PlayerProfile | null; error: string } | null>(null);
  const refreshRef = useRef<(() => void) | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    let generation = 0;
    const refresh = () => {
      const request = ++generation;
      void store.playerProfile(target).then((profile) => {
        if (active && request === generation) setState({ profile, error: '' });
      }).catch((error: unknown) => {
        if (active && request === generation) setState({ profile: null, error: error instanceof Error ? error.message : 'Could not open this player profile.' });
      });
    };
    const clearAndRefresh = () => { setState(null); refresh(); };
    const unsubscribe = store.subscribeToSafety(clearAndRefresh);
    refreshRef.current = refresh;
    refresh();
    const foreground = AppState.addEventListener('change', (state) => { if (state === 'active') clearAndRefresh(); });
    const interval = target ? setInterval(refresh, 30000) : undefined;
    return () => {
      active = false;
      unsubscribe();
      refreshRef.current = null;
      foreground.remove();
      clearInterval(interval);
      setState(null);
    };
  }, [store, target]));
  return { state, retry: () => { setState(null); refreshRef.current?.(); } };
}

export function ProfileLoadNotice({ error, retry }: { error?: string; retry?: () => void }) {
  return (
    <ProfileScroll>
      {error ? (
        <Card>
          <Title>Profile unavailable</Title>
          <Lede>{error}</Lede>
          {retry ? <Button label="Try again" onPress={retry} /> : null}
        </Card>
      ) : <ActivityIndicator accessibilityLabel="Loading player profile" color={colors.court} />}
    </ProfileScroll>
  );
}

export function PlayerAvatar({ profile, preview, size = 92 }: {
  profile: Pick<PlayerProfile, 'id' | 'name'> & { details?: { avatarVersion: string | null } };
  preview?: string;
  size?: number;
}) {
  const { store } = useApp();
  const version = profile.details?.avatarVersion;
  const [image, setImage] = useState<{ version: string; uri: string }>();
  const [failedUri, setFailedUri] = useState('');
  useEffect(() => {
    if (!version || preview) return;
    let active = true;
    void store.playerAvatar(profile.id).then((uri) => {
      if (active) setImage({ version, uri });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [preview, profile.id, store, version]);
  const uri = preview || (version && image?.version === version ? image.uri : '');
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      {uri && uri !== failedUri ? (
        <Image accessibilityLabel={`Photo of ${profile.name}`} style={styles.avatarImage} source={{ uri }} onError={() => setFailedUri(uri)} />
      ) : <Text style={[styles.initials, { fontSize: Math.round(size / 3) }]}>{avatarInitials(profile.name)}</Text>}
    </View>
  );
}

function profileUrl(id: string) {
  const origin = Platform.OS === 'web' && typeof window !== 'undefined'
    ? window.location.origin : process.env.EXPO_PUBLIC_INVITE_WEB_URL?.trim() || publicInviteOrigin;
  return playerProfileLink(origin, id) || Linking.createURL(`profile/${id}`);
}

export function PlayerProfileScreen({ target }: { target: string | null }) {
  const router = useRouter();
  const { store, flash } = useApp();
  const { state, retry } = usePlayerProfile(target);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [showActions, setShowActions] = useState(false);
  if (!state?.profile) return <ProfileLoadNotice error={state?.error} retry={retry} />;
  const profile = state.profile;
  const details = profile.details;
  const place = details && [details.city, details.region, details.countryCode].filter(Boolean).join(', ');

  async function changeConnection(action: PlayerAction) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await store.actOnPeople(action);
      setShowActions(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not update this request.');
    } finally {
      setBusy(false);
    }
  }

  async function blockPlayer() {
    if (busy) return;
    setBusy(true);
    try {
      await store.setPlayerBlock(profile.id, true);
      router.replace('/profile/blocked');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not block this player.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ProfileScroll>
      <Card>
        <View style={styles.identity}>
          <PlayerAvatar profile={profile} />
          <Title>{profile.name || 'Player'}</Title>
          {profile.username ? <Hint>{`@${profile.username}`}</Hint> : null}
          {place ? <Hint>{place}</Hint> : null}
          {details?.bio ? <Lede>{details.bio}</Lede> : null}
          {details ? <Text style={textStyles.strong}>{details.connectionCount === 1 ? '1 connection' : `${details.connectionCount} connections`}</Text> : null}
        </View>
        {profile.owner ? (
          <>
            <Row>
              <Button label="Edit Profile" onPress={() => router.push('/profile/edit')} />
              {profile.username ? <Button label="Share Profile" variant="secondary" onPress={async () => {
                const url = profileUrl(profile.id);
                setMessage(await (Platform.OS === 'web' ? copyText(url) : shareText(url)));
              }} /> : null}
            </Row>
            <Row>
              <Button label="Connections" variant="secondary" onPress={() => router.dismissTo('/players')} />
              <Button label="Account Settings" variant="secondary" onPress={() => router.push('/you')} />
            </Row>
            <Button label="Privacy & Safety" variant="secondary" onPress={() => router.push('/profile/safety')} />
            <SignOutButton />
          </>
        ) : (
          <>
            <ConnectionActions profile={profile} busy={busy} onAction={changeConnection} />
            {store.groupInvitations ? <InvitePlayerToGroup key={profile.id} playerId={profile.id} /> : null}
            <Button label={showActions ? 'Close player actions' : 'Player actions'} variant="secondary" onPress={() => setShowActions(!showActions)} />
            {showActions ? (
              <View style={{ gap: 12 }}>
                {profile.relationship?.status === 'connected' ? (
                  <Confirm label="Remove connection" prompt={`Remove your connection with ${profile.name}?`}
                    confirmLabel="Remove" cancelLabel="Keep connection"
                    onConfirm={() => {
                      if (profile.relationship) void changeConnection({ type: 'remove', requestId: profile.relationship.requestId });
                    }} subtle />
                ) : null}
                {store.supportsPlayerReports ? <Button label="Report player" variant="secondary"
                  onPress={() => router.push({ pathname: '/profile/report', params: { playerId: profile.id } })} /> : null}
                <Confirm label="Block player" prompt="This removes your connection and stops direct interactions. You can still share a group or game."
                  confirmLabel="Block" cancelLabel="Cancel" onConfirm={() => { void blockPlayer(); }} />
              </View>
            ) : null}
          </>
        )}
        <Flash text={message || flash} />
      </Card>
      {details ? <PlayingProfile details={details} /> : <Hint>Playing details are shared with connections.</Hint>}
      {details && profile.owner ? <ProfileCompletion key={profile.id} details={details} id={profile.id} /> : null}
    </ProfileScroll>
  );
}

function InvitePlayerToGroup({ playerId }: { playerId: string }) {
  const { store } = useApp();
  const router = useRouter();
  const [eligible, setEligible] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    void store.groupInvitations?.eligibleGroups(playerId).then((groups) => {
      if (active) setEligible(groups.length > 0);
    }).catch(() => { if (active) setEligible(false); });
    return () => { active = false; setEligible(false); };
  }, [store, playerId]));

  return eligible ? <Button label="Invite to group" variant="secondary"
    onPress={() => router.push({ pathname: '/invite-player', params: { playerId } })} /> : null;
}

function ConnectionActions({ profile, busy, onAction }: {
  profile: PlayerProfile; busy: boolean; onAction: (action: PlayerAction) => void;
}) {
  const relationship = profile.relationship;
  if (!relationship) return <Button label="Connect" disabled={busy} onPress={() => onAction({ type: 'request', playerId: profile.id })} />;
  if (relationship.status === 'outgoing') return <Button label="Cancel request" variant="secondary" disabled={busy}
    onPress={() => onAction({ type: 'cancel', requestId: relationship.requestId })} />;
  if (relationship.status === 'connected') return <Hint>Connected</Hint>;
  return (
    <Row>
      <Button label="Accept request" disabled={busy} onPress={() => onAction({ type: 'respond', requestId: relationship.requestId, accept: true })} />
      <Button label="Decline request" variant="secondary" disabled={busy} onPress={() => onAction({ type: 'respond', requestId: relationship.requestId, accept: false })} />
    </Row>
  );
}

function PlayingProfile({ details }: { details: NonNullable<PlayerProfile['details']> }) {
  const values = [
    ['Skill (self-assessed)', details.skillLevel],
    ['DUPR (self-reported)', details.duprRating?.toFixed(3)],
    ['Playing style', details.playingStyle],
    ['Preferred format', details.preferredFormat],
    ['Dominant hand', details.dominantHand],
  ].filter(([, value]) => value);
  const memberSince = details.memberSince
    ? new Date(`${details.memberSince}-01T12:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
  return (
    <Card>
      <SectionLabel>Playing profile</SectionLabel>
      {values.map(([label, value]) => (
        <View key={label} style={styles.detail}>
          <Hint>{label}</Hint>
          <Text style={textStyles.strong}>{value}</Text>
        </View>
      ))}
      {!values.length ? <Hint>No playing preferences added yet.</Hint> : null}
      {details.availability.length ? (
        <>
          <SectionLabel>General availability</SectionLabel>
          <View style={styles.availability}>
            {details.availability.map((slot) => <Text key={slot} style={styles.tag}>{slot}</Text>)}
          </View>
        </>
      ) : null}
      {memberSince ? <Hint>{`Member since ${memberSince}`}</Hint> : null}
    </Card>
  );
}

function ProfileCompletion({ details, id }: { details: NonNullable<PlayerProfile['details']>; id: string }) {
  const { store } = useApp();
  const [visible, setVisible] = useState(false);
  const key = `whosin.profile-suggestion.v1:${store.profileScope}:${id}`;
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(key).then((dismissed) => { if (active) setVisible(!dismissed); }).catch(() => undefined);
    return () => { active = false; };
  }, [key]);
  const suggestions = profileSuggestions(details, store.supportsProfilePhotos);
  if (!visible || !suggestions.length) return null;
  return (
    <Card>
      <SectionLabel>Help other players get to know you</SectionLabel>
      <Hint>{suggestions.join(' · ')}</Hint>
      <Link href="/profile/edit" style={textStyles.strong}>Edit profile</Link>
      <Button label="Dismiss suggestion" variant="ghost" onPress={() => {
        setVisible(false);
        void AsyncStorage.setItem(key, 'dismissed').catch(() => undefined);
      }} />
    </Card>
  );
}

const styles = StyleSheet.create({
  page: { alignSelf: 'center', width: '100%', maxWidth: 620, paddingVertical: 20, paddingBottom: 40, gap: 14 },
  editPage: { paddingTop: 8, paddingBottom: 16, gap: 10 },
  keyboard: { flex: 1 },
  footer: {
    width: '100%', maxWidth: 620, alignSelf: 'center', paddingTop: 10, gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line,
  },
  identity: { alignItems: 'center', gap: 7 },
  avatar: { width: 92, height: 92, borderRadius: 46, backgroundColor: colors.court, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', alignSelf: 'center' },
  avatarImage: { width: '100%', height: '100%' },
  initials: { color: colors.lime, fontSize: 30, fontWeight: '700' },
  detail: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  availability: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { color: colors.inInk, backgroundColor: colors.inSoft, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 10 },
});
