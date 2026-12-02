import { Pressable, Text, View } from 'react-native';
import { colors } from '../theme';
import { textStyles } from './ui';

export function CourtPayLinks({
  venmo,
  cashapp,
  onDark,
  onOpen,
}: {
  venmo: string;
  cashapp: string;
  onDark?: boolean;
  onOpen: (url: string) => void;
}) {
  if (!venmo && !cashapp) return null;
  const label = onDark ? { ...textStyles.strong, color: colors.lime } : textStyles.strong;
  const link = (url: string, name: string) => (
    <Pressable
      key={name}
      accessibilityRole="link"
      accessibilityLabel={name}
      hitSlop={8}
      onPress={() => onOpen(url)}
      style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
    >
      <Text style={label}>{name}</Text>
    </Pressable>
  );
  return (
    <View>
      {venmo ? link(venmo, 'Pay with Venmo') : null}
      {cashapp ? link(cashapp, 'Pay with Cash App') : null}
    </View>
  );
}
