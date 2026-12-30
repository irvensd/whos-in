import { Redirect, useLocalSearchParams } from 'expo-router';
import { PlayerProfileScreen, ProfileLoadNotice } from '../../src/components/PlayerProfileScreen';
import { SignInForm } from '../../src/components/SignInForm';
import { UsernameSetup } from '../../src/components/UsernameSetup';
import { Page } from '../../src/components/ui';
import { useApp } from '../../src/context';
import { playerProfileId } from '../../src/player-profile';

export default function OtherPlayerProfile() {
  const { ready, state } = useApp();
  const { playerId } = useLocalSearchParams();
  const id = playerProfileId(playerId);
  if (!id) return <ProfileLoadNotice error="This player profile link is invalid." />;
  if (!ready) return <ProfileLoadNotice />;
  if (!state.profile) {
    return (
      <Page width="narrow">
        <SignInForm title="Open player profile" description="Sign in to view this player." playerProfileTarget={id} />
      </Page>
    );
  }
  if (state.profile.id === id) return <Redirect href="/profile" />;
  if (!state.profile.username) return <UsernameSetup key={state.profile.id} />;
  return <PlayerProfileScreen key={`${state.profile.id}/${id}`} target={id} />;
}
