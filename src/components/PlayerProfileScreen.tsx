import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image, type ImageRef } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform, View } from 'react-native';
import { useApp } from '../context';
import { publicInviteOrigin } from '../invites';
import type { PlayerAction } from '../people';
import { photoRetryMs } from '../player-cache';
import { playerProfileLink, profileSuggestions, type PlayerProfile } from '../player-profile';
import { copyText, shareText } from '../share';
import { radius, size as tokenSize } from '../theme';
import { useTheme } from '../use-theme';
import { HeaderActions, nativeBar, type BarItem } from './navigation';
import { UnavailableScreen } from './GroupLoadNotice';
import { SignOutButton } from './SignOutButton';
import { AppFlash } from './AppFlash';
import {
  Avatar, Badge, Button, Cluster, Confirm, confirmNatively, Disclosure, ErrorState, Flash, List, ListItem,
  Loading, Notice, Page, Row, Section, Stack, Text, TextButton,
} from './ui';

type ProfileState = { profile: PlayerProfile | null; error: string } | null;

/** With `reuse`, a profile seen in the last few minutes shows at once while a fresh copy loads. */
export function usePlayerProfile(target: string | null, reuse = false) {
  const { store } = useApp();
  const recall = useCallback((): ProfileState => {
    const profile = reuse ? store.players.profile(target) : null;
    return profile ? { profile, error: '' } : null;
  }, [reuse, store, target]);
  const [state, setState] = useState<ProfileState>(recall);
  const refreshRef = useRef<(() => void) | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    let generation = 0;
    if (reuse) setState(recall());
    const refresh = () => {
      const request = ++generation;
      void store.playerProfile(target).then((profile) => {
        if (active && request === generation) setState({ profile, error: '' });
      }).catch((error: unknown) => {
        if (active && request === generation) setState({ profile: null, error: error instanceof Error ? error.message : 'Couldn’t open this player profile.' });
      });
    };
    const clearAndRefresh = () => { setState(recall()); refresh(); };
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
      if (!reuse) setState(null);
    };
  }, [recall, reuse, store, target]));
  return { state, retry: () => { setState(null); refreshRef.current?.(); } };
}

export function ProfileLoadNotice({ error, retry }: { error?: string; retry?: () => void }) {
  if (!error) return <Loading label="Loading player profile" full />;
  if (retry) {
    return (
      <Page>
        <ErrorState message={error} onRetry={retry} />
      </Page>
    );
  }
  return <UnavailableScreen icon="person-outline" title="Profile unavailable" message={error} />;
}

/** The version of your own photo, checked again when the screen or the app comes back into view. */
export function useOwnPhoto(enabled: boolean) {
  const { store, online } = useApp();
  const read = store.players.ownPhoto;
  const version = useSyncExternalStore(store.players.subscribe, read, read);
  useFocusEffect(useCallback(() => {
    if (!enabled || !online) return undefined;
    // A failed check keeps what is already showing.
    const refresh = () => { store.refreshOwnProfile().catch(() => undefined); };
    refresh();
    const foreground = AppState.addEventListener('change', (next) => { if (next === 'active') refresh(); });
    return () => foreground.remove();
  }, [enabled, online, store]));
  return enabled ? version : null;
}

