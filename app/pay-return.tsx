import * as WebBrowser from 'expo-web-browser';
import { MessageScreen } from '../src/components/ui';

WebBrowser.maybeCompleteAuthSession();

export default function PayReturnScreen() {
  return <MessageScreen safeTop icon="card-outline" title="Return to Who’s In" message="You can close this page and go back to the app." />;
}
