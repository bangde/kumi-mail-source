import { describe, expect, it } from 'vitest';
import { makePassword, passwordStrength } from '../password-strength';

describe('passwordStrength', () => {
  it('says nothing while nothing is typed', () => expect(passwordStrength('')).toBeNull());

  it.each(['a7#Kq9!', 'password1234', 'aaaaaaaaaaaaaaaa', '1234567890', 'Summer2026', 'P@ssw0rd1', 'Password_2031**', 'Kumimail_2031**', 'Tiger#4826'])('%s is weak', (easy) => {
    expect(passwordStrength(easy)).toBe('weak');
  });
  it.each(['river-lamp-stone', 'sunflower-boat-7', 'Lantok_2031**', 'Lantok_2031!'])('%s is medium', (fair) => {
    expect(passwordStrength(fair)).toBe('medium');
  });
  it.each(['correct horse battery staple', 'โต๊ะเก้าอี้ดอกไม้ริมน้ำสีฟ้าใหญ่มากมาย'])('%s is strong', (good) => {
    expect(passwordStrength(good)).toBe('strong');
  });

  it('does not count the parts of the own address, whatever signs they hold', () => {
    expect(passwordStrength('montgomery-lotustide')).toBe('medium');
    expect(passwordStrength('montgomery-lotustide', ['Montgomery', 'lotustide'])).toBe('weak');
    expect(passwordStrength('Lantok_2031**', ['lantok'])).toBe('weak');
    expect(passwordStrength('a+(b[c', ['+(b['])).toBe('weak');
  });

  it('judges a very long one quickly', () => {
    const start = Date.now();
    for (const long of ['a'.repeat(50_000), 'ab1-'.repeat(10_000)]) passwordStrength(long);
    expect(Date.now() - start).toBeLessThan(1000);
  });
});

it('makes strong passwords that differ and hold no signs that look alike', () => {
  const made = Array.from({ length: 200 }, makePassword);
  expect(new Set(made).size).toBe(200);
  for (const one of made) {
    expect(one).toMatch(/^(?:[a-hjkmnp-z2-9]{4}-){3}[a-hjkmnp-z2-9]{4}$/);
    expect(passwordStrength(one)).toBe('strong');
  }
});