export function PlayerAvatar({ profile, preview, size = tokenSize.avatarLarge, decorative }: {
  profile: Pick<PlayerProfile, 'id' | 'name'> & { details?: { avatarVersion: string | null } };
  preview?: string;
  size?: number;
  decorative?: boolean;
}) {
  const { store } = useApp();
  const { id } = profile;
  const version = preview ? null : profile.details?.avatarVersion;
  const key = `${id}/${version}`;
  const read = () => store.players.photo(id, version);
  const cached = useSyncExternalStore(store.players.subscribe, read, read);
  // Held here too, so a long list keeps every photo on screen.
  const [held, setHeld] = useState<{ key: string; photo: ImageRef } | null>(() => cached ? { key, photo: cached } : null);
  const [failedUri, setFailedUri] = useState('');
  useEffect(() => {
    if (!version) return undefined;
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const load = (attempts: number) => {
      void store.players.loadPhoto(id, version).then((photo) => {
        if (!active) return;
        if (photo) setHeld({ key: `${id}/${version}`, photo });
        else if (attempts > 1) retry = setTimeout(() => load(attempts - 1), photoRetryMs);
      });
    };
    load(3);
    return () => { active = false; clearTimeout(retry); };
  }, [id, store, version]);
  const source = preview ? (preview === failedUri ? null : { uri: preview }) : cached ?? (held?.key === key ? held.photo : null);
  const { colors } = useTheme();
  if (!source) return <Avatar name={profile.name} diameter={size} />;
  return (
    <View aria-hidden={decorative} style={{ width: size, height: size, borderRadius: radius.full, backgroundColor: colors.fill, overflow: 'hidden' }}>
      <Image accessibilityLabel={decorative ? undefined : `Photo of ${profile.name}`} style={{ width: size, height: size }} source={source}
        contentFit="cover" loading="eager" onError={() => setFailedUri(preview ?? '')} />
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
  const { store } = useApp();
  const { state, retry } = usePlayerProfile(target, true);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [showActions, setShowActions] = useState(false);
  // Until the profile arrives, show what the list it was opened from already knew.
  const known = !state && target ? store.players.identity(target) : null;
  if (known) {
    return (
      <Page>
        <ProfileHeader player={{ ...known, details: { avatarVersion: known.avatarVersion ?? null } }} />
        <Loading label="Loading player profile" />
      </Page>
    );
  }
  if (!state?.profile) return <ProfileLoadNotice error={state?.error} retry={retry} />;
  const profile = state.profile;
  const details = profile.details;

  async function changeConnection(action: PlayerAction) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await store.actOnPeople(action);
      setShowActions(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Couldn’t update this request.');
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
      setMessage(error instanceof Error ? error.message : 'Couldn’t block this player.');
    } finally {
      setBusy(false);
    }
  }

  const report = () => router.push({ pathname: '/profile/report', params: { playerId: profile.id } });
  const removePrompt = `Remove your connection with ${profile.name}?`;
  const blockPrompt = 'This removes your connection and stops direct interactions. You can still share a group or game.';
  const remove = () => {
    if (profile.relationship) void changeConnection({ type: 'remove', requestId: profile.relationship.requestId });
  };
  const more: BarItem[] = [
    ...(store.supportsPlayerReports ? [{ label: 'Report player', icon: 'flag-outline' as const, onPress: report }] : []),
    ...(profile.relationship?.status === 'connected' ? [{ label: 'Remove connection', destructive: true, onPress: () => confirmNatively({
      title: 'Remove connection', prompt: removePrompt, confirmLabel: 'Remove', cancelLabel: 'Cancel', onConfirm: remove }) }] : []),
    { label: 'Block player', icon: 'hand-left-outline', destructive: true, onPress: () => confirmNatively({
      title: `Block ${profile.name}?`, prompt: blockPrompt, confirmLabel: 'Block', cancelLabel: 'Cancel', onConfirm: () => { void blockPlayer(); } }) },
  ];

  return (
    <Page>
      <ProfileHeader player={profile} details={details} />
      {profile.owner ? null : <HeaderActions actions={[{ label: 'More actions', icon: 'ellipsis-horizontal', menu: more }]} />}
      <AppFlash />
      <Flash text={message} tone={message === 'Copied.' || message === 'Shared.' ? 'success' : 'danger'} />
      {profile.owner ? (
        <>
          <Row>
            <Button label="Edit profile" variant="secondary" onPress={() => router.push('/profile/edit')} />
            {profile.username ? <Button label="Share profile" variant="secondary" onPress={async () => {
              const url = profileUrl(profile.id);
              setMessage(await (Platform.OS === 'web' ? copyText(url) : shareText(url)));
            }} /> : null}
          </Row>
          <List>
            <ListItem icon="people-outline" title="Connections" role="link" onPress={() => router.dismissTo('/players')} />
            <ListItem icon="settings-outline" title="Account settings" role="link" onPress={() => router.push('/you')} />
            <ListItem icon="shield-checkmark-outline" title="Privacy and safety" role="link" onPress={() => router.push('/profile/safety')} />
          </List>
        </>
      ) : (
        <Stack gap={12}>
          <ConnectionActions profile={profile} busy={busy} onAction={changeConnection} />
          {store.groupInvitations ? <InvitePlayerToGroup key={profile.id} playerId={profile.id} /> : null}
        </Stack>
      )}
      {details ? <PlayingProfile details={details} /> : <Notice>Playing details are shared with connections.</Notice>}
      {details && profile.owner ? <ProfileCompletion key={profile.id} details={details} id={profile.id} /> : null}
      {profile.owner ? <SignOutButton /> : nativeBar ? null : (
        <List>
          <Disclosure icon="ellipsis-horizontal" title="More actions" open={showActions} onToggle={() => setShowActions(!showActions)}>
            <List>
              {store.supportsPlayerReports ? (
                <ListItem title="Report player" role="link" onPress={report} />
              ) : null}
              {profile.relationship?.status === 'connected' ? (
                <Confirm row label="Remove connection" prompt={removePrompt}
                  confirmLabel="Remove" cancelLabel="Cancel" onConfirm={remove} />
              ) : null}
              <Confirm row label="Block player" prompt={blockPrompt}
                confirmLabel="Block" cancelLabel="Cancel" onConfirm={() => { void blockPlayer(); }} />
            </List>
          </Disclosure>
        </List>
      )}
    </Page>
  );
}

