import { Ionicons } from '@expo/vector-icons';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PlayerAvatar, ProfileLoadNotice, ProfileScroll, usePlayerProfile } from '../../src/components/PlayerProfileScreen';
import { UsernameSettings } from '../../src/components/UsernameSetup';
import { Button, Card, Confirm, Field, Flash, Hint, Row, SectionLabel, textStyles } from '../../src/components/ui';
import { colors } from '../../src/theme';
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

  async function saveProfile() {
    Keyboard.dismiss();
    await run('profile', async () => {
      if (profile.owner?.revision === undefined) throw new Error('Reload your profile and try again.');
      if (rating.trim() && !/^\d+(?:[.,]\d{1,3})?$/.test(rating.trim())) throw new Error('Use a number with up to three decimal places for DUPR.');
      const edit = validatePlayerProfile({ ...draft, duprRating: rating.trim() ? Number(rating.trim().replace(',', '.')) : null });
      const saved = await store.savePlayerProfile(edit, profile.owner.revision);
      setProfile(saved);
      const returnMessage = preview ? 'Playing profile saved. Save your photo separately when ready.' : 'Profile saved.';
      if (preview) setNotice(returnMessage);
      else {
        setFlash(returnMessage, { nextScreen: true });
        router.dismissTo('/profile');
      }
    });
  }

  const visibility = draft.visibility === 'connections' ? 'Connections only' : 'Signed-in players';
  const locality = [draft.city, draft.region, draft.countryCode].filter(Boolean).join(', ');
  const playing = [draft.skillLevel, draft.playingStyle, draft.preferredFormat].filter(Boolean).join(' · ');
  const availability = draft.availability.length ? `${draft.availability.length} selected` : undefined;

  return (
    <ProfileScroll footer={
      <>
        {notice ? <View role="status" accessibilityLiveRegion="polite"><Flash text={notice} /></View> : null}
        {conflict ? <Button label="Reload profile" variant="secondary" onPress={reload} /> : null}
        <Button label={work === 'profile' ? 'Saving profile…' : 'Save profile'} disabled={busy} onPress={saveProfile} />
      </>
    }>
      {store.supportsProfilePhotos ? (
        <Card>
          <View style={styles.photoRow}>
            <PlayerAvatar profile={profile} preview={preview} size={54} />
            <View style={styles.photoActions}>
              <Button label="Choose photo" variant="secondary" style={styles.photoButton} disabled={busy} onPress={() => pick(false)} />
              {Platform.OS !== 'web' ? (
                <Button label="Take photo" variant="secondary" style={styles.photoButton} disabled={busy} onPress={() => pick(true)} />
              ) : null}
            </View>
          </View>
          {work === 'preparing' ? <Hint>Preparing photo…</Hint> : null}
          {preview ? (
            <Row>
              <Button label={work === 'photo' ? 'Saving photo…' : 'Save photo'} disabled={busy} onPress={() => savePhoto()} />
              <Button label="Cancel photo" variant="secondary" disabled={busy} onPress={() => setPreview(undefined)} />
            </Row>
          ) : profile.details?.avatarVersion && !busy ? (
            <Confirm subtle label="Remove photo" prompt="Remove the current profile photo?" confirmLabel="Remove photo" cancelLabel="Keep photo" onConfirm={() => savePhoto(true)} />
          ) : work === 'photo' ? <Hint>Removing photo…</Hint> : null}
        </Card>
      ) : null}
      <Card>
        <Field label="Display name" value={draft.name} onChangeText={(value) => field('name', value)} />
        <Field label="Biography" value={draft.bio} multiline onChangeText={(value) => field('bio', value)} />
        <Hint>{`${characterCount(draft.bio)}/160 characters`}</Hint>
      </Card>
      <View style={styles.sections}>
        <ProfileSection label="Location" summary={locality}>
          <Field label="City" value={draft.city} onChangeText={(value) => field('city', value)} />
          <Field label="State or region" value={draft.region} onChangeText={(value) => field('region', value)} />
          <Field label="Country code (optional)" value={draft.countryCode} placeholder="US" autoCapitalize="characters" onChangeText={(value) => field('countryCode', value)} />
          <Hint>Use a general locality. Leave out street addresses.</Hint>
        </ProfileSection>
        <ProfileSection label="Playing profile" summary={playing}>
          <Choice label="Skill level (self-assessed)" values={skillLevels} value={draft.skillLevel} onChange={(value) => field('skillLevel', value)} />
          <Field label="DUPR rating (self-reported)" value={rating} placeholder="2.000–8.000" keyboardType="decimal-pad" onChangeText={(value) => {
            setRating(value);
            if (!conflict) setNotice('');
          }} />
          <Choice label="Playing style" values={playingStyles} value={draft.playingStyle} onChange={(value) => field('playingStyle', value)} />
          <Choice label="Preferred format" values={formats} value={draft.preferredFormat} onChange={(value) => field('preferredFormat', value)} />
          <Choice label="Dominant hand" values={hands} value={draft.dominantHand} onChange={(value) => field('dominantHand', value)} />
        </ProfileSection>
        <ProfileSection label="General availability" summary={availability}>
          <Hint>Set your RSVP separately for each game.</Hint>
          {(['Weekday', 'Weekend'] as const).map((period) => (
            <View key={period} style={styles.availabilityGroup}>
              <SectionLabel>{period === 'Weekday' ? 'Weekdays' : 'Weekends'}</SectionLabel>
              <View style={styles.checklist}>
                {availabilityOptions.filter((option) => option.startsWith(period)).map((option) => {
                  const checked = draft.availability.includes(option);
                  return (
                    <Pressable key={option} accessibilityRole="checkbox" accessibilityLabel={option}
                      aria-checked={checked} style={styles.checkRow} onPress={() => {
                        field('availability', checked ? draft.availability.filter((slot) => slot !== option) : [...draft.availability, option]);
                      }}>
                      <Text style={styles.rowText}>{option.slice(period.length + 1)}</Text>
                      <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={22}
                        color={checked ? colors.in : colors.muted} accessible={false} />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </ProfileSection>
        <ProfileSection label="Profile visibility" summary={visibility} last>
          <Choice label="Who can see your playing profile?" values={['connections', 'players'] as const} value={draft.visibility}
            format={(value) => value === 'connections' ? 'Connections only' : 'Signed-in players'}
            onChange={(value) => { if (value) field('visibility', value); }} required />
          <Hint>Signed-in players can find your display name and username.</Hint>
        </ProfileSection>
      </View>
      <UsernameSettings />
    </ProfileScroll>
  );
}

function ProfileSection({ label, summary, children, last }: {
  label: string; summary?: string; children: ReactNode; last?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={!last && styles.sectionDivider}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} aria-expanded={open}
        onPress={() => {
          Keyboard.dismiss();
          setOpen((value) => !value);
        }}
        style={({ pressed }) => [styles.sectionToggle, pressed && styles.pressed]}>
        <View style={styles.sectionText}>
          <Text style={textStyles.strong}>{label}</Text>
          {summary && !open ? <Text numberOfLines={1} style={styles.summary}>{summary}</Text> : null}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={17} color={colors.muted} accessible={false} />
      </Pressable>
      {open ? <View style={styles.sectionBody}>{children}</View> : null}
    </View>
  );
}

function Choice<T extends string>({ label, values, value, onChange, format, required }: {
  label: string; values: readonly T[]; value: T | null; onChange: (value: T | null) => void;
  format?: (value: T) => string; required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const display = (option: T | null) => option === null ? 'Not specified' : format?.(option) ?? option;
  return (
    <>
      <View style={styles.selector}>
        <SectionLabel>{label}</SectionLabel>
        <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{ text: display(value) }}
          aria-expanded={open} style={styles.selectRow} onPress={() => {
            Keyboard.dismiss();
            setOpen(true);
          }}>
          <Text style={styles.rowText}>{display(value)}</Text>
          <Ionicons name="chevron-down" size={18} color={colors.muted} accessible={false} />
        </Pressable>
      </View>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet} accessibilityViewIsModal>
            <View style={styles.sheetHeader}>
              <Text accessibilityRole="header" style={styles.sheetTitle}>{label}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close choices" style={styles.close}
                onPress={() => setOpen(false)}>
                <Ionicons name="close" size={24} color={colors.ink} accessible={false} />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.optionList}>
              {(required ? values : [null, ...values]).map((option) => (
                <Pressable key={option ?? 'none'} accessibilityRole="radio" aria-checked={value === option} accessibilityState={{ checked: value === option }}
                  style={[styles.checkRow, value === option && styles.selectedRow]} onPress={() => {
                    onChange(option);
                    setOpen(false);
                  }}>
                  <Text style={styles.rowText}>{display(option)}</Text>
                  {value === option ? <Ionicons name="checkmark" size={22} color={colors.in} accessible={false} /> : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  photoActions: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  photoButton: { minWidth: 103, minHeight: 44, paddingHorizontal: 8 },
  sections: { backgroundColor: colors.card, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  sectionDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  sectionToggle: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingVertical: 10, paddingHorizontal: 14, gap: 10 },
  sectionText: { flex: 1 },
  sectionBody: { paddingHorizontal: 14, paddingBottom: 14, gap: 10 },
  summary: { color: colors.muted, fontSize: 13, marginTop: 2 },
  pressed: { opacity: 0.68 },
  selector: { gap: 8 },
  availabilityGroup: { gap: 8 },
  checklist: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, overflow: 'hidden' },
  selectRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52,
    paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.wash,
    borderWidth: 1, borderColor: colors.line, borderRadius: 12,
  },
  checkRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46,
    paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
  },
  rowText: { flex: 1, color: colors.ink, fontSize: 16, fontWeight: '500' },
  selectedRow: { backgroundColor: colors.inSoft },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.40)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  sheet: { width: '100%', maxWidth: 480, maxHeight: '78%', backgroundColor: colors.card, borderRadius: 20, padding: 14 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  sheetTitle: { flex: 1, color: colors.ink, fontSize: 18, fontWeight: '700' },
  close: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  optionList: { flexGrow: 0 },
});
