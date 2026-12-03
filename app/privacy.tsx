import { Stack } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { Hint, Screen, Title, textStyles } from '../src/components/ui';
import { privacySections, privacyUpdated } from '../src/privacy';

export default function PrivacyScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Privacy' }} />
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, paddingBottom: 48, gap: 22 }}>
        <View>
          <Title>Privacy</Title>
          <Hint>{privacyUpdated}</Hint>
        </View>
        {privacySections.map((section) => (
          <View key={section.heading} style={{ gap: 8 }}>
            <Text style={textStyles.strong}>{section.heading}</Text>
            {section.paragraphs.map((paragraph) => (
              <Hint key={paragraph}>{paragraph}</Hint>
            ))}
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}
