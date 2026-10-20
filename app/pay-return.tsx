import * as WebBrowser from 'expo-web-browser';
import { Lede, Screen, Title } from '../src/components/ui';

WebBrowser.maybeCompleteAuthSession();

export default function PayReturnScreen() {
  return (
    <Screen>
      <Title>Card</Title>
      <Lede>You can close this and go back to Who's In.</Lede>
    </Screen>
  );
}
