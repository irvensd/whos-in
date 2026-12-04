export const maxAvatarSize = 512 * 1024;
export const maxAvatarDimension = 512;

export function inspectAvatarJpeg(bytes: Uint8Array): number {
  if (bytes.length < 12 || bytes.length > maxAvatarSize || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error('Choose a valid JPEG photo under 512 KB.');
  }
  const frames = [0xc0, 0xc1, 0xc2];
  for (let at = 2; at + 4 < bytes.length;) {
    if (bytes[at++] !== 0xff) break;
    while (bytes[at] === 0xff) at++;
    const marker = bytes[at++];
    if (marker === 0xda || marker === 0xd9) break;
    const length = (bytes[at] << 8) | bytes[at + 1];
    if (length < 2 || at + length > bytes.length) break;
    if (frames.includes(marker) && length >= 8) {
      const height = (bytes[at + 3] << 8) | bytes[at + 4];
      const width = (bytes[at + 5] << 8) | bytes[at + 6];
      if (width > 0 && width === height && width <= maxAvatarDimension) return width;
      break;
    }
    at += length;
  }
  throw new Error('Choose a square JPEG photo up to 512 × 512.');
}
