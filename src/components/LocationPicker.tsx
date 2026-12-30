import { useEffect, useState } from 'react';
import { Keyboard, Modal } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApp } from '../context';
import { features } from '../features';
import { directionsUrl, locationLimits, validateLocation, venueAddress, type VenueLocation } from '../locations';
import { searchVenues, venueProviderKey } from '../venue-provider';
import { VenueAttribution, VenueMap } from './VenueMap';
import {
  Button, Cluster, Field, Flash, Form, Hint, List, ListItem, Page, SearchField, Section, SelectField, Stack, Text, TextButton, useInForm,
} from './ui';

export function useLocationSupport(extended = false) {
  const { store, state } = useApp();
  const accountId = state.profile?.id;
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!accountId || !features.venuePicker) return;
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
  const grouped = useInForm();
  const field = (
    <SelectField label={label} value={value?.name} placeholder={grouped ? 'Choose' : 'Choose a location'} icon="location-outline" onPress={() => setOpen(true)}
      hint={value ? address || 'Add an address so players can get directions.' : undefined} />
  );
  const editor = open ? (
    <LocationEditor initial={value} recent={recent} onClose={() => setOpen(false)} onConfirm={onChange}
      onRemove={value && allowClear && grouped ? () => { onChange(null); setOpen(false); } : undefined} />
  ) : null;
  if (grouped) return <>{field}{editor}</>;
  return (
    <Stack gap={4}>
      {field}
      {value && allowClear ? <TextButton label="Remove location" tone="danger" onPress={() => onChange(null)} /> : null}
      {editor}
    </Stack>
  );
}

function LocationEditor({ initial, recent, onClose, onConfirm, onRemove }: {
  onRemove?: () => void;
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
      <Field label={label} placeholder={key === 'name' ? 'Required' : 'Optional'} value={draft[key] ?? ''} maxLength={locationLimits[key]}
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
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaProvider>
        <Page
          width="narrow"
          safeTop
          header={(
            <Cluster justify="space-between" gap={12}>
              <Text variant="title3" heading={1}>{initial ? 'Change location' : 'Choose location'}</Text>
              <TextButton label="Cancel" onPress={close} />
            </Cluster>
          )}
          footer={(
            <>
              {error ? <Flash text={error} tone="danger" /> : null}
              <Button label="Confirm location" onPress={confirm} />
            </>
          )}
        >
          {canSearch ? (
            <>
              <Stack gap={16}>
                <SearchField
                    label="Search venues or addresses"
                    value={query}
                    maxLength={160}
                    onChangeText={(value) => {
                      setQuery(value);
                      setSearch({ query: '', results: [] });
                    }}
                  />
                {needle.length >= 3 ? (
                  search.query !== needle ? <Hint>Searching…</Hint> : search.failed
                    ? <Hint>Search is unavailable. Enter the address below.</Hint> : search.results.length === 0
                      ? <Hint>No matching venues. Try adding the city or enter the address below.</Hint>
                      : (
                        <List>
                          {search.results.map((item) => (
                            <ListItem
                              key={item.providerPlaceId}
                              title={item.name}
                              subtitle={venueAddress(item) || undefined}
                              meta={item.sourceAttribution}
                              chevron={false}
                              accessibilityLabel={`Select ${item.name}, ${venueAddress(item)}`}
                              onPress={() => select(item)}
                            />
                          ))}
                        </List>
                      )
                ) : null}
                <VenueAttribution />
              </Stack>
            </>
          ) : null}
          {recent.length > 0 ? (
            <List>
              <ListItem
                title="Recent locations"
                expanded={showRecent}
                accessibilityLabel="Recent locations"
                onPress={() => {
                  Keyboard.dismiss();
                  setShowRecent((previous) => !previous);
                }}
              />
              {showRecent ? recent.map((item, index) => {
                const address = venueAddress(item);
                return (
                  <ListItem
                    key={`${item.name}/${index}`}
                    title={item.name}
                    subtitle={address || undefined}
                    chevron={false}
                    accessibilityLabel={address ? `${item.name}, ${address}` : item.name}
                    onPress={() => select(item)}
                  />
                );
              }) : null}
            </List>
          ) : null}
          <VenueMap location={draft} />
          <Section footer="Add a city or postal code with the street address so players can get directions.">
            <Stack gap={12}>
              {draft.formattedAddress ? <Hint>{draft.formattedAddress}</Hint> : null}
              <Form>
                {field('name', 'Venue name')}
                {field('streetAddress', 'Street address')}
                {field('city', 'City')}
                {field('region', 'State or region')}
                {field('postalCode', 'Postal code')}
                {field('countryCode', 'Country code')}
              </Form>
            </Stack>
          </Section>
          {onRemove ? <List><ListItem tone="danger" title="Remove location" onPress={onRemove} /></List> : null}
        </Page>
      </SafeAreaProvider>
    </Modal>
  );
}
