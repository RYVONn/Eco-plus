import { forgotPasswordSchema, loginSchema, registerSchema } from './auth.schemas.js';

const base = { name: 'Sara Test', email: 'sara@example.test', password: 'Test1234!', role: 'citizen' };

describe('forgotPasswordSchema', () => {
  it('takes an email and lowercases it, and refuses a phone number', () => {
    expect(forgotPasswordSchema.parse({ identifier: ' Sara@Example.TEST ' }).identifier).toBe('sara@example.test');
    expect(forgotPasswordSchema.safeParse({ identifier: '+201012345678' }).success).toBe(false);
  });
});

describe('registerSchema', () => {
  it('accepts a citizen with an email', () => {
    expect(registerSchema.safeParse(base).success).toBe(true);
  });

  it('lowercases and trims the email', () => {
    const r = registerSchema.parse({ ...base, email: '  Sara@Example.TEST ' });
    expect(r.email).toBe('sara@example.test');
  });

  it('needs an email, a phone alone is not enough', () => {
    const { email: _email, ...noEmail } = base;
    expect(registerSchema.safeParse(noEmail).success).toBe(false);
    expect(registerSchema.safeParse({ ...noEmail, phone: '+201012345678' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, phone: '+201012345678' }).success).toBe(true);
  });

  it.each(['short1', 'onlyletters', '12345678'])('rejects the weak password %s', (password) => {
    expect(registerSchema.safeParse({ ...base, password }).success).toBe(false);
  });

  it('rejects passwords longer than 72 characters (bcrypt limit)', () => {
    expect(registerSchema.safeParse({ ...base, password: 'a1'.repeat(40) }).success).toBe(false);
  });

  it('accepts staff roles with their details, and refuses unknown roles or missing details', () => {
    expect(registerSchema.safeParse({ ...base, role: 'admin' }).success).toBe(true);
    expect(registerSchema.safeParse({ ...base, role: 'employee' }).success).toBe(true);
    expect(registerSchema.safeParse({ ...base, role: 'driver' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, role: 'driver', licenseNo: 'LIC-9' }).success).toBe(true);
    expect(registerSchema.safeParse({ ...base, role: 'factory' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, role: 'factory', companyName: 'Plant', commercialRegNo: 'CR-123456' }).success).toBe(true);
    expect(registerSchema.safeParse({ ...base, role: 'factory', companyName: 'Plant' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, role: 'superuser' }).success).toBe(false);
  });

  it('requires business details for the business role', () => {
    expect(registerSchema.safeParse({ ...base, role: 'business' }).success).toBe(false);
    expect(
      registerSchema.safeParse({ ...base, role: 'business', businessName: 'Corner Cafe', businessType: 'cafe', commercialRegNo: 'CR-123456' }).success,
    ).toBe(true);
  });

  it('rejects a malformed phone number', () => {
    expect(registerSchema.safeParse({ ...base, phone: '12ab' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, phone: '+201000000001' }).success).toBe(true);
  });
});

describe('loginSchema', () => {
  it('needs an identifier and a password', () => {
    expect(loginSchema.safeParse({ identifier: 'a@b.co', password: 'x' }).success).toBe(true);
    expect(loginSchema.safeParse({ identifier: '', password: 'x' }).success).toBe(false);
    expect(loginSchema.safeParse({ identifier: 'a@b.co' }).success).toBe(false);
  });
});
