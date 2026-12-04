import { Redirect } from 'expo-router';
import { PlayerProfileScreen, ProfileLoadNotice } from '../../src/components/PlayerProfileScreen';
import { useApp } from '../../src/context';

export default function MyProfile() {
  const { ready, state } = useApp();
  if (!ready) return <ProfileLoadNotice />;
  if (!state.profile) return <Redirect href="/sign-in" />;
  return <PlayerProfileScreen key={state.profile.id} target={null} />;
}