function ProfileHeader({ player, details }: {
  player: Parameters<typeof PlayerAvatar>[0]['profile'] & { username: string | null };
  details?: PlayerProfile['details'];
}) {
  const place = details && [details.city, details.region, details.countryCode].filter(Boolean).join(', ');
  return (
    <Stack gap={12} style={{ alignItems: 'center' }}>
      <PlayerAvatar profile={player} />
      <Stack gap={2}>
        <Text variant="title1" heading={1} align="center">{player.name || 'Player'}</Text>
        {player.username ? <Text color="secondary" align="center">{`@${player.username}`}</Text> : null}
        {place ? <Text variant="subhead" color="secondary" align="center">{place}</Text> : null}
      </Stack>
      {details?.bio ? <Text align="center">{details.bio}</Text> : null}
      {details ? <Text variant="subhead" color="secondary" align="center">{details.connectionCount === 1 ? '1 connection' : `${details.connectionCount} connections`}</Text> : null}
    </Stack>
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
    return () => { active = false; };
  }, [store, playerId]));

  return eligible ? <Button label="Invite to group" icon="person-add-outline" variant="secondary"
    onPress={() => router.push({ pathname: '/invite-player', params: { playerId } })} /> : null;
}

function ConnectionActions({ profile, busy, onAction }: {
  profile: PlayerProfile; busy: boolean; onAction: (action: PlayerAction) => void;
}) {
  const relationship = profile.relationship;
  if (!relationship) return <Button label="Connect" disabled={busy} onPress={() => onAction({ type: 'request', playerId: profile.id })} />;
  if (relationship.status === 'outgoing') return <Button label="Cancel request" variant="secondary" disabled={busy}
    onPress={() => onAction({ type: 'cancel', requestId: relationship.requestId })} />;
  if (relationship.status === 'connected') return <Cluster justify="center"><Badge label="Connected" tone="success" icon="checkmark" /></Cluster>;
  return (
    <Stack gap={12}>
      <Button label="Accept request" disabled={busy} onPress={() => onAction({ type: 'respond', requestId: relationship.requestId, accept: true })} />
      <Button label="Decline request" variant="secondary" disabled={busy} onPress={() => onAction({ type: 'respond', requestId: relationship.requestId, accept: false })} />
    </Stack>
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
    <>
    <Section title="Playing profile" footer={memberSince ? `Member since ${memberSince}` : undefined}>
      {values.length ? (
        <List>
          {values.map(([label, value]) => <ListItem key={label} title={label ?? ''} value={value ?? undefined} />)}
        </List>
      ) : <List><ListItem title="No playing preferences yet" /></List>}
    </Section>
      {details.availability.length ? (
        <Section title="General availability">
          <Cluster>
            {details.availability.map((slot) => <Badge key={slot} label={slot} />)}
          </Cluster>
        </Section>
      ) : null}
    </>
  );
}

function ProfileCompletion({ details, id }: { details: NonNullable<PlayerProfile['details']>; id: string }) {
  const { store } = useApp();
  const router = useRouter();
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
    <Notice title="Help other players get to know you" action={
      <Cluster gap={24}>
        <TextButton label="Edit profile" link onPress={() => router.push('/profile/edit')} />
        <TextButton label="Dismiss" tone="secondary" accessibilityLabel="Dismiss suggestion" onPress={() => {
          setVisible(false);
          void AsyncStorage.setItem(key, 'dismissed').catch(() => undefined);
        }} />
      </Cluster>
    }>{`${suggestions.map((item, index) => (index ? item[0].toLowerCase() + item.slice(1) : item)).join(', ')}.`}</Notice>
  );
}
