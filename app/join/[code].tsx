import { Redirect, useLocalSearchParams } from 'expo-router';

export default function JoinCodeScreen() {
  const { code, sessionId } = useLocalSearchParams<{ code: string; sessionId?: string }>();
  return <Redirect href={{ pathname: '/invite', params: { code, ...(sessionId !== undefined && { sessionId }) } }} />;
}
