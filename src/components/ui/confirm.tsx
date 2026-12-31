import { useState } from 'react';
import { ActionSheetIOS, Alert, Modal, Pressable, StyleSheet, View } from 'react-native';
import { radius, space } from '../../theme';
import { themedStyles } from '../../use-theme';
import { curve, web, ios } from './base';
import { Button, TextButton } from './buttons';
import { Stack } from './layout';
import { ListItem } from './list';
import { Text } from './text';

type Confirmation = { title: string; prompt: string; confirmLabel: string; cancelLabel: string; onConfirm: () => void; destructive?: boolean };

/** Asks with the system action sheet on iOS and a system alert on Android. */
export function confirmNatively({ title, prompt, confirmLabel, cancelLabel, onConfirm, destructive = true }: Confirmation) {
  const split = prompt.indexOf('? ');
  const heading = split > 0 ? prompt.slice(0, split + 1) : prompt.endsWith('?') ? prompt : title;
  const message = split > 0 ? prompt.slice(split + 2) : prompt.endsWith('?') ? undefined : prompt;
  if (ios) {
    ActionSheetIOS.showActionSheetWithOptions({
      title: heading, message, options: [confirmLabel, cancelLabel], cancelButtonIndex: 1,
      destructiveButtonIndex: destructive ? 0 : undefined,
    }, (index) => { if (index === 0) onConfirm(); });
    return;
  }
  Alert.alert(heading, message, [
    { text: cancelLabel, style: 'cancel' },
    { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
  ], { cancelable: true });
}

/** Offers up to three choices in the system action sheet on iOS and a system alert on Android. */
export function chooseNatively({ title, message, options }: { title: string; message?: string; options: { label: string; onPress: () => void }[] }) {
  if (ios) {
    ActionSheetIOS.showActionSheetWithOptions({
      title, message, options: [...options.map(({ label }) => label), 'Cancel'], cancelButtonIndex: options.length,
    }, (index) => options[index]?.onPress());
    return;
  }
  Alert.alert(title, message, options.map(({ label, onPress }) => ({ text: label, onPress })), { cancelable: true });
}

export function Confirm({ label, prompt, confirmLabel, cancelLabel, onConfirm, subtle, row, destructive = true }: {
  label: string;
  prompt: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  subtle?: boolean;
  /** Render as a row inside a List. */
  row?: boolean;
  destructive?: boolean;
}) {
  const [asked, setAsked] = useState(false);
  const styles = useStyles();
  const ask = () => {
    if (web) setAsked(true);
    else confirmNatively({ title: label, prompt, confirmLabel, cancelLabel, onConfirm, destructive });
  };
  const close = () => setAsked(false);
  return (
    <>
      {row ? <ListItem title={label} tone={destructive ? 'danger' : 'action'} onPress={ask} /> : subtle
        ? <TextButton label={label} tone={destructive ? 'danger' : 'tint'} onPress={ask} />
        : <Button label={label} variant={destructive ? 'danger' : 'secondary'} onPress={ask} />}
      {asked ? (
        <Modal transparent animationType="fade" onRequestClose={close} visible>
          <View style={styles.scrim}>
            <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} tabIndex={-1} />
            <View style={styles.dialog} role="alertdialog" aria-label={label} aria-modal>
              <Text variant="headline" align="center">{prompt}</Text>
              <Stack gap={8}>
                <Button label={confirmLabel} variant={destructive ? 'destructive' : 'primary'} onPress={() => { close(); onConfirm(); }} />
                <Button label={cancelLabel} variant="secondary" onPress={close} />
              </Stack>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const useStyles = themedStyles((colors) => ({
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space[24], backgroundColor: colors.scrim },
  dialog: { ...curve, width: '100%', maxWidth: 340, gap: space[20], padding: space[24], borderRadius: radius.large, backgroundColor: colors.surface, boxShadow: colors.shadowOverlay },
}));
