import { Link, Stack } from 'expo-router';
import { Text, View } from 'react-native';
import { colors } from '../src/theme';

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Not found' }} />
      <View style={{ flex: 1, backgroundColor: colors.canvas, padding: 24, justifyContent: 'center', gap: 12 }}>
        <Text style={{ fontSize: 32, fontWeight: '700', letterSpacing: -0.8, color: colors.ink }}>That screen is gone.</Text>
        <Link href="/" style={{ color: colors.grass, fontWeight: '700', fontSize: 16 }}>
          Back home
        </Link>
      </View>
    </>
  );
}
