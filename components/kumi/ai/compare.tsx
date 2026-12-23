'use client';

import { useRef, useState } from 'react';
import { Loader2 } from '@/components/icons';
import { inputClass, noteClass, warningNoteClass } from '@/components/admin/config-items';
import { Select } from '@/components/settings/settings-section';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { CATALOG_CHECKED, PROVIDERS, type ProviderId } from '@/lib/kumi/assistant/catalog';
import { SAMPLES } from '@/lib/kumi/assistant/samples';
import { WHY, money, type AiView, type TryAnswer } from './types';

const TASKS = [
  { value: 'summarise', label: 'Summarise' },
  { value: 'draft', label: 'Draft a reply' },
  { value: 'meeting', label: 'Find the meeting' },
];
const OWN = 'own';

function best(answers: [ProviderId, TryAnswer | 'waiting'][], of: (a: TryAnswer) => number | null | undefined): ProviderId | null {
  const done = answers.flatMap(([id, a]) => {
    const value = a !== 'waiting' && a.ok ? of(a) : null;
    return typeof value === 'number' ? [{ id, value }] : [];
  });
  return done.length > 1 ? done.reduce((low, next) => (next.value < low.value ? next : low)).id : null;
}

/** The same email to several providers, each answer beside the others. */
export function Compare({ view, order, dirty, ask, onMain }: {
  view: AiView;
  order: ProviderId[];
  dirty: boolean;
  ask: (body: Record<string, unknown>) => Promise<TryAnswer>;
  onMain: (id: ProviderId) => void;
}) {
  const ready = order.filter((id) => view.keys[id].ready);
  const [skipped, setSkipped] = useState<ProviderId[]>([]);
  const [task, setTask] = useState('summarise');
  const [sample, setSample] = useState<string>(SAMPLES[0].id);
  const [own, setOwn] = useState('');
  const [answers, setAnswers] = useState<Partial<Record<ProviderId, TryAnswer | 'waiting'>>>({});
  const round = useRef(0);
  const chosen = ready.filter((id) => !skipped.includes(id));
  const list = order.flatMap((id) => (answers[id] ? [[id, answers[id]] as [ProviderId, TryAnswer | 'waiting']] : []));
  const waiting = list.some(([, a]) => a === 'waiting');
  const quickest = best(list, (a) => a.ms);
  const cheapest = best(list, (a) => a.cost);
  const thread = SAMPLES.find((s) => s.id === sample)?.thread;

  const start = () => {
    const mine = ++round.current;
    setAnswers(Object.fromEntries(chosen.map((id) => [id, 'waiting'])));
    for (const id of chosen) {
      ask({ action: 'try', provider: id, task, ...(sample === OWN ? { text: own } : { sample }) })
        .catch((error: unknown): TryAnswer => ({ ok: false, code: 'failed', detail: error instanceof Error ? error.message : '' }))
        .then((answer) => { if (mine === round.current) setAnswers((now) => ({ ...now, [id]: answer })); });
    }
  };

  if (ready.length === 0) return <p className={noteClass}>Add a key above first. Then you can send the same test email to every provider here.</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={task} onChange={setTask} options={TASKS} ariaLabel="What to ask" />
        <Select value={sample} onChange={setSample} options={[...SAMPLES.map((s) => ({ value: s.id, label: s.label })), { value: OWN, label: 'My own text' }]} ariaLabel="Test email" />
        <Button type="button" size="sm" disabled={waiting || dirty || chosen.length === 0 || (sample === OWN && !own.trim())} onClick={start}>
          {waiting && <Loader2 className="me-2 h-4 w-4 animate-spin" />}Compare
        </Button>
        {dirty && <span className={noteClass}>Save your changes first.</span>}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {ready.map((id) => (
          <label key={id} className="inline-flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={!skipped.includes(id)} onChange={(e) => setSkipped(e.target.checked ? skipped.filter((s) => s !== id) : [...skipped, id])} />
            {PROVIDERS[id].name}
          </label>
        ))}
      </div>
      {sample === OWN ? (
        <div className="space-y-2">
          <textarea value={own} onChange={(e) => setOwn(e.target.value)} maxLength={20000} rows={6} aria-label="Your test email" placeholder="Type or paste a test email" className={cn(inputClass, 'h-auto w-full py-2')} />
          <p className={warningNoteClass}>This text goes to every provider ticked above. Leave out real customer details.</p>
        </div>
      ) : thread && (
        <details>
          <summary className="cursor-pointer text-sm font-medium text-primary hover:underline">Show the test email</summary>
          <div className="mt-2 space-y-3 rounded-md bg-muted/50 p-3 text-xs">
            {thread.messages.map((m, i) => <p key={i} className="whitespace-pre-wrap"><strong>{m.from}</strong>{`\n${m.text}`}</p>)}
          </div>
        </details>
      )}
      {list.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2" aria-live="polite">
          {list.map(([id, answer]) => (
            <div key={id} data-testid={`ai-answer-${id}`} className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-foreground">{PROVIDERS[id].name}</span>
                {answer !== 'waiting' && answer.ok && <Button type="button" size="xs" variant="ghost" onClick={() => onMain(id)}>Make main</Button>}
              </div>
              {answer === 'waiting' ? <span className="inline-flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Waiting for an answer</span> : (
                <>
                  <p className="text-xs text-muted-foreground">
                    {[
                      answer.model,
                      answer.ms !== undefined && `${(answer.ms / 1000).toFixed(1)} s${quickest === id ? ' (fastest)' : ''}`,
                      answer.inputTokens !== undefined && `${money(answer.cost)}${cheapest === id ? ' (cheapest)' : ''}`,
                    ].filter(Boolean).join(' · ')}
                  </p>
                  {answer.ok
                    ? <p className="whitespace-pre-wrap text-sm text-foreground">{answer.text ?? (answer.meeting
                      ? `${answer.meeting.title}\n${answer.meeting.start.replace('T', ' ')} (${answer.meeting.timeZone}), ${answer.meeting.durationMinutes} minutes\n${answer.meeting.location}`
                      : 'No meeting found.')}</p>
                    : <p className="text-sm text-destructive">{WHY[answer.code ?? 'failed'] ?? WHY.failed} {answer.detail}</p>}
                </>
              )}
            </div>
          ))}
        </div>
      )}
      <p className={noteClass}>Costs are list prices read on {CATALOG_CHECKED}. The provider&apos;s bill is what counts.</p>
    </div>
  );
}
