import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform } from 'react-native';
import { PlayerAvatar, ProfileLoadNotice, usePlayerProfile } from '../../src/components/PlayerProfileScreen';
import { UsernameSettings } from '../../src/components/UsernameSetup';
import {
  Button, Card, Chip, Cluster, Confirm, Disclosure, Field, Form, FieldLabel, Flash, Hint, List, Page, RadioList, Row,
  Section, Stack,
} from '../../src/components/ui';
import { useApp } from '../../src/context';
import {
  availabilityOptions, characterCount, emptyPlayingDetails, formats, hands, playingStyles, skillLevels,
  validatePlayerProfile, type PlayerProfile, type PlayerProfileUpdate,
} from '../../src/player-profile';

const unspecified = '';

export default function EditPlayerProfile() {
  const { ready, state } = useApp();
  if (!ready) return <ProfileLoadNotice />;
  if (!state.profile) return <Redirect href="/sign-in" />;
  return <LoadEditor key={state.profile.id} />;
}

function LoadEditor() {
  const { state, retry } = usePlayerProfile(null);
  if (!state?.profile) return <ProfileLoadNotice error={state?.error} retry={retry} />;
  return <ProfileEditor initial={state.profile} reload={retry} />;
}

function ProfileEditor({ initial, reload }: { initial: PlayerProfile; reload: () => void }) {
  const router = useRouter();
  const { store, setFlash } = useApp();
  const [profile, setProfile] = useState(initial);
  const [draft, setDraft] = useState<PlayerProfileUpdate>(() => ({
    ...emptyPlayingDetails, ...initial.details, name: initial.name, visibility: initial.owner?.visibility ?? 'connections',
  }));
  const [rating, setRating] = useState(draft.duprRating?.toString() || '');
  const [preview, setPreview] = useState<string>();
  const [work, setWork] = useState<'preparing' | 'photo' | 'profile' | null>(null);
  const [notice, setNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState<'success' | 'danger'>('danger');
  const [conflict, setConflict] = useState(false);
  const [openSection, setOpenSection] = useState<string | null>(null);
  const running = useRef(false);
  const busy = work !== null;

  useEffect(() => {
    if (!preview) return;
    return () => {
      if (Platform.OS === 'web') {
        if (preview.startsWith('blob:')) URL.revokeObjectURL(preview);
      } else {
        try {
          const file = new File(preview);
          if (file.exists) file.delete();
        } catch {
          // The OS may have already cleared the temporary image.
        }
      }
    };
  }, [preview]);

  function field<K extends keyof PlayerProfileUpdate>(name: K, value: PlayerProfileUpdate[K]) {
    setDraft((previous) => ({ ...previous, [name]: value }));
    if (!conflict) setNotice('');
  }

  async function run(mode: NonNullable<typeof work>, task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setWork(mode);
    setNotice('');
    setConflict(false);
    try {
      await task();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Couldn’t save your changes.');
      setNoticeTone('danger');
      setConflict(error instanceof Error && 'status' in error && error.status === 409);
    } finally {
      running.current = false;
      setWork(null);
    }
  }

  async function pick(camera: boolean) {
    await run('preparing', async () => {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        throw new Error('Camera access is off. Allow it in Settings, or choose a photo from your library.');
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: Platform.OS !== 'web', aspect: [1, 1], exif: false };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset.width || !asset.height || asset.width * asset.height > 50_000_000 || (asset.fileSize ?? 0) > 30_000_000) {
        throw new Error('Choose a smaller photo.');
      }
      if (asset.mimeType && !/^image\/(?:jpeg|png|webp|heic|heif)$/i.test(asset.mimeType)) {
        throw new Error('Choose a JPEG, PNG, WebP, or supported HEIC photo.');
      }
      const size = Math.min(asset.width, asset.height);
      const context = ImageManipulator.manipulate(asset.uri);
      let image: Awaited<ReturnType<typeof context.renderAsync>> | undefined;
      try {
        image = await context.crop({
          originX: Math.floor((asset.width - size) / 2), originY: Math.floor((asset.height - size) / 2),
          width: size, height: size,
        }).resize({ width: Math.min(512, size), height: Math.min(512, size) }).renderAsync();
        const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
        setPreview(saved.uri);
      } catch {
        throw new Error('Couldn’t prepare that photo. Try another JPEG or PNG.');
      } finally {
        image?.release();
        context.release();
      }
    });
  }

  function savePhoto(remove = false) {
    const revision = profile.owner?.revision;
    if (revision === undefined || (!preview && !remove)) return;
    void run('photo', async () => {
      let bytes: ArrayBuffer | null = null;
      if (!remove && preview) {
        bytes = Platform.OS === 'web' ? await (await fetch(preview)).arrayBuffer() : await new File(preview).arrayBuffer();
      }
      const saved = await store.savePlayerAvatar(bytes, revision);
      // Keep the preview up until the saved photo is ready to replace it.
      await store.players.loadPhoto(saved.id, saved.details?.avatarVersion);
      setProfile(saved);
      setPreview(undefined);
      setNotice(remove ? 'Photo removed.' : 'Photo saved.');
      setNoticeTone('success');
    });
  }

  async function saveProfile() {
    Keyboard.dismiss();
    await run('profile', async () => {
      if (profile.owner?.revision === undefined) throw new Error('Reload your profile and try again.');
      if (rating.trim() && !/^\d+(?:[.,]\d{1,3})?$/.test(rating.trim())) throw new Error('Use a number with up to three decimal places for DUPR.');
      const edit = validatePlayerProfile({ ...draft, duprRating: rating.trim() ? Number(rating.trim().replace(',', '.')) : null });
      const saved = await store.savePlayerProfile(edit, profile.owner.revision);
      setProfile(saved);
      const returnMessage = preview ? 'Playing profile saved. Save your photo separately when ready.' : 'Profile saved.';
      if (preview) {
        setNotice(returnMessage);
        setNoticeTone('success');
      } else {
        setFlash(returnMessage, { nextScreen: true, tone: 'success' });
        router.dismissTo('/profile');
      }
    });
  }

  function toggle(section: string) {
    Keyboard.dismiss();
    setOpenSection((current) => current === section ? null : section);
  }

  const visibility = draft.visibility === 'connections' ? 'Connections only' : 'All signed-in players';
  const locality = [draft.city, draft.region, draft.countryCode].filter(Boolean).join(', ');
  const playing = [draft.skillLevel, draft.playingStyle, draft.preferredFormat].filter(Boolean).join(', ');
  const availability = draft.availability.length ? `${draft.availability.length} selected` : undefined;

  return (
    <Page header={notice ? <Flash text={notice} tone={noticeTone} /> : undefined}>
      {store.supportsProfilePhotos ? (
        <Section title="Photo">
          <Card>
          <Row align="center">
            <PlayerAvatar profile={profile} preview={preview} />
            <Stack gap={12}>
              <Button label="Choose photo" variant="secondary" disabled={busy} onPress={() => pick(false)} />
              {Platform.OS !== 'web' ? (
                <Button label="Take photo" variant="secondary" disabled={busy} onPress={() => pick(true)} />
              ) : null}
            </Stack>
          </Row>
          {work === 'preparing' ? <Hint>Preparing photo…</Hint> : null}
          {preview ? (
            <Stack gap={12}>
              <Button label={work === 'photo' ? 'Saving…' : 'Save photo'} variant="secondary" disabled={busy} onPress={() => savePhoto()} />
              <Button label="Cancel photo" variant="plain" disabled={busy} onPress={() => setPreview(undefined)} />
            </Stack>
          ) : profile.details?.avatarVersion && !busy ? (
            <Confirm subtle label="Remove photo" prompt="Remove the current profile photo?" confirmLabel="Remove" cancelLabel="Keep photo" onConfirm={() => savePhoto(true)} />
          ) : work === 'photo' ? <Hint>Removing photo…</Hint> : null}
          </Card>
        </Section>
      ) : null}
      <Form>
        <Field label="Name" value={draft.name} onChangeText={(value) => field('name', value)} autoCapitalize="words" autoComplete="name" />
        <Field label="Biography" value={draft.bio} multiline onChangeText={(value) => field('bio', value)}
          hint={`${characterCount(draft.bio)}/160 characters`} />
      </Form>
      <List>
        <Disclosure title="Location" subtitle={openSection === 'location' ? undefined : locality || undefined}
          open={openSection === 'location'} onToggle={() => toggle('location')}>
          <Stack gap={16}>
            <Form>
            <Field label="City" value={draft.city} onChangeText={(value) => field('city', value)} />
            <Field label="State or region" value={draft.region} onChangeText={(value) => field('region', value)} />
            <Field label="Country code" value={draft.countryCode} placeholder="US" autoCapitalize="characters" onChangeText={(value) => field('countryCode', value)} />
            </Form>
            <Hint>Use a general locality. Leave out street addresses.</Hint>
          </Stack>
        </Disclosure>
        <Disclosure title="Playing profile" subtitle={openSection === 'playing' ? undefined : playing || undefined}
          open={openSection === 'playing'} onToggle={() => toggle('playing')}>
          <Stack gap={16}>
            <RadioList label="Skill level (self-assessed)" options={[
              { value: unspecified, label: 'Not specified' },
              ...skillLevels.map((value) => ({ value, label: value })),
            ]} value={draft.skillLevel ?? unspecified} onChange={(value) => field('skillLevel', value === unspecified ? null : value as typeof skillLevels[number])} />
            <Field label="DUPR rating (self-reported)" value={rating} placeholder="2.000–8.000" keyboardType="decimal-pad" onChangeText={(value) => {
              setRating(value);
              if (!conflict) setNotice('');
            }} />
            <RadioList label="Playing style" options={[
              { value: unspecified, label: 'Not specified' },
              ...playingStyles.map((value) => ({ value, label: value })),
            ]} value={draft.playingStyle ?? unspecified} onChange={(value) => field('playingStyle', value === unspecified ? null : value as typeof playingStyles[number])} />
            <RadioList label="Preferred format" options={[
              { value: unspecified, label: 'Not specified' },
              ...formats.map((value) => ({ value, label: value })),
            ]} value={draft.preferredFormat ?? unspecified} onChange={(value) => field('preferredFormat', value === unspecified ? null : value as typeof formats[number])} />
            <RadioList label="Dominant hand" options={[
              { value: unspecified, label: 'Not specified' },
              ...hands.map((value) => ({ value, label: value })),
            ]} value={draft.dominantHand ?? unspecified} onChange={(value) => field('dominantHand', value === unspecified ? null : value as typeof hands[number])} />
          </Stack>
        </Disclosure>
        <Disclosure title="General availability" subtitle={openSection === 'availability' ? undefined : availability}
          open={openSection === 'availability'} onToggle={() => toggle('availability')}>
          <Stack gap={16}>
            <Hint>Set your RSVP separately for each game.</Hint>
            {(['Weekday', 'Weekend'] as const).map((period) => (
              <Stack key={period} gap={8}>
                <FieldLabel>{period === 'Weekday' ? 'Weekdays' : 'Weekends'}</FieldLabel>
                <Cluster>
                  {availabilityOptions.filter((option) => option.startsWith(period)).map((option) => {
                    const checked = draft.availability.includes(option);
                    return (
                      <Chip key={option} label={option.charAt(period.length + 1).toUpperCase() + option.slice(period.length + 2)} accessibilityLabel={option} on={checked} onPress={() => {
                        field('availability', checked ? draft.availability.filter((slot) => slot !== option) : [...draft.availability, option]);
                      }} />
                    );
                  })}
                </Cluster>
              </Stack>
            ))}
          </Stack>
        </Disclosure>
        <Disclosure title="Profile visibility" subtitle={openSection === 'visibility' ? undefined : visibility}
          open={openSection === 'visibility'} onToggle={() => toggle('visibility')}>
          <Stack gap={16}>
            <RadioList label="Who can see your playing profile" options={[
              { value: 'players', label: 'All signed-in players' },
              { value: 'connections', label: 'Connections only' },
            ]} value={draft.visibility} onChange={(value) => field('visibility', value)}
              />
            <Hint>Signed-in players can find your name and username.</Hint>
          </Stack>
        </Disclosure>
      </List>
      <Stack gap={12}>
        {conflict ? <Button label="Reload profile" variant="secondary" onPress={reload} /> : null}
        <Button label={work === 'profile' ? 'Saving…' : 'Save changes'} disabled={busy} onPress={saveProfile} />
      </Stack>
      <UsernameSettings />
    </Page>
  );
}
