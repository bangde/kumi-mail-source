// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { callingCode, joinPhone, phoneCountries, phoneExample, readablePhone, splitPhone, withoutCode } from '../phone-number';
import { phoneMatches } from '../phone-search';

describe('splitPhone', () => {
  it.each([
    ['+66 81 234 5678', 'TH', '81 234 5678'],
    ['+66812345678', 'TH', '812345678'],
    ['+852 6684 6594', 'HK', '6684 6594'],
    ['+1 416 555 0123', 'CA', '416 555 0123'],
    ['+1 213 373 4253', 'US', '213 373 4253'],
    ['+7 701 511 7000', 'KZ', '701 511 7000'],
    ['+49 (0)30-1234', 'DE', '(0)30-1234'],
    // Not complete yet, or no country's: the text stays whole.
    ['+6', '', '+6'],
    ['+800 1234 5678', '', '+800 1234 5678'],
    ['081 234 5678', '', '081 234 5678'],
    ['66812345678', '', '66812345678'],
    ['', '', ''],
  ])('%s', (number, country, text) => {
    expect(splitPhone(number)).toEqual({ country, text });
  });
});

describe('joinPhone', () => {
  it.each([
    ['TH', '081 234 5678', '+66 81 234 5678'],
    ['TH', '81-234-5678', '+66 81 234 5678'],
    ['TH', '02 123 4567 ext. 12', '+66 2 123 4567 ext. 12'],
    ['HK', '66846594', '+852 6684 6594'],
    ['GB', '020 7946 0958', '+44 20 7946 0958'],
    // Italy keeps the 0 in front.
    ['IT', '06 1234 5678', '+39 06 1234 5678'],
    ['US', '(213) 373-4253', '+1 213 373 4253'],
    // Not a whole number: kept as typed behind the code.
    ['TH', '81 2', '+66 81 2'],
    // Dialled as they are.
    ['TH', '*123#', '*123#'],
    ['TH', '00852 6684 6594', '00852 6684 6594'],
    ['TH', '  ', ''],
    ['', '081 234 5678', '081 234 5678'],
  ])('%s %s', (country, text, number) => {
    expect(joinPhone({ country, text })).toBe(number);
  });

  it('gives back what splitPhone took apart, for an example number of every country', () => {
    for (const country of phoneCountries()) {
      const number = `${callingCode(country)} ${phoneExample(country)}`;
      expect(joinPhone(splitPhone(number)), country).toBe(number);
    }
  });
});

it('goes back to the number as dialled in its country without the code', () => {
  expect(withoutCode({ country: 'TH', text: '81 234 5678' })).toEqual({ country: '', text: '081 234 5678' });
  expect(withoutCode({ country: 'TH', text: '81' })).toEqual({ country: '', text: '81' });
});

it('spaces a stored number to be read, and never guesses a country', () => {
  expect(readablePhone('+66812345678')).toEqual({ text: '+66 81 234 5678', country: 'TH' });
  expect(readablePhone('0812345678')).toEqual({ text: '0812345678', country: '' });
});

it('finds a number with a code by how it is dialled at home', () => {
  expect(phoneMatches('081 234', '+66 81 234 5678')).toBe(true);
  expect(phoneMatches('0812345678', '+66 81 234 5678')).toBe(true);
  expect(phoneMatches('+66812345678', '+66 81 234 5678')).toBe(true);
  expect(phoneMatches('08', '+66 81 234 5678')).toBe(false);
  expect(phoneMatches('anna 812', '+66 81 234 5678')).toBe(false);
  expect(phoneMatches('999', '+66 81 234 5678')).toBe(false);
});
