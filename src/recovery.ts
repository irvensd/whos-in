export type RecoveryCredentials =
  | { accessToken: string; refreshToken: string }
  | { tokenHash: string };

/** Tokens from a Supabase password-recovery redirect. Other sign-in links are ignored. */
export function recoveryCredentials(url: string): RecoveryCredentials | null {
  try {
    const parsed = new URL(url);
    const hash = new URLSearchParams(parsed.hash.slice(1));
    const query = parsed.searchParams;
    if (['error', 'error_code'].some((key) => hash.has(key) || query.has(key))) return null;
    const read = (key: string) => hash.get(key) || query.get(key);
    if (read('type') !== 'recovery') return null;
    const tokenHash = read('token_hash');
    if (tokenHash) return { tokenHash };
    const accessToken = read('access_token');
    const refreshToken = read('refresh_token');
    return accessToken && refreshToken ? { accessToken, refreshToken } : null;
  } catch {
    return null;
  }
}
