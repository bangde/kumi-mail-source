'use client';

import { useState } from 'react';
import { Loader2 } from '@/components/icons';
import { inputClass, noteClass } from '@/components/admin/config-items';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { priceOf, type ModelInfo, type ProviderInfo } from '@/lib/kumi/assistant/catalog';

interface ModelFieldProps {
  info: ProviderInfo;
  value: string;
  /** What the provider's own list gave, once loaded. */
  loaded: readonly string[];
  loading: boolean;
  /** Why the list can't be loaded now; null when it can. */
  blocked: string | null;
  onChange: (model: string) => void;
  onLoad: () => void;
}

const money = (price: { input: number; output: number }) => `$${price.input} in, $${price.output} out`;

/** Said before the day only; afterwards the menu shows the new price. */
function priceChange(model: ModelInfo | undefined): string | null {
  if (!model?.change || priceOf(model) === model.change) return null;
  const day = new Date(model.change.on).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return `From ${day}: ${money(model.change)}.`;
}

const TYPE = '\u0000type';

/**
 * A real menu, not a text field with suggestions: a browser only shows the
 * suggestions that match what is already in the field, so a loaded list
 * looked empty. A name that isn't in the menu can still be typed.
 */
export function ModelField({ info, value, loaded, loading, blocked, onChange, onLoad }: ModelFieldProps) {
  const known = new Set(info.models.map((m) => m.id));
  const others = loaded.filter((m) => !known.has(m));
  const hasMenu = known.size + others.length > 0;
  const [typing, setTyping] = useState(false);
  const change = priceChange(info.models.find((m) => m.id === value));
  const label = `${info.name} model`;
  const width = 'w-full min-w-0 sm:w-80';

  return (
    <div className="flex w-full flex-col gap-1.5 sm:w-auto">
      <div className="flex flex-wrap items-center gap-2">
        {typing || !hasMenu ? (
          <input value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} autoComplete="off" spellCheck={false} className={cn(inputClass, width)} />
        ) : (
          <select value={value} onChange={(e) => (e.target.value === TYPE ? setTyping(true) : onChange(e.target.value))} aria-label={label} className={cn(inputClass, width, 'cursor-pointer pe-8')}>
            {!known.has(value) && !others.includes(value) && <option value={value}>{value || 'Choose a model'}</option>}
            {info.models.length > 0 && (
              <optgroup label="Suggested (US dollars per million tokens)">
                {info.models.map((m) => <option key={m.id} value={m.id}>{`${m.id} · ${money(priceOf(m))}`}</option>)}
              </optgroup>
            )}
            {others.length > 0 && (
              <optgroup label="Others your key can use">
                {others.map((m) => <option key={m} value={m}>{m}</option>)}
              </optgroup>
            )}
            <option value={TYPE}>Type another name…</option>
          </select>
        )}
        {typing && hasMenu && <Button type="button" size="sm" variant="ghost" onClick={() => setTyping(false)}>Back to the list</Button>}
        {!info.noList && (
          <Button type="button" size="sm" variant="outline" disabled={blocked !== null || loading} onClick={onLoad}>
            {loading && <Loader2 className="me-2 h-4 w-4 animate-spin" />}Load list
          </Button>
        )}
      </div>
      {change && <p className={noteClass}>{change}</p>}
      {(info.noList || blocked) && <p className={noteClass}>{info.noList ? `${info.company} gives no list to load.` : blocked}</p>}
    </div>
  );
}
