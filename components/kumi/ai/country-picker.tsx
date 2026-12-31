'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Plus, X } from '@/components/icons';
import { Badge } from '@/components/admin/badge';
import { inputClass, noteClass } from '@/components/admin/config-items';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { HOME, REGIONS, byName, countryName, findCountries, unlisted } from './countries';

function Flag({ code }: { code: string }) {
  return <img src={`/branding/kumi/flags/${code.toLowerCase()}.svg`} alt="" width={20} height={15} loading="lazy" className="h-[15px] w-5 shrink-0 rounded-sm border border-border object-cover" />;
}

function Options({ codes, value, onToggle }: { codes: readonly string[]; value: readonly string[]; onToggle: (code: string, on: boolean) => void }) {
  return (
    <div className="grid grid-cols-1 gap-x-3 pb-2 min-[420px]:grid-cols-2 lg:grid-cols-3">
      {codes.map((code) => (
        <label key={code} className="flex min-h-9 cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm text-foreground hover:bg-accent">
          <input type="checkbox" checked={value.includes(code)} onChange={(e) => onToggle(code, e.target.checked)} />
          <Flag code={code} />
          <span>{countryName(code)}</span>
        </label>
      ))}
    </div>
  );
}

interface PanelProps {
  id: string;
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  onDone: () => void;
  /** The provider's own list: what "Back to the suggested list" returns to, and what a warning is about. */
  suggested?: { codes: readonly string[]; by: string };
}

function Panel({ id, label, value, onChange, onDone, suggested }: PanelProps) {
  const [text, setText] = useState('');
  /** Open regions, each with its order as it was opened: a tick must not move the row under the pointer. */
  const [open, setOpen] = useState<Record<string, string[]>>({});
  const [added, setAdded] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const searchId = useId();
  useEffect(() => search.current?.focus(), []);

  const toggle = (code: string, on: boolean) => {
    onChange(on ? [...value.filter((c) => c !== code), code] : value.filter((c) => c !== code));
    setAdded(on ? code : null);
  };
  const toggleRegion = (region: string, codes: readonly string[]) => setOpen(({ [region]: was, ...rest }) => (
    was ? rest : { ...rest, [region]: [...codes.filter((c) => value.includes(c)), ...codes.filter((c) => !value.includes(c))] }
  ));
  const found = text.trim() ? findCountries(text) : null;
  const [others] = useState(() => unlisted(value));

  return (
    <div id={id} role="group" aria-label={label} className="mt-3 rounded-lg border border-border p-3">
      <label htmlFor={searchId} className={noteClass}>Find a country</label>
      <input
        ref={search}
        id={searchId}
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); if (text) setText(''); else onDone(); } }}
        placeholder="Type a name, such as Thailand"
        autoComplete="off"
        spellCheck={false}
        className={cn(inputClass, 'mt-1 mb-2 w-full')}
      />
      {found ? (
        found.length > 0 ? <Options codes={found} value={value} onToggle={toggle} /> : <p className={noteClass}>No country with that name.</p>
      ) : (
        <>
          <p className="px-1 text-sm font-medium text-foreground">Your countries</p>
          <Options codes={HOME} value={value} onToggle={toggle} />
          {REGIONS.map(([region, codes]) => {
            const chosen = codes.filter((c) => value.includes(c)).length;
            return (
              <div key={region} className="border-t border-border">
                <button type="button" aria-expanded={Boolean(open[region])} onClick={() => toggleRegion(region, codes)} className="flex min-h-10 w-full items-center justify-between gap-2 rounded px-1 text-start text-sm font-medium text-foreground hover:bg-accent">
                  <span>{region}</span>
                  <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                    {chosen > 0 && `${chosen} chosen`}
                    {open[region] ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </span>
                </button>
                {open[region] && <Options codes={open[region]} value={value} onToggle={toggle} />}
              </div>
            );
          })}
          {others.length > 0 && (
            <div className="border-t border-border pt-2">
              <p className="px-1 text-sm font-medium text-foreground">Other codes</p>
              <Options codes={others} value={value} onToggle={toggle} />
            </div>
          )}
        </>
      )}
      <p role="status" className="text-sm text-amber-700 dark:text-amber-400">
        {suggested && added && !suggested.codes.includes(added) && `${countryName(added)} is not in the suggested list. ${suggested.by} may not allow it, so check their rules first.`}
      </p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => { onChange(suggested ? [...suggested.codes] : []); setAdded(null); }}>{suggested ? 'Back to the suggested list' : 'Clear'}</Button>
        <Button type="button" size="sm" onClick={onDone}>Done</Button>
      </div>
    </div>
  );
}

/** Opens and closes a panel, and puts the focus back on its button. */
function usePanel() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  return { open, button, id, toggle: () => setOpen(!open), close: () => { setOpen(false); button.current?.focus(); } };
}

/** Where a provider may be used: our own countries in words, the rest as a number. */
export function ProviderCountries({ name, by, value, suggested, onChange }: { name: string; by: string; value: string[]; suggested: readonly string[]; onChange: (value: string[]) => void }) {
  const { open, button, id, toggle, close } = usePanel();
  const rest = value.filter((code) => !(HOME as readonly string[]).includes(code)).length;
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 space-y-2">
          <p className="text-sm font-medium text-foreground">Countries it may be used from</p>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {HOME.map((code) => (value.includes(code)
              ? <Badge key={code} tone="success" icon={<Check className="h-3 w-3" />}>{countryName(code)}</Badge>
              : <Badge key={code} tone="danger" icon={<X className="h-3 w-3" />}>{countryName(code)}: not allowed</Badge>))}
            <span>{rest === 0 ? 'no other countries' : `and ${rest} other ${rest === 1 ? 'country' : 'countries'}`}</span>
          </div>
        </div>
        <Button ref={button} type="button" size="sm" variant="outline" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={`${open ? 'Close' : 'Change'} the countries for ${name}`} onClick={toggle}>{open ? 'Close' : 'Change'}</Button>
      </div>
      {open && <Panel id={id} label={`${name}: countries`} value={value} onChange={onChange} onDone={close} suggested={{ codes: suggested, by }} />}
    </div>
  );
}

/** A company's own countries, one by one. */
export function CompanyCountries({ name, legend = 'Countries it is registered in, run from or mostly owned from', value, onChange }: { name: string; legend?: string; value: string[]; onChange: (value: string[]) => void }) {
  const { open, button, id, toggle, close } = usePanel();
  return (
    <div className="space-y-2 text-sm">
      <p className="text-foreground">{legend}</p>
      <div className="flex flex-wrap items-center gap-2">
        {[...value].sort(byName).map((code) => (
          <span key={code} className="inline-flex items-center gap-1.5 rounded-md bg-muted py-1 ps-2 pe-1 text-foreground">
            <Flag code={code} />{countryName(code)}
            <button type="button" aria-label={`Remove ${countryName(code)}`} onClick={() => { onChange(value.filter((c) => c !== code)); button.current?.focus(); }} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
          </span>
        ))}
        <Button ref={button} type="button" size="sm" variant="outline" className="gap-1.5" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={`Add a country for ${name}`} onClick={toggle}><Plus className="h-4 w-4" />Add a country</Button>
      </div>
      {open && <Panel id={id} label={`${name}: countries`} value={value} onChange={onChange} onDone={close} />}
    </div>
  );
}
