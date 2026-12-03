import { recoveryCredentials } from './recovery';

describe('password recovery links', () => {
  it('reads a recovery session from the web redirect and the app link', () => {
    expect(recoveryCredentials('http://localhost:8081/reset-password#access_token=a&refresh_token=b&type=recovery'))
      .toEqual({ accessToken: 'a', refreshToken: 'b' });
    expect(recoveryCredentials('whosin://reset-password?token_hash=abc&type=recovery'))
      .toEqual({ tokenHash: 'abc' });
  });

  it('ignores other sign-in links', () => {
    expect(recoveryCredentials('http://localhost:8081/reset-password#access_token=a&refresh_token=b&type=signup')).toBeNull();
    expect(recoveryCredentials('http://localhost:8081/')).toBeNull();
    expect(recoveryCredentials('')).toBeNull();
  });
});
