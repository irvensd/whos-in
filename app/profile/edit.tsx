import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { PlayerAvatar, ProfileLoadNotice, ProfileScroll, usePlayerProfile } from '../../src/components/PlayerProfileScreen';
import { UsernameSettings } from '../../src/components/UsernameSetup';
import { Button, Card, Chip, Confirm, Field, Flash, Hint, Row, SectionLabel } from '../../src/components/ui';
import { useApp } from '../../src/context';
import {
  availabilityOptions, characterCount, emptyPlayingDetails, formats, hands, playingStyles, skillLevels,
  validatePlayerProfile, type PlayerProfile, type PlayerProfileUpdate,
} from '../../src/player-profile';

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
  const [conflict, setConflict] = useState(false);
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
      setNotice(error instanceof Error ? error.message : 'Could not save your changes.');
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
        throw new Error('Could not prepare that photo. Try another JPEG or PNG.');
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
      setProfile(await store.savePlayerAvatar(bytes, revision));
      setPreview(undefined);
      setNotice(remove ? 'Photo removed.' : 'Photo saved.');
    });
  }

  return (
    <ProfileScroll>
      {store.supportsProfilePhotos ? (
        <Card>
          <PlayerAvatar profile={profile} preview={preview} />
          <Row>
            <Button label="Choose photo" variant="secondary" disabled={busy} onPress={() => pick(false)} />
            {Platform.OS !== 'web' ? <Button label="Take photo" variant="secondary" disabled={busy} onPress={() => pick(true)} /> : null}
          </Row>
          {work === 'preparing' ? <Hint>Preparing photo…</Hint> : null}
          {preview ? (
            <Row>
              <Button label={work === 'photo' ? 'Saving photo…' : 'Save photo'} disabled={busy} onPress={() => savePhoto()} />
              <Button label="Cancel photo" variant="secondary" disabled={busy} onPress={() => setPreview(undefined)} />
            </Row>
          ) : profile.details?.avatarVersion && !busy ? (
            <Confirm label="Remove photo" prompt="Remove the current profile photo?" confirmLabel="Remove photo" cancelLabel="Keep photo" onConfirm={() => savePhoto(true)} />
          ) : work === 'photo' ? <Hint>Removing photo…</Hint> : null}
        </Card>
      ) : null}
      <Card>
        <Field label="Display name" value={draft.name} onChangeText={(value) => field('name', value)} />
        <Field label="Biography" value={draft.bio} multiline onChangeText={(value) => field('bio', value)} />
        <Hint>{`${characterCount(draft.bio)}/160 characters`}</Hint>
        <Field label="City" value={draft.city} onChangeText={(value) => field('city', value)} />
        <Field label="State or region" value={draft.region} onChangeText={(value) => field('region', value)} />
        <Field label="Country code (optional)" value={draft.countryCode} placeholder="US" autoCapitalize="characters" onChangeText={(value) => field('countryCode', value)} />
        <Hint>Use a general locality. Leave out street addresses.</Hint>
      </Card>
      <Card>
        <Choice label="Skill level (self-assessed)" values={skillLevels} value={draft.skillLevel} onChange={(value) => field('skillLevel', value)} />
        <Field label="DUPR rating (self-reported)" value={rating} placeholder="2.000–8.000" keyboardType="decimal-pad" onChangeText={setRating} />
        <Choice label="Playing style" values={playingStyles} value={draft.playingStyle} onChange={(value) => field('playingStyle', value)} />
        <Choice label="Preferred format" values={formats} value={draft.preferredFormat} onChange={(value) => field('preferredFormat', value)} />
        <Choice label="Dominant hand" values={hands} value={draft.dominantHand} onChange={(value) => field('dominantHand', value)} />
      </Card>
      <Card>
        <SectionLabel>General availability</SectionLabel>
        <Hint>These are preferences. Set your RSVP separately for each game.</Hint>
        <View style={styles.choices}>
          {availabilityOptions.map((option) => (
            <Chip tone="in" key={option} label={option} on={draft.availability.includes(option)} onPress={() => {
              field('availability', draft.availability.includes(option) ? draft.availability.filter((slot) => slot !== option) : [...draft.availability, option]);
            }} />
          ))}
        </View>
      </Card>
      <Card>
        <SectionLabel>Who can see your playing profile?</SectionLabel>
        <View style={styles.choices}>
          <Chip tone="in" label="Connections only" on={draft.visibility === 'connections'} onPress={() => field('visibility', 'connections')} />
          <Chip tone="in" label="Signed-in players" on={draft.visibility === 'players'} onPress={() => field('visibility', 'players')} />
        </View>
        <Hint>Signed-in players can find your display name and username.</Hint>
      </Card>
      <Flash text={notice} />
      {conflict ? (
        <Button label="Reload profile" variant="secondary" onPress={reload} />
      ) : null}
      <Button label={work === 'profile' ? 'Saving profile…' : 'Save profile'} disabled={busy} onPress={() => run('profile', async () => {
        if (profile.owner?.revision === undefined) throw new Error('Reload your profile and try again.');
        if (rating.trim() && !/^\d+(?:[.,]\d{1,3})?$/.test(rating.trim())) throw new Error('Use a number with up to three decimal places for DUPR.');
        const edit = validatePlayerProfile({ ...draft, duprRating: rating.trim() ? Number(rating.trim().replace(',', '.')) : null });
        const saved = await store.savePlayerProfile(edit, profile.owner.revision);
        setProfile(saved);
        const returnMessage = preview ? 'Playing profile saved. Save your photo separately when ready.' : 'Profile saved.';
        if (preview) setNotice(returnMessage);
        else {
          setFlash(returnMessage, { nextScreen: true });
          router.replace('/profile');
        }
      })} />
      <UsernameSettings />
    </ProfileScroll>
  );
}

function Choice<T extends string>({ label, values, value, onChange }: {
  label: string; values: readonly T[]; value: T | null; onChange: (value: T | null) => void;
}) {
  return (
    <>
      <SectionLabel>{label}</SectionLabel>
      <View style={styles.choices}>
        <Chip tone="in" label="Not specified" on={value === null} onPress={() => onChange(null)} />
        {values.map((option) => <Chip tone="in" key={option} label={option} on={value === option} onPress={() => onChange(option)} />)}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
