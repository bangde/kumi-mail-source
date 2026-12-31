import * as React from 'react';
import api from '@plugin-host';
import { Alert, Badge, Button, Card, Field, Input, Link, Row, Segmented, Spinner, Stack, Text, Textarea } from '@plugin-host/ui';
import type { EmailReadView } from '@/lib/plugin-types';
import type { JanetStatus } from '@/lib/kumi/assistant/config';
import type { DraftTone, MeetingProposal } from '@/lib/kumi/assistant/provider';
import type { TwentyLookup, TwentyPerson } from '@/lib/kumi/assistant/twenty';
import { Janet } from './janet';
import { guessContact, otherRecipients, readThread } from './thread';

const { useEffect, useState } = React;
const t = (key: string, vars?: Record<string, string | number>) => api.i18n.t(key, vars);

const ERRORS = new Set([
  'declined', 'too_long', 'busy', 'sign_in', 'daily_limit', 'daily_limit_free', 'free_budget', 'provider_limit', 'twenty_sign_in', 'twenty_unreachable', 'twenty_failed', 'not_set_up', 'off', 'not_turned_on',
]);

/** The day's or the month's requests are used up: news, not a fault. */
class LimitReached extends Error {}
const LIMITS = new Set(['daily_limit', 'daily_limit_free', 'free_budget']);

/** One request to the assistant's route; failures become a sentence for the user. */
async function ask<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  let answer: Awaited<ReturnType<typeof api.http.post>>;
  try {
    answer = await api.http.post('/api/kumi-assistant', { action, ...body });
  } catch {
    throw new Error(t('error_failed'));
  }
  if (answer.ok && answer.data) return answer.data as T;
  const { error, limit, paid } = (answer.data ?? {}) as { error?: string; limit?: number; paid?: number };
  const Failure = error && LIMITS.has(error) ? LimitReached : Error;
  throw new Failure(t(`error_${error && ERRORS.has(error) ? error : 'failed'}`, { limit: limit ?? 0, paid: paid ?? 0 }));
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : t('error_failed'));

// ─── AI ───────────────────────────────────────────────────────

type Job = 'summarise' | 'draft' | 'meeting';

/** The head of her card: face, name, and that she is an AI. */
const JanetTitle = () => (
  <span className="flex items-center gap-3">
    <Janet zone={api.i18n.timeZone} size={40} />
    <span className="min-w-0">
      <span className="block">{t('ai_title')}</span>
      <span className="block text-xs font-normal text-muted-foreground" style={{ whiteSpace: 'normal' }}>{t('ai_role')}</span>
    </span>
  </span>
);

