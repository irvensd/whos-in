/** Issues short-lived links to the photos one viewer may see. Free of runtime imports so tests can run it. */

export const maxPhotoBatch = 20;
export const linkSeconds = 60;
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const isPlayerId = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);

export type PhotoServices = {
  /** The confirmed account behind the request's token, or null. */
  verify(): Promise<string | null>;
  /** The stored path when `viewer` may see `target`'s photo. */
  authorize(viewer: string, target: string): Promise<string | null>;
  /** Signs every path in one request. */
  sign(paths: string[]): Promise<{ path: string | null; signedURL: string | null }[]>;
};

export function photoBatch(value: string): string[] | null {
  const ids = [...new Set(value.split(',').map((id) => id.toLowerCase()))];
  return ids.length <= maxPhotoBatch && ids.every(isPlayerId) ? ids : null;
}

/** Links by player id, leaving out photos the viewer can't see. Null when the token isn't valid. */
export async function photoLinks(targets: string[], services: PhotoServices): Promise<Record<string, string> | null> {
  const viewer = await services.verify();
  if (!viewer) return null;
  // Every access check runs at the same time, and all allowed photos are signed together.
  const found = (await Promise.all(targets.map(async (target) => [target, await services.authorize(viewer, target)] as const)))
    .filter((entry): entry is readonly [string, string] => Boolean(entry[1]));
  if (!found.length) return {};
  const signed = new Map((await services.sign(found.map(([, path]) => path))).map(({ path, signedURL }) => [path, signedURL]));
  const links: Record<string, string> = {};
  for (const [target, path] of found) {
    const link = signed.get(path);
    if (typeof link === 'string' && link.startsWith('/object/sign/')) links[target] = link;
  }
  return links;
}
