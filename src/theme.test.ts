import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';
import { avatarColor, avatarColors, layoutFor, motion, onAvatar, palettes, size, space, tonesFor, type, webStyles } from './theme';

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const root = join(__dirname, '..');

function uiFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? uiFiles(path) : /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const files = [...uiFiles(join(root, 'app')), ...uiFiles(join(root, 'src', 'components'))]
  .map((path) => ({ name: relative(root, path).replace(/\\/g, '/'), source: readFileSync(path, 'utf8') }));

function offenders(pattern: RegExp, skip: string[] = []) {
  return files.filter(({ name }) => !skip.some((allowed) => name.startsWith(allowed)))
    .flatMap(({ name, source }) => (source.match(pattern) ?? []).map((match) => `${name}: ${match}`));
}

describe.each(['light', 'dark'] as const)('%s palette', (scheme) => {
  const colors = palettes[scheme];
  const tones = tonesFor(colors);
  const surfaces = [colors.canvas, colors.surface, colors.fill, colors.surfacePressed];

  it('keeps text at 4.5:1 or better', () => {
    const pairs: [string, string][] = [
      ...surfaces.flatMap((surface): [string, string][] => [[colors.text, surface], [colors.textSecondary, surface], [colors.tint, surface]]),
      [colors.text, colors.fillPressed], [colors.text, colors.fillOnCanvas], [colors.textSecondary, colors.fillOnCanvas], [colors.text, colors.raised],
      [colors.textPlaceholder, colors.surface],
      [colors.tint, colors.tintSoft],
      [colors.onTint, colors.tintFill], [colors.onTint, colors.tintPressed],
      [colors.onCourt, colors.court], [colors.onCourt, colors.courtKitchen],
      [colors.onBadge, colors.badge],
      ...Object.values(tones).flatMap(({ ink, soft }): [string, string][] => [[ink, soft], [ink, colors.surface], [ink, colors.canvas], [colors.onStatus, ink]]),
    ];
    expect(pairs.filter(([ink, surface]) => contrast(ink, surface) < 4.5)).toEqual([]);
  });

  it('keeps control boundaries and focus at 3:1 or better', () => {
    const pairs: [string, string][] = [
      [colors.border, colors.surface], [colors.border, colors.canvas],
      [colors.focus, colors.canvas], [colors.focus, colors.surface], [colors.focus, colors.fill],
    ];
    expect(pairs.filter(([ink, surface]) => contrast(ink, surface) < 3)).toEqual([]);
  });
});

describe('design tokens', () => {
  it('gives each person one readable avatar color', () => {
    expect(avatarColors.filter((color) => contrast(onAvatar, color) < 4.5)).toEqual([]);
    expect(avatarColor('Maya')).toBe(avatarColor(' maya '));
  });

  it('keeps interface motion brief', () => {
    expect(Math.max(motion.press, motion.state, motion.enter, motion.exit)).toBeLessThanOrEqual(300);
  });

  it('uses one spacing scale, readable type, and large targets', () => {
    expect(Object.values(space)).toEqual([0, 2, 4, 8, 12, 16, 20, 24, 32, 48]);
    expect(Math.min(...Object.values(type).map((style) => style.fontSize))).toBeGreaterThanOrEqual(11);
    expect(size.touch).toBeGreaterThanOrEqual(44);
    expect(webStyles).not.toContain('${');
  });

  it('adapts layout to width and text size', () => {
    expect(layoutFor(390)).toEqual({ sizeClass: 'compact', margin: 16, gutter: 12, stacked: false });
    expect(layoutFor(700)).toMatchObject({ sizeClass: 'medium', margin: 24 });
    expect(layoutFor(1200)).toMatchObject({ sizeClass: 'expanded', margin: 24 });
    expect(layoutFor(390, 2).stacked).toBe(true);
  });
});

describe('screens and components', () => {
  it('take colors from the theme', () => {
    expect(offenders(/['"`]#[0-9a-fA-F]{3,8}['"`]|rgba?\(/g)).toEqual([]);
  });

  it('take spacing, shape, and type from the theme', () => {
    expect(offenders(/\b(padding|margin|gap|rowGap|columnGap|borderRadius|border\w*Radius|fontSize|lineHeight|letterSpacing|opacity)\w*:\s*-?[1-9][\d.]*|\bopacity:\s*0?\.\d|fontWeight:\s*['"]|textTransform:/g)).toEqual([]);
  });

  it('build controls from the shared components', () => {
    expect(offenders(/<(Pressable|TextInput|TouchableOpacity|ActivityIndicator|Switch|ScrollView)\b|@expo\/vector-icons/g, ['src/components/ui/', 'src/components/motion.tsx'])).toEqual([]);
  });

  it('keep scrollbars visible and text untruncated', () => {
    expect(offenders(/shows(Vertical|Horizontal)ScrollIndicator|numberOfLines/g)).toEqual([]);
  });
});
