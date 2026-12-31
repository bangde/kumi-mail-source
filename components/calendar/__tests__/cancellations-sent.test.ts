import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from '@/lib/jmap/types';
import { cancellationsSent } from '../calendar-question';

// Stalwart sends no cancellation to a guest who declined, so the question
// before deleting an event must not promise one.
const event = (...answers: string[]) => ({
  organizerCalendarAddress: 'mailto:me@example.com',
  participants: {
    me: { calendarAddress: 'mailto:me@example.com', roles: { owner: true, attendee: true }, participationStatus: 'accepted' },
    ...Object.fromEntries(answers.map((participationStatus, i) => [`g${i}`, { calendarAddress: `mailto:g${i}@example.com`, roles: { attendee: true }, participationStatus }])),
  },
}) as unknown as CalendarEvent;

describe('cancellationsSent', () => {
  it('counts the guests who get one, not those who declined', () => {
    expect(cancellationsSent(event('declined'), ['me@example.com'], true)).toBe(0);
    expect(cancellationsSent(event('accepted', 'declined', 'needs-action', 'tentative'), ['me@example.com'], true)).toBe(3);
  });

  it('counts nobody when nothing is sent', () => {
    expect(cancellationsSent(event('accepted'), ['me@example.com'], false)).toBe(0);
    expect(cancellationsSent(event('accepted'), ['someone@example.com'], true)).toBe(0);
  });
});