function AiCard({ email }: { email: EmailReadView }) {
  const [busy, setBusy] = useState<Job | null>(null);
  const [error, setError] = useState('');
  const [atLimit, setAtLimit] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [summary, setSummary] = useState('');
  /** Who answered last: that provider got the email. */
  const [by, setBy] = useState('');
  const [drafting, setDrafting] = useState(false);
  const [tone, setTone] = useState<DraftTone>('friendly');
  const [wish, setWish] = useState('');
  // Reply all by default when someone besides the sender and the user was on the message.
  const [selfEmail, setSelfEmail] = useState('');
  const [replyTo, setReplyTo] = useState<'all' | 'sender' | null>(null);
  useEffect(() => { void api.user.getSelf().then((me) => setSelfEmail(me?.email ?? '')).catch(() => {}); }, []);
  const others = otherRecipients(email, selfEmail);
  const replyChoice = replyTo ?? (others > 0 ? 'all' : 'sender');
  // undefined: not asked yet; null: asked, none found.
  const [meeting, setMeeting] = useState<MeetingProposal | null | undefined>(undefined);

  const run = async (job: Job, work: (thread: unknown) => Promise<void>) => {
    setBusy(job);
    setError('');
    setBy('');
    try {
      const read = await readThread(api.email, email);
      setTruncated(read.truncated);
      await work(read.thread);
    } catch (failure) {
      setAtLimit(failure instanceof LimitReached);
      setError(messageOf(failure));
    } finally {
      setBusy(null);
    }
  };

  const summarise = () => run('summarise', async (thread) => {
    const answer = await ask<{ text: string; by?: string }>('summarise', { thread });
    setSummary(answer.text);
    setBy(answer.by ?? '');
  });
  const draft = () => run('draft', async (thread) => {
    const self = await api.user.getSelf().catch(() => null);
    const replyAs = self ? (self.name ? `${self.name} <${self.email}>` : self.email) : '';
    const { text, by: name } = await ask<{ text: string; by?: string }>('draft', { thread, tone, instructions: wish, replyAs });
    setBy(name ?? '');
    await api.compose.reply(email.id, { text, all: replyChoice === 'all' });
    setDrafting(false);
  });
  const spot = () => run('meeting', async (thread) => {
    const answer = await ask<{ meeting: MeetingProposal | null; by?: string }>('meeting', { thread, timeZone: api.i18n.timeZone });
    setMeeting(answer.meeting);
    setBy(answer.by ?? '');
  });

  return (
    <Card title={<JanetTitle />}>
      <Stack gap={3}>
        <Row gap={2}>
          <Button size="sm" variant="secondary" icon="sparkles" busy={busy === 'summarise'} disabled={busy !== null} onClick={summarise}>{t('summarise')}</Button>
          <Button size="sm" variant="secondary" icon="pencil" disabled={busy !== null} aria-expanded={drafting} onClick={() => setDrafting(!drafting)}>{t('draft_reply')}</Button>
          <Button size="sm" variant="secondary" icon="calendar" busy={busy === 'meeting'} disabled={busy !== null} onClick={spot}>{t('spot_meeting')}</Button>
        </Row>
        {drafting && (
          <Stack gap={2}>
            <Segmented
              label={t('tone')}
              value={tone}
              onChange={(value) => setTone(value as DraftTone)}
              options={(['friendly', 'formal', 'short'] as const).map((value) => ({ value, label: t(`tone_${value}`) }))}
            />
            {others > 0 && (
              <Segmented
                label={t('reply_to')}
                value={replyChoice}
                onChange={(value) => setReplyTo(value as 'all' | 'sender')}
                options={[{ value: 'all', label: t('reply_all') }, { value: 'sender', label: t('reply_sender') }]}
              />
            )}
            <Textarea rows={2} maxLength={2000} value={wish} aria-label={t('wish')} placeholder={t('wish')} onChange={(e) => setWish(e.target.value)} />
            <Button size="sm" busy={busy === 'draft'} disabled={busy !== null} onClick={draft}>{t('write_draft')}</Button>
            <Text size="xs" tone="muted">{t('draft_hint')}</Text>
          </Stack>
        )}
        {error && <Alert tone={atLimit ? 'info' : 'danger'}>{error}</Alert>}
        {summary && <Stack gap={1}>{summary.split('\n').filter((line) => line.trim()).map((line, i) => <Text key={i}>{line}</Text>)}</Stack>}
        {meeting === null && <Text tone="muted">{t('no_meeting')}</Text>}
        {meeting && <MeetingForm proposal={meeting} onDone={() => setMeeting(undefined)} />}
        {truncated && <Text size="xs" tone="muted">{t('truncated')}</Text>}
        {by && <Text size="xs" tone="muted">{t('answered_by', { name: by })}</Text>}
        <Text size="xs" tone="muted">{t('ai_hint')}</Text>
      </Stack>
    </Card>
  );
}

function MeetingForm({ proposal, onDone }: { proposal: MeetingProposal; onDone: () => void }) {
  const [title, setTitle] = useState(proposal.title);
  const [start, setStart] = useState(proposal.start);
  const [minutes, setMinutes] = useState(String(proposal.durationMinutes));
  const [location, setLocation] = useState(proposal.location);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const duration = Number(minutes);
  const valid = title.trim() !== '' && start !== '' && Number.isInteger(duration) && duration >= 5 && duration <= 1440;

  const add = async () => {
    setBusy(true);
    setError('');
    try {
      const event = await api.calendar.createEvent({
        title: title.trim(),
        start,
        duration: `PT${duration}M`,
        timeZone: proposal.timeZone,
        ...(location.trim() ? { location: location.trim() } : {}),
      });
      if (!event) throw new Error('not created');
      api.toast.success(t('event_added'));
      onDone();
    } catch {
      setError(t('error_event'));
      setBusy(false);
    }
  };

  return (
    <Stack gap={2}>
      <Field label={t('event_title')}><Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label={t('event_start')} hint={proposal.timeZone}><Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
      <Field label={t('event_minutes')}><Input type="number" min={5} max={1440} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></Field>
      <Field label={t('event_location')}><Input value={location} maxLength={500} onChange={(e) => setLocation(e.target.value)} /></Field>
      {error && <Alert>{error}</Alert>}
      <Row gap={2}>
        <Button size="sm" busy={busy} disabled={!valid} onClick={add}>{t('add_event')}</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onDone}>{t('cancel')}</Button>
      </Row>
    </Stack>
  );
}

