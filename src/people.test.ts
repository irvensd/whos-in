import { claimableUsername, invitationAllowed, normalizeUsername, validReport } from './people';
import { checkUsernameAfterDelay } from './username-availability';
import { verificationCredentials } from './verification';

it('normalizes username claims and enforces the ASCII character and length boundaries', () => {
  expect(claimableUsername(' \t@Jordan_PLAYS\n')).toBe('jordan_plays');
  expect(claimableUsername('Ab3')).toBe('ab3');
  expect(claimableUsername('x'.repeat(24))).toBe('x'.repeat(24));
  for (const handle of ['ab', 'x'.repeat(25), 'two words', 'josé', '@@Jordan', 'pickle-ball', '@ admin', 'ADMIN', '@who_s_in']) {
    expect(claimableUsername(handle)).toBeNull();
  }
  expect(normalizeUsername('SUPPORT')).toBe('support');
});

it('ignores a canceled username reply even if it finishes after the current reply', async () => {
  jest.useFakeTimers();
  try {
    let finishFirst!: (value: boolean) => void;
    const publish = jest.fn();
    const cancel = checkUsernameAfterDelay('first', () => new Promise((resolve) => { finishFirst = resolve; }), publish);
    jest.advanceTimersByTime(350);
    cancel();
    checkUsernameAfterDelay('second', async () => true, publish);
    await jest.advanceTimersByTimeAsync(350);
    finishFirst(false);
    await Promise.resolve();
    expect(publish.mock.calls).toEqual([['available']]);
  } finally {
    jest.useRealTimers();
  }
});

it('reports an unavailable check when the server never answers', async () => {
  jest.useFakeTimers();
  try {
    const publish = jest.fn();
    checkUsernameAfterDelay('player', () => new Promise(() => undefined), publish);
    await jest.advanceTimersByTimeAsync(5350);
    expect(publish.mock.calls).toEqual([['unavailable']]);
  } finally {
    jest.useRealTimers();
  }
});

it('distinguishes verification credentials from recovery and expired redirects', () => {
  expect(verificationCredentials('whosin://verify-email?type=email&token_hash=token')).toEqual({ tokenHash: 'token' });
  expect(verificationCredentials('whosin://verify-email#type=signup&access_token=a&refresh_token=b')).toEqual({ accessToken: 'a', refreshToken: 'b' });
  expect(verificationCredentials('https://example.test/verify-email?code=c')).toEqual({ code: 'c' });
  expect(verificationCredentials('whosin://verify-email#type=recovery&access_token=a&refresh_token=b')).toBeNull();
  expect(verificationCredentials('whosin://verify-email?error_code=otp_expired&code=c')).toBeNull();
});
it('applies invitation preferences and blocks in either direction', () => {
  expect(invitationAllowed('players', false, false)).toBe(true);
  expect(invitationAllowed('connections', false, false)).toBe(false);
  expect(invitationAllowed('connections', true, false)).toBe(true);
  expect(invitationAllowed('players', true, true)).toBe(false);
  expect(invitationAllowed('nobody', true, false)).toBe(false);
});

it('validates report reasons and counts Unicode characters', () => {
  expect(validReport('spam', '🏓'.repeat(1000))).toBe(true);
  expect(validReport('spam', '🏓'.repeat(1001))).toBe(false);
  expect(validReport('toString', '')).toBe(false);
});
