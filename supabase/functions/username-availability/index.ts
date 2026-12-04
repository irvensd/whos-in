export {};

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};

const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'cache-control': 'no-store',
};

function response(status: number, body: object) {
  return Response.json(body, { status, headers });
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return response(405, { error: 'Use POST.' });

  let username: unknown;
  try {
    const body = await request.text();
    if (body.length > 512) return response(400, { error: 'Invalid username.' });
    username = JSON.parse(body)?.username;
  } catch {
    return response(400, { error: 'Invalid username.' });
  }
  if (typeof username !== 'string' || !/^[a-z0-9_]{3,24}$/.test(username)) {
    return response(400, { error: 'Invalid username.' });
  }

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const publicKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !serviceKey || !publicKey) return response(503, { error: 'Unable to check availability.' });

  try {
    let viewer: string | null = null;
    const authorization = request.headers.get('authorization');
    if (authorization && authorization !== `Bearer ${publicKey}`) {
      const user = await fetch(`${url}/auth/v1/user`, { headers: { apikey: publicKey, authorization } });
      if (user.ok) {
        const { id, email_confirmed_at } = await user.json();
        if (typeof id === 'string' && email_confirmed_at) viewer = id;
      }
    }

    // Use the gateway signal as a best-effort bucket. The database global cap
    // still applies even when a proxy omits it or callers rotate addresses.
    const address = request.headers.get('cf-connecting-ip')?.slice(0, 64) || 'unknown';
    const key = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(viewer || address));
    const bucket = Array.from(new Uint8Array(key), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const result = await fetch(`${url}/rest/v1/rpc/check_username_availability`, {
      method: 'POST',
      headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ candidate_input: username, request_bucket: bucket, viewer }),
    });
    if (!result.ok) return response(503, { error: 'Unable to check availability.' });
    const { available, limited } = await result.json();
    if (limited) return response(429, { error: 'Too many username checks. Try again in a minute.' });
    return response(200, { available: available === true });
  } catch {
    return response(503, { error: 'Unable to check availability.' });
  }
});
