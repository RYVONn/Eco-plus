import { base32Encode, decryptSecret, encryptSecret, newTotpSecret, totpAt, verifyTotp } from './totp.js';

// RFC 6238 appendix B: secret "12345678901234567890", time 59 s, SHA-1.
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('totp', () => {
  it('matches the RFC 6238 test vectors (last 6 digits)', () => {
    expect(totpAt(RFC_SECRET, 1)).toBe('287082'); // t = 59
    expect(totpAt(RFC_SECRET, 37037036)).toBe('081804'); // t = 1111111080
    expect(totpAt(RFC_SECRET, 41152263)).toBe('005924'); // t = 1234567890
  });

  it('accepts the current step and one step of drift, nothing further', () => {
    const now = 1_234_567_890_000;
    const step = Math.floor(now / 30_000);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step), now, null)).toBe(step);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step - 1), now, null)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step + 2), now, null)).toBeNull();
  });

  it('refuses a step that was already used and malformed codes', () => {
    const now = 1_234_567_890_000;
    const step = Math.floor(now / 30_000);
    const code = totpAt(RFC_SECRET, step);
    expect(verifyTotp(RFC_SECRET, code, now, step)).toBeNull();
    expect(verifyTotp(RFC_SECRET, '12345', now, null)).toBeNull();
    expect(verifyTotp(RFC_SECRET, 'abcdef', now, null)).toBeNull();
  });

  it('encrypts a secret so only the right key reads it back', () => {
    const secret = newTotpSecret();
    const stored = encryptSecret(secret, 'k'.repeat(32));
    expect(stored).not.toContain(secret);
    expect(decryptSecret(stored, 'k'.repeat(32))).toBe(secret);
    expect(() => decryptSecret(stored, 'x'.repeat(32))).toThrow();
  });
});
