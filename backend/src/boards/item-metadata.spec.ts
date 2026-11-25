import {
  MAX_CHECKLIST_ITEMS,
  normalizeMetadata,
  normalizeStartTime,
} from './item-metadata';

describe('item block metadata', () => {
  it('keeps only the fields a reservation owns', () => {
    expect(
      normalizeMetadata('RESERVATION', {
        provider: ' TAP 1234 ',
        confirmation: 'ABC123',
        from: 'LIS',
        to: 'CDG',
        amount: 999,
        items: [{ text: 'nope' }],
      }),
    ).toEqual({
      kind: 'RESERVATION',
      provider: 'TAP 1234',
      confirmation: 'ABC123',
      from: 'LIS',
      to: 'CDG',
    });
  });

  it('rounds expense amounts and clamps them to a sane range', () => {
    expect(
      normalizeMetadata('EXPENSE', { amount: 42.129, currency: 'eur' }),
    ).toEqual({
      kind: 'EXPENSE',
      amount: 42.13,
      currency: 'EUR',
      category: null,
    });
    expect(normalizeMetadata('EXPENSE', { amount: -5 })).toMatchObject({
      amount: 0,
    });
    expect(
      normalizeMetadata('EXPENSE', { amount: 'lots', currency: 'EURO' }),
    ).toEqual({
      kind: 'EXPENSE',
      amount: null,
      currency: 'USD',
      category: null,
    });
  });

  it('drops empty checklist rows and caps the list', () => {
    const raw = Array.from({ length: MAX_CHECKLIST_ITEMS + 10 }, (_, i) => ({
      id: `c${i}`,
      text: `task ${i}`,
      done: i % 2 === 0,
    }));
    const result = normalizeMetadata('CHECKLIST', {
      items: [{ text: '   ' }, ...raw],
    });
    expect(result?.kind).toBe('CHECKLIST');
    if (result?.kind !== 'CHECKLIST') return;
    expect(result.items).toHaveLength(MAX_CHECKLIST_ITEMS);
    expect(result.items[0]).toEqual({ id: 'c0', text: 'task 0', done: true });
  });

  it('returns null for types without metadata or junk payloads', () => {
    expect(normalizeMetadata('PLACE', { provider: 'x' })).toBeNull();
    expect(normalizeMetadata('RESERVATION', null)).toBeNull();
    expect(normalizeMetadata('RESERVATION', ['x'])).toBeNull();
  });

  it('only accepts a zero-padded 24h start time', () => {
    expect(normalizeStartTime('09:30')).toBe('09:30');
    expect(normalizeStartTime('23:59')).toBe('23:59');
    expect(normalizeStartTime('9:30')).toBeNull();
    expect(normalizeStartTime('24:00')).toBeNull();
    expect(normalizeStartTime(930)).toBeNull();
  });
});
