/**
 * Optional features. Their screens, code, and saved data stay in place while hidden.
 * Set EXPO_PUBLIC_SHOW_EXTRAS=0 in .env.local and restart to hide all of them,
 * or change a single line below to `false`.
 */
const showExtras = process.env.EXPO_PUBLIC_SHOW_EXTRAS !== '0';

export const features = {
  /** Usernames, the Players tab, connections, player profiles, photos, and direct invitations. */
  social: showExtras,
  /** The multi-field venue picker and maps. When off, venues use one text field and a directions link. */
  venuePicker: showExtras,
};
