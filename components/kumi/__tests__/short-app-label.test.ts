import { expect, it } from 'vitest';
import { shortSidebarAppLabel } from '@/lib/sidebar-apps';

it('keeps the phone bar label to the part before a dash', () => {
  expect(shortSidebarAppLabel('KCC - Kumi Crew Communications')).toBe('KCC');
  expect(shortSidebarAppLabel('Kumi Crew')).toBe('Kumi Crew');
  expect(shortSidebarAppLabel('Jean-Luc CRM')).toBe('Jean-Luc CRM');
  expect(shortSidebarAppLabel(' - x')).toBe(' - x');
});
