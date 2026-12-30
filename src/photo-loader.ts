import { Image, type ImageRef } from 'expo-image';
import type { PhotoLoader } from './player-cache';

/** Photos load at full size (512 pixels at most), so the copy saved on disk is found under the same key. */
export const photoLoader: PhotoLoader<ImageRef> = {
  saved: (key) => Image.readFromCacheAsync(key),
  load: (uri, cacheKey) => Image.loadAsync({ uri, cacheKey }),
  clear: () => {
    Image.clearMemoryCache().catch(() => undefined);
    Image.clearDiskCache().catch(() => undefined);
  },
};
