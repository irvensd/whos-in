export type RecoveryCredentials =
  | { accessToken: string; refreshToken: string }
  | { tokenHash: string };

function read(url: string, key: string): string {
  const parsed = new URL(url);
  const hash = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
  return new URLSearchParams(hash).get(key) || parsed.searchParams.get(key) || '';
}

/** Tokens from a Supabase password-recovery redirect. Other sign-in links are ignored. */
export function recoveryCredentials(url: string): RecoveryCredentials | null {
  if (!url) return null;
  let type = '';
  try {
    type = read(url, 'type');
    if (type !== 'recovery') return null;
    const tokenHash = read(url, 'token_hash');
    if (tokenHash) return { tokenHash };
    const accessToken = read(url, 'access_token');
    const refreshToken = read(url, 'refresh_token');
    if (!accessToken || !refreshToken) return null;
    return { accessToken, refreshToken };
  } catch {
    return null;
  }
}
