export type VerificationCredentials =
  | { tokenHash: string }
  | { accessToken: string; refreshToken: string }
  | { code: string };

export function verificationCredentials(url: string): VerificationCredentials | null {
  try {
    const parsed = new URL(url);
    const hash = new URLSearchParams(parsed.hash.slice(1));
    const read = (key: string) => hash.get(key) ?? parsed.searchParams.get(key);
    if (read('error') || read('error_code')) return null;
    const type = read('type');
    if (type && type !== 'email' && type !== 'signup') return null;
    const tokenHash = read('token_hash');
    if (tokenHash && (type === 'email' || type === 'signup')) return { tokenHash };
    const accessToken = read('access_token');
    const refreshToken = read('refresh_token');
    if (accessToken && refreshToken && (type === 'signup' || type === 'email')) return { accessToken, refreshToken };
    const code = read('code');
    return code ? { code } : null;
  } catch {
    return null;
  }
}
