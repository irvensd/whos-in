import { ReturnHome } from '../../src/components/ReturnHome';
import { PlayerProfileScreen, ProfileLoadNotice } from '../../src/components/PlayerProfileScreen';
import { useApp } from '../../src/context';

export default function MyProfile() {
  const { ready, state } = useApp();
  if (!ready) return <ProfileLoadNotice />;
  if (!state.profile) return <ReturnHome />;
  return <PlayerProfileScreen key={state.profile.id} target={null} />;
}
