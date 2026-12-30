import { StyleSheet, useColorScheme } from 'react-native';
import { palettes, tonesFor, type Colors, type Scheme, type Tone } from './theme';

export type Theme = { scheme: Scheme; colors: Colors; tones: Record<Tone, { ink: string; soft: string }> };

const themes: Record<Scheme, Theme> = {
  light: { scheme: 'light', colors: palettes.light, tones: tonesFor(palettes.light) },
  dark: { scheme: 'dark', colors: palettes.dark, tones: tonesFor(palettes.dark) },
};

/** Follows the system appearance. */
export function useTheme(): Theme {
  return themes[useColorScheme() === 'dark' ? 'dark' : 'light'];
}

/** Builds a stylesheet once per appearance and returns a hook that picks the current one. */
export function themedStyles<T extends Parameters<typeof StyleSheet.create>[0]>(build: (colors: Colors, theme: Theme) => T) {
  const sheets = {
    light: StyleSheet.create(build(themes.light.colors, themes.light)),
    dark: StyleSheet.create(build(themes.dark.colors, themes.dark)),
  };
  return function useStyles(): Readonly<T> {
    return sheets[useTheme().scheme];
  };
}
