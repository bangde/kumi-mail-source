'use client';

import { useState } from 'react';
import { inputClass } from '@/components/admin/config-items';
import { cn } from '@/lib/cn';

const split = (text: string) => text.split(/[\s,;]+/).filter(Boolean);

/** A list typed as "*@acme.com, ann@other.com". What is being typed stays as typed; the list follows it. */
export function ListInput({ value, onChange, ariaLabel, placeholder, className }: {
  value: string[];
  onChange: (value: string[]) => void;
  ariaLabel: string;
  placeholder?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      value={draft ?? value.join(', ')}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
        onChange(split(text));
      }}
      onBlur={() => setDraft(null)}
      aria-label={ariaLabel}
      placeholder={placeholder}
      autoComplete="off"
      spellCheck={false}
      className={cn(inputClass, className)}
    />
  );
}
