import { useApp } from '../context';
import { Flash } from './ui';

/** The app-wide status message for the current screen. */
export function AppFlash() {
  const { flash, flashTone } = useApp();
  return <Flash text={flash} tone={flashTone} />;
}
