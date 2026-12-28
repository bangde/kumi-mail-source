import { describe, expect, it } from 'vitest';
import { PROVIDERS, listPrice, priceOf } from '../catalog';

describe('prices', () => {
  const flash = PROVIDERS['gemini-cloud'].models[0];

  it('uses an announced price from its day on', () => {
    expect(priceOf(flash, new Date('2026-12-31T23:59:59Z'))).toMatchObject({ input: 0.75, output: 3.75 });
    expect(priceOf(flash, new Date('2027-01-01T00:00:00Z'))).toMatchObject({ input: 1.5, output: 7.5 });
    expect(listPrice('gemini-cloud', flash.id, 1_000_000, 1_000_000, new Date('2026-12-28'))).toBe(4.5);
    expect(listPrice('gemini', flash.id, 1_000_000, 1_000_000, new Date('2027-02-01'))).toBe(9);
  });
  it('has no price for a model it does not know', () => {
    expect(listPrice('gemini', 'gemini-unknown', 1, 1)).toBeNull();
    expect(listPrice('local', 'anything', 1, 1)).toBe(0);
  });
});
