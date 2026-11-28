import { computeAmountDue, computeDueAt, isOverdue } from './supplier-payment.js';

describe('computeAmountDue', () => {
  it('5000 kg at 6.00 is 30000.00', () => {
    expect(computeAmountDue(5000, '6.00').toFixed(2)).toBe('30000.00');
  });

  it('rounds half up to 2 decimals', () => {
    expect(computeAmountDue('1.25', '0.10').toFixed(2)).toBe('0.13'); // 0.125
    expect(computeAmountDue('1.249', '0.10').toFixed(2)).toBe('0.12'); // 0.1249
    expect(computeAmountDue('4950.5', '6.01').toFixed(2)).toBe('29752.51'); // 29752.505
  });

  it('works with the decimal strings the database returns', () => {
    expect(computeAmountDue('4800.000', '5.50').toFixed(2)).toBe('26400.00');
  });
});

describe('computeDueAt', () => {
  it('adds the payment terms in days', () => {
    expect(computeDueAt(new Date('2027-03-01T10:00:00Z'), 30).toISOString()).toBe('2027-03-31T10:00:00.000Z');
  });

  it('zero days means due on the pickup date', () => {
    expect(computeDueAt(new Date('2027-03-01T10:00:00Z'), 0).toISOString()).toBe('2027-03-01T10:00:00.000Z');
  });
});

describe('isOverdue', () => {
  const dueAt = new Date('2027-03-31T10:00:00Z');
  it('is false before and at the due moment, true after', () => {
    expect(isOverdue({ status: 'due', dueAt }, new Date('2027-03-31T09:59:59Z'))).toBe(false);
    expect(isOverdue({ status: 'due', dueAt }, new Date('2027-03-31T10:00:00Z'))).toBe(false);
    expect(isOverdue({ status: 'due', dueAt }, new Date('2027-03-31T10:00:01Z'))).toBe(true);
  });

  it('a paid payment is never overdue', () => {
    expect(isOverdue({ status: 'paid', dueAt }, new Date('2030-01-01'))).toBe(false);
  });
});
