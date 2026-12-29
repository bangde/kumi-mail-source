// The parts of Bulwark's plugin API this plugin uses (lib/plugin-sandbox/runtime.tsx).
declare module '@plugin-host' {
  import type { CalendarEventInput, CalendarEventView, EmailReadView, EmailSummary } from '@/lib/plugin-types';
  const api: {
    http: { post(path: string, body: Record<string, unknown>): Promise<{ ok: boolean; status: number; data: unknown }> };
    email: {
      get(id: string, accountId?: string): Promise<EmailReadView | null>;
      search(query: { subject?: string; limit?: number }): Promise<EmailSummary[]>;
    };
    compose: { reply(emailId: string, reply?: { text?: string; all?: boolean }): Promise<boolean> };
    calendar: { createEvent(event: CalendarEventInput): Promise<CalendarEventView | null> };
    user: { getSelf(): Promise<{ accountId: string; email: string; name: string }> };
    ui: { openExternalUrl(url: string): Promise<void> };
    toast: { success(message: string): void };
    i18n: {
      readonly timeZone: string;
      readonly dateLocale: string;
      t(key: string, vars?: Record<string, string | number>): string;
    };
  };
  export default api;
}

declare module '@plugin-host/ui' {
  export * from '@/lib/plugin-sandbox/ui-kit';
}
