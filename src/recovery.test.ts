import { recoveryCredentials } from './recovery';

describe('password recovery links', () => {
  it('reads a recovery session from the web redirect and the app link', () => {
    expect(recoveryCredentials('http://localhost:8081/reset-password#access_token=a&refresh_token=b&type=recovery'))
      .toEqual({ accessToken: 'a', refreshToken: 'b' });
    expect(recoveryCredentials('whosin://reset-password?token_hash=abc&type=recovery'))
      .toEqual({ tokenHash: 'abc' });
  });

  it('rejects failed redirects even when the URL also contains recovery credentials', () => {
    expect(recoveryCredentials('whosin://reset-password?type=recovery&token_hash=abc#error_code=otp_expired')).toBeNull();
    expect(recoveryCredentials('https://example.test/reset-password?error=access_denied#type=recovery&access_token=a&refresh_token=b')).toBeNull();
  });

  it('ignores other sign-in links', () => {
    expect(recoveryCredentials('http://localhost:8081/reset-password#access_token=a&refresh_token=b&type=signup')).toBeNull();
    expect(recoveryCredentials('http://localhost:8081/')).toBeNull();
    expect(recoveryCredentials('')).toBeNull();
  });
});
