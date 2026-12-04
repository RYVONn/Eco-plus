import { phoneVariants } from './phone.js';

describe('phoneVariants', () => {
  it('lists the local and international forms of an Egyptian mobile number', () => {
    const forms = ['01012345678', '+201012345678', '201012345678', '00201012345678', '0101 234 5678'];
    for (const f of forms) expect(phoneVariants(f)).toEqual(expect.arrayContaining(['01012345678', '+201012345678']));
  });

  it('leaves anything else as it was typed', () => {
    expect(phoneVariants('+14155550123')).toEqual(['+14155550123']);
    expect(phoneVariants('a@b.com')).toEqual(['a@b.com']);
  });
});
