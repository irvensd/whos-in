import { Hint, Page, Section, Text } from '../src/components/ui';
import { privacySections, privacyUpdated } from '../src/privacy';

export default function PrivacyScreen() {
  return (
    <Page>
      <Hint>{privacyUpdated}</Hint>
      {privacySections.map((section) => (
        <Section key={section.heading} title={section.heading}>
          {section.paragraphs.map((paragraph) => (
            <Text key={paragraph} variant="callout" selectable>{paragraph}</Text>
          ))}
        </Section>
      ))}
    </Page>
  );
}