// ─── Twenty ───────────────────────────────────────────────────

function TwentyCard({ from }: { from: { name: string; email: string } }) {
  const [found, setFound] = useState<TwentyLookup | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setError('');
    ask<TwentyLookup>('twenty-lookup', { email: from.email }).then(
      (result) => { if (current) setFound(result); },
      (failure) => { if (current) setError(messageOf(failure)); },
    );
    return () => { current = false; };
  }, [from.email, attempt]);

  let content: React.ReactNode;
  if (error) content = <Alert action={<Button size="sm" variant="ghost" onClick={() => setAttempt(attempt + 1)}>{t('retry')}</Button>}>{error}</Alert>;
  else if (!found) content = <Spinner label={t('loading')} />;
  else if (found.person) content = <Person found={found} person={found.person} />;
  else if (adding) content = <AddForm from={from} onCancel={() => setAdding(false)} onAdded={() => { setAdding(false); setFound(null); setAttempt(attempt + 1); }} />;
  else {
    content = (
      <Stack gap={2}>
        <Text tone="muted">{t('not_in_twenty', { email: from.email })}</Text>
        <Row><Button size="sm" icon="user-plus" onClick={() => setAdding(true)}>{t('add_to_twenty')}</Button></Row>
      </Stack>
    );
  }
  return <Card title={t('twenty_title')}>{content}</Card>;
}

