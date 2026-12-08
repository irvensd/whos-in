import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context';
import { locationLimits, validateLocation, venueAddress, type VenueLocation } from '../locations';
import { colors } from '../theme';
import { Button, Field, Hint, Row, SectionLabel, textStyles } from './ui';

export function useLocationSupport() {
  const { store } = useApp();
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let active = true;
    void store.locationsAvailable().then((result) => { if (active) setAvailable(result); }).catch(() => undefined);
    return () => { active = false; };
  }, [store]);
  return available;
}

export function LocationPicker({ label, value, recent = [], onChange, allowClear }: {
  label: string;
  value?: VenueLocation;
  recent?: VenueLocation[];
  onChange: (value: VenueLocation | null) => void;
  allowClear?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const address = venueAddress(value);
  return (
    <View style={styles.selection}>
      <SectionLabel>{label}</SectionLabel>
      {value ? (
        <>
          <Text style={textStyles.strong}>{value.name}</Text>
          <Hint>{address || 'No street address saved.'}</Hint>
        </>
      ) : null}
      <Row>
        <Button label={value ? 'Change location' : 'Select location'} variant="secondary" onPress={() => setOpen(true)} />
        {value && allowClear ? <Button label="Remove location" variant="ghost" onPress={() => onChange(null)} /> : null}
      </Row>
      {open ? (
        <LocationEditor initial={value} recent={recent} onClose={() => setOpen(false)} onConfirm={onChange} />
      ) : null}
    </View>
  );
}

function LocationEditor({ initial, recent, onClose, onConfirm }: {
  initial?: VenueLocation;
  recent: VenueLocation[];
  onClose: () => void;
  onConfirm: (value: VenueLocation) => void;
}) {
  const [draft, setDraft] = useState<VenueLocation>(() => initial ?? { name: '' });
  const [showRecent, setShowRecent] = useState(false);
  const [error, setError] = useState('');

  function close() {
    Keyboard.dismiss();
    onClose();
  }

  function confirm() {
    try {
      onConfirm(validateLocation(draft));
      close();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Check the venue.');
    }
  }

  function field(key: keyof VenueLocation, label: string) {
    return (
      <Field label={label} value={draft[key] ?? ''} maxLength={locationLimits[key]}
        autoCapitalize={key === 'countryCode' ? 'characters' : 'words'}
        onChangeText={(value) => {
          setDraft((current) => ({ ...current, [key]: value }));
          setError('');
        }} />
    );
  }

  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <SafeAreaProvider>
        <SafeAreaView style={styles.screen}>
          <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={styles.title}>{initial ? 'Change location' : 'Select location'}</Text>
              <Pressable accessibilityRole="button" onPress={close} style={styles.cancel}>
                <Text style={styles.actionLabel}>Cancel</Text>
              </Pressable>
            </View>
            <ScrollView style={styles.scroll} contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>
              {recent.length > 0 ? (
                <View style={styles.recent}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Recent locations" aria-expanded={showRecent}
                    onPress={() => {
                      Keyboard.dismiss();
                      setShowRecent((previous) => !previous);
                    }} style={styles.recentToggle}>
                    <Text style={textStyles.strong}>Recent locations</Text>
                    <Ionicons name={showRecent ? 'chevron-up' : 'chevron-down'} size={17} color={colors.muted} accessible={false} />
                  </Pressable>
                  {showRecent ? recent.map((item, index) => {
                    const address = venueAddress(item);
                    return (
                      <Pressable key={`${item.name}/${index}`} accessibilityRole="button"
                        accessibilityLabel={address ? `${item.name}, ${address}` : item.name}
                        onPress={() => {
                          setDraft(item);
                          setError('');
                          setShowRecent(false);
                        }}
                        style={({ pressed }) => [styles.recentItem, pressed && styles.pressed]}>
                        <Text style={textStyles.strong}>{item.name}</Text>
                        {address ? <Hint>{address}</Hint> : null}
                      </Pressable>
                    );
                  }) : null}
                </View>
              ) : null}
              <View style={styles.form}>
                {field('name', 'Venue name')}
                {field('streetAddress', 'Street address')}
                <View style={styles.fieldRow}>
                  <View style={styles.field}>{field('city', 'City')}</View>
                  <View style={styles.field}>{field('region', 'State or region')}</View>
                </View>
                <View style={styles.fieldRow}>
                  <View style={styles.field}>{field('postalCode', 'Postal code')}</View>
                  <View style={styles.field}>{field('countryCode', 'Country code')}</View>
                </View>
                <Hint>Add a city or postal code with the street address so players can get directions.</Hint>
              </View>
            </ScrollView>
            <View style={styles.footer}>
              {error ? <Text role="alert" style={styles.error}>{error}</Text> : null}
              <Button label="Confirm location" onPress={confirm} />
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  selection: { gap: 8 },
  screen: { flex: 1, backgroundColor: colors.canvas },
  header: {
    width: '100%', maxWidth: 560, alignSelf: 'center', flexDirection: 'row', alignItems: 'center',
    gap: 12, paddingHorizontal: 16, paddingVertical: 6,
  },
  title: { ...textStyles.cardTitle, flex: 1, fontSize: 20 },
  cancel: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  actionLabel: { ...textStyles.strong, color: colors.inInk, fontSize: 14 },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 16, paddingTop: 4, gap: 10 },
  form: { gap: 10, backgroundColor: colors.card, borderRadius: 18, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  fieldRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  field: { flexGrow: 1, flexBasis: 112 },
  recent: { backgroundColor: colors.card, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  recentToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 48, paddingHorizontal: 12 },
  recentItem: { padding: 12, minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  pressed: { opacity: 0.68 },
  footer: {
    width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12,
    gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line,
  },
  error: { color: colors.danger, fontSize: 14 },
});
