import { Stack } from 'expo-router';
import { UnavailableScreen } from '../src/components/GroupLoadNotice';

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Not found' }} />
      <UnavailableScreen icon="compass-outline" title="Page not found" message="This link may be old or mistyped." />
    </>
  );
}