function Person({ found, person }: { found: TwentyLookup; person: TwentyPerson }) {
  const money = (amount: { value: number; currency: string }) => {
    try {
      return new Intl.NumberFormat(api.i18n.dateLocale, { style: 'currency', currency: amount.currency, maximumFractionDigits: 0 }).format(amount.value);
    } catch {
      return `${amount.value} ${amount.currency}`;
    }
  };
  const day = (iso: string) => new Date(iso).toLocaleDateString(api.i18n.dateLocale, { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <Stack gap={3}>
      <div>
        <Text weight="semibold">{person.name || t('no_name')}</Text>
        {person.jobTitle && <Text size="xs" tone="muted">{person.jobTitle}</Text>}
        {person.company && <Link href={person.company.url} className="text-sm">{person.company.name}</Link>}
      </div>
      <Stack gap={1}>
        <Text size="xs" tone="muted" weight="medium">{t('opportunities')}</Text>
        {found.missing.includes('opportunities') && <Text size="xs" tone="danger">{t('part_missing')}</Text>}
        {!found.missing.includes('opportunities') && found.opportunities.length === 0 && <Text tone="muted">{t('none')}</Text>}
        {found.opportunities.map((o) => (
          <Row key={o.id} gap={2}>
            <Link href={o.url} className="text-sm">{o.name || t('no_name')}</Link>
            <Badge>{o.stage.toLowerCase().replace(/_/g, ' ')}</Badge>
            {o.amount && <Text size="xs" tone="muted">{money(o.amount)}</Text>}
          </Row>
        ))}
      </Stack>
      <Stack gap={1}>
        <Text size="xs" tone="muted" weight="medium">{t('notes')}</Text>
        {found.missing.includes('notes') && <Text size="xs" tone="danger">{t('part_missing')}</Text>}
        {!found.missing.includes('notes') && found.notes.length === 0 && <Text tone="muted">{t('none')}</Text>}
        {found.notes.map((n) => (
          <div key={n.id}>
            <Row gap={2}><Link href={n.url} className="text-sm">{n.title || t('no_name')}</Link><Text size="xs" tone="muted">{day(n.createdAt)}</Text></Row>
            {n.text && <Text size="xs" tone="muted">{n.text}</Text>}
          </div>
        ))}
      </Stack>
      <Link href={person.url} className="text-sm font-medium">{t('open_in_twenty')}</Link>
    </Stack>
  );
}

function AddForm({ from, onCancel, onAdded }: { from: { name: string; email: string }; onCancel: () => void; onAdded: () => void }) {
  const guess = guessContact(from);
  const [firstName, setFirstName] = useState(guess.firstName);
  const [lastName, setLastName] = useState(guess.lastName);
  const [companyName, setCompanyName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await ask('twenty-add', { email: from.email, firstName, lastName, companyName });
      api.toast.success(t('added_to_twenty'));
      onAdded();
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  };

  return (
    <Stack gap={2}>
      <Text size="xs" tone="muted">{from.email}</Text>
      <Field label={t('first_name')}><Input value={firstName} maxLength={200} onChange={(e) => setFirstName(e.target.value)} /></Field>
      <Field label={t('last_name')}><Input value={lastName} maxLength={200} onChange={(e) => setLastName(e.target.value)} /></Field>
      <Field label={t('company')} hint={t('company_hint')}><Input value={companyName} maxLength={200} onChange={(e) => setCompanyName(e.target.value)} /></Field>
      {error && <Alert>{error}</Alert>}
      <Row gap={2}>
        <Button size="sm" busy={busy} disabled={!firstName.trim() && !lastName.trim()} onClick={save}>{t('save_to_twenty')}</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>{t('cancel')}</Button>
      </Row>
    </Stack>
  );
}

// ─── Panel ────────────────────────────────────────────────────

/** For someone the admin allows, until they turn Janet on: what she does, who gets the email, and the button. */
function WelcomeCard({ status, onChange }: { status: JanetStatus; onChange: (status: JanetStatus) => void }) {
  const { to = [], privacyUrl, termsUrl } = status;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const turnOn = async () => {
    setBusy(true);
    setError('');
    try {
      onChange(await ask<JanetStatus>('turn-on', { to, adult: true }));
    } catch (failure) {
      setError(messageOf(failure));
    }
    setBusy(false);
  };
  const names = to.map((name) => t('ai_of', { name })).join(t('or'));
  return (
    <Card title={<JanetTitle />}>
      <Stack gap={3}>
        <Text>{t('welcome')} {names ? t('welcome_sent', { names }) : t('welcome_own')}</Text>
        {error && <Alert>{error}</Alert>}
        <Text size="xs">{t('turn_on_adult')}</Text>
        <Row><Button size="sm" busy={busy} onClick={turnOn}>{t('turn_on')}</Button></Row>
        {(privacyUrl || termsUrl) && (
          <Row gap={3}>
            {privacyUrl && <Link href={`${privacyUrl}#ai`} className="text-xs">{t('privacy')}</Link>}
            {termsUrl && <Link href={`${termsUrl}#ai`} className="text-xs">{t('terms')}</Link>}
          </Row>
        )}
        <Text size="xs" tone="muted">{t('turn_off_hint')}</Text>
      </Stack>
    </Card>
  );
}

/** For an admin, where the mailbox has no Janet. */
function AdminCard({ ai, url }: { ai: JanetStatus['ai']; url: string }) {
  return (
    <Card title={<JanetTitle />}>
      <Stack gap={3}>
        <Text>{t(ai === 'not_set_up' ? 'admin_not_set_up' : 'admin_off')}</Text>
        <Row><Button size="sm" variant="secondary" icon="settings" onClick={() => void api.ui.openExternalUrl(url)}>{t('open_ai_settings')}</Button></Row>
        <Text size="xs" tone="muted">{t('admin_only')}</Text>
      </Stack>
    </Card>
  );
}

export function Panel({ email }: { email?: EmailReadView | null }) {
  const [state, setState] = useState<JanetStatus | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    ask<JanetStatus>('status').then(setState, (failure) => setError(messageOf(failure)));
  }, []);

  if (error) return <div className="p-3"><Alert>{error}</Alert></div>;
  if (!state) return <div className="p-3"><Spinner label={t('loading')} /></div>;
  if (!email) return null;
  const from = email.from[0];
  // Keyed by message, so an answer that arrives late never lands on another message.
  // Someone without access gets nothing about Janet (the app leaves the panel out: hooks/use-janet-status.ts).
  return (
    <div className="p-3">
      <Stack gap={3}>
        {state.ai === 'ready' && <AiCard key={`ai-${email.id}`} email={email} />}
        {state.ai === 'ask' && <WelcomeCard status={state} onChange={setState} />}
        {state.adminUrl && <AdminCard ai={state.ai} url={state.adminUrl} />}
        {state.twenty === 'ready' && from?.email && <TwentyCard key={`twenty-${email.id}`} from={from} />}
        {state.twenty === 'not_set_up' && <Card title={t('twenty_title')}><Text tone="muted">{t('twenty_not_set_up')}</Text></Card>}
      </Stack>
    </div>
  );
}

export const slots = { 'email-detail-sidebar': { component: Panel } };
