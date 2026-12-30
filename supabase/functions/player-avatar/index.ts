import jpeg from 'npm:jpeg-js@0.4.4';
import { inspectAvatarJpeg, maxAvatarSize } from './jpeg.ts';
import { isPlayerId, linkSeconds, photoBatch, photoLinks } from './links.ts';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};

const bucket = 'player-avatars';
const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, x-profile-revision',
  'cache-control': 'no-store',
};

class RequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function readPhoto(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError('Choose a photo to upload.', 400);
  const data = new Uint8Array(maxAvatarSize);
  let bytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (bytes + chunk.value.length > data.length) {
        await reader.cancel();
        throw new RequestError('Photo must be under 512 KB.', 413);
      }
      data.set(chunk.value, bytes);
      bytes += chunk.value.length;
    }
  } finally {
    reader.releaseLock();
  }
  try {
    const input = data.subarray(0, bytes);
    const size = inspectAvatarJpeg(input);
    const decoded = jpeg.decode(input, { useTArray: true, maxResolutionInMP: 1, maxMemoryUsageInMB: 24, tolerantDecoding: false });
    if (decoded.width !== size || decoded.height !== size) throw new Error('Invalid picture size.');
    // The encoder starts with decoded pixels, so the original EXIF and ancillary data are discarded.
    const clean = new Uint8Array(jpeg.encode(decoded, 85).data);
    inspectAvatarJpeg(clean);
    return clean;
  } catch {
    throw new RequestError('Choose a valid square JPEG photo up to 512 × 512 and under 512 KB.', 400);
  }
}

function json(body: object, status = 200) {
  return Response.json(body, { status, headers });
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  const base = Deno.env.get('SUPABASE_URL');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  if (!base || !service || !anon) return json({ error: 'Photo service unavailable.' }, 503);

  const authorization = request.headers.get('authorization');
  const privileged = { apikey: service, authorization: `Bearer ${service}` };
  async function rpc<T>(name: string, args: object = {}): Promise<T> {
    const result = await fetch(`${base}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { ...privileged, 'content-type': 'application/json' }, body: JSON.stringify(args),
    });
    if (!result.ok) {
      const error = await result.json().catch(() => ({}));
      if (error.code === '40001') throw new RequestError('Your profile changed. Reload it and try again.', 409);
      throw new RequestError('Photo service unavailable.', 502);
    }
    return result.status === 204 ? undefined as T : result.json() as Promise<T>;
  }
  async function cleanup() {
    const paths = await rpc<string[]>('due_player_avatars');
    if (!paths.length) return;
    const deleted = await fetch(`${base}/storage/v1/object/${bucket}`, {
      method: 'DELETE', headers: { ...privileged, 'content-type': 'application/json' },
      body: JSON.stringify({ prefixes: paths }),
    });
    if (!deleted.ok) throw new RequestError('Photo cleanup could not complete.', 502);
    await rpc('ack_player_avatar_cleanup', { deleted_paths: paths });
  }
  const query = new URL(request.url).searchParams;
  try {
    if (query.get('sweep') === '1') {
      const cleanupToken = Deno.env.get('AVATAR_CLEANUP_TOKEN');
      const scheduler = cleanupToken !== undefined && cleanupToken.length >= 32
        && authorization === `Bearer ${cleanupToken}`;
      if (request.method !== 'POST' || (!scheduler && authorization !== `Bearer ${service}`)) {
        throw new RequestError('Sign in to continue.', 401);
      }
      await cleanup();
      return json({ ok: true });
    }
    if (!authorization) throw new RequestError('Sign in to continue.', 401);
    const verify = async (): Promise<string | null> => {
      const auth = await fetch(`${base}/auth/v1/user`, { headers: { apikey: anon, authorization } });
      const user = auth.ok ? await auth.json() : null;
      return user?.id && user.email_confirmed_at ? user.id : null;
    };

    if (request.method === 'GET') {
      const batch = query.get('targets');
      const target = query.get('target');
      const targets = batch !== null ? photoBatch(batch) : isPlayerId(target) ? [target] : null;
      if (!targets) {
        if (!await verify()) throw new RequestError('Sign in to continue.', 401);
        throw new RequestError('Photo unavailable.', batch !== null ? 400 : 404);
      }
      const links = await photoLinks(targets, {
        verify,
        authorize: (viewer, id) => rpc<string | null>('authorized_player_avatar', { viewer_id: viewer, target_id: id }),
        sign: async (paths) => {
          const signed = await fetch(`${base}/storage/v1/object/sign/${bucket}`, {
            method: 'POST', headers: { ...privileged, 'content-type': 'application/json' },
            body: JSON.stringify({ expiresIn: linkSeconds, paths }),
          });
          if (signed.status >= 500) throw new RequestError('Photo service unavailable.', 502);
          if (!signed.ok) return [];
          const result = await signed.json();
          return Array.isArray(result) ? result : [];
        },
      });
      if (!links) throw new RequestError('Sign in to continue.', 401);
      if (batch !== null) return json({ photos: links });
      const storagePath = links[targets[0]];
      if (!storagePath) throw new RequestError('Photo unavailable.', 404);
      return json({ storagePath });
    }

    const viewerId = await verify();
    if (!viewerId) throw new RequestError('Sign in to continue.', 401);
    if (request.method !== 'POST' && request.method !== 'DELETE') throw new RequestError('Method unavailable.', 405);
    const revision = request.headers.get('x-profile-revision');
    if (!revision || !/^\d{1,9}$/.test(revision)) throw new RequestError('Reload your profile and try again.', 400);
    let path: string | null = null;
    const args = { viewer_id: viewerId, expected_revision: Number(revision) };
    if (request.method === 'POST') {
      if (request.headers.get('content-type') !== 'image/jpeg') throw new RequestError('Choose a JPEG photo.', 400);
      const photo = await readPhoto(request);
      path = `${viewerId}/${crypto.randomUUID()}.jpg`;
      await rpc('stage_player_avatar', { ...args, upload_path: path });
      const uploaded = await fetch(`${base}/storage/v1/object/${bucket}/${path}`, {
        method: 'POST', headers: { ...privileged, 'content-type': 'image/jpeg', 'cache-control': '0' },
        body: new Uint8Array(photo).buffer,
      });
      if (!uploaded.ok) throw new RequestError('Could not upload the photo.', 502);
    }
    const profile = await rpc<object>('commit_player_avatar', { ...args, upload_path: path });
    await cleanup().catch(() => undefined);
    return json(profile);
  } catch (error) {
    return error instanceof RequestError ? json({ error: error.message }, error.status) : json({ error: 'Photo service unavailable.' }, 502);
  }
});
