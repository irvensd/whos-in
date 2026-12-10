import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context';
import { directionsUrl, locationLimits, validateLocation, venueAddress, type VenueLocation } from '../locations';
import { searchVenues, venueProviderKey } from '../venue-provider';
import { VenueAttribution, VenueMap } from './VenueMap';
import { colors } from '../theme';
import { Button, Field, Hint, Row, SectionLabel, textStyles } from './ui';

export function useLocationSupport(extended = false) {
  const { store, state } = useApp();
  const accountId = state.profile?.id;
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!accountId) return;
    let active = true;
    void store.locationsAvailable(extended).then((result) => { if (active) setAvailable(result); }).catch(() => undefined);
    return () => { active = false; };
  }, [accountId, extended, store]);
  return available;
}

export function LocationPicker({ label, value, recent = [], onChange, allowClear, initiallyOpen }: {
  label: string;
  value?: VenueLocation;
  recent?: VenueLocation[];
  onChange: (value: VenueLocation | null) => void;
  allowClear?: boolean;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(Boolean(initiallyOpen));
  const address = venueAddress(value);
  return (
    <View style={styles.selection}>
      <SectionLabel>{label}</SectionLabel>
      {value ? (
        <>
          <Text style={textStyles.strong}>{value.name}</Text>
          <Hint>{address || 'Address needed for directions.'}</Hint>
        </>
      ) : null}
      <Row>
        <Button label={value ? (directionsUrl(value, 'google') ? 'Change location' : 'Add address') : 'Select location'} variant="secondary" onPress={() => setOpen(true)} />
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
  const extended = useLocationSupport(true);
  const canSearch = Boolean(venueProviderKey && extended);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<{ query: string; results: VenueLocation[]; failed?: boolean }>({ query: '', results: [] });
  const needle = query.trim();

  useEffect(() => {
    if (!canSearch || needle.length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void searchVenues(needle, controller.signal).then((results) => {
        if (!controller.signal.aborted) setSearch({ query: needle, results });
      }).catch(() => {
        if (!controller.signal.aborted) setSearch({ query: needle, results: [], failed: true });
      });
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [canSearch, needle]);

  function select(location: VenueLocation) {
    setDraft(location);
    setQuery('');
    setSearch({ query: '', results: [] });
    setError('');
    setShowRecent(false);
    Keyboard.dismiss();
  }

  function close() {
    Keyboard.dismiss();
    onClose();
  }

  function confirm() {
    try {
      const location = validateLocation(draft);
      if (location.streetAddress && !directionsUrl(location, 'google')) {
        throw new Error('Add a city or postal code so players can get directions.');
      }
      onConfirm(location);
      close();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Check the venue.');
    }
  }

  function field(key: keyof typeof locationLimits, label: string) {
    return (
      <Field label={label} value={draft[key] ?? ''} maxLength={locationLimits[key]}
        autoCapitalize={key === 'countryCode' ? 'characters' : 'words'}
        onChangeText={(value) => {
          setDraft((current) => {
            if (current[key] === value || key === 'name') return { ...current, [key]: value };
            const { latitude: _latitude, longitude: _longitude, provider: _provider, providerPlaceId: _providerPlaceId, formattedAddress: _formattedAddress, sourceAttribution: _sourceAttribution, ...manual } = current;
            return { ...manual, [key]: value };
          });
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
              {canSearch ? (
                <View style={styles.form}>
                  <Field label="Search venues or addresses" placeholder="Venue or street address"
                    value={query} maxLength={160} onChangeText={(value) => {
                      setQuery(value);
                      setSearch({ query: '', results: [] });
                    }} />
                  {needle.length >= 3 ? (
                    search.query !== needle ? <Hint>Searching…</Hint> : search.failed
                      ? <Hint>Search is unavailable. Enter the address below.</Hint> : search.results.length === 0
                        ? <Hint>No matching venues. Try adding the city or enter the address below.</Hint>
                        : search.results.map((item) => (
                          <Pressable key={item.providerPlaceId} accessibilityRole="button"
                            accessibilityLabel={`Select ${item.name}, ${venueAddress(item)}`}
                            onPress={() => select(item)} style={({ pressed }) => [styles.recentItem, pressed && styles.pressed]}>
                            <Text style={textStyles.strong}>{item.name}</Text>
                            <Hint>{venueAddress(item)}</Hint>
                            {item.sourceAttribution ? <Hint>{item.sourceAttribution}</Hint> : null}
                          </Pressable>
                        ))
                  ) : null}
                  <VenueAttribution />
                </View>
              ) : null}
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
                        onPress={() => select(item)}
                        style={({ pressed }) => [styles.recentItem, pressed && styles.pressed]}>
                        <Text style={textStyles.strong}>{item.name}</Text>
                        {address ? <Hint>{address}</Hint> : null}
                      </Pressable>
                    );
                  }) : null}
                </View>
              ) : null}
              <VenueMap location={draft} />
              <View style={styles.form}>
                {draft.formattedAddress ? <Hint>{draft.formattedAddress}</Hint> : null}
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
