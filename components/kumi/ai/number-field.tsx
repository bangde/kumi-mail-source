'use client';

import { inputClass } from '@/components/admin/config-items';
import { cn } from '@/lib/cn';

/** A whole number from 0. With `onEmpty` it may be left empty, which shows `empty`. */
export function NumberField({ label, value, empty, onChange, onEmpty }: {
  label: string;
  value: number | undefined;
  empty?: string;
  onChange: (value: number) => void;
  onEmpty?: () => void;
}) {
  return (
    <input
      type="number"
      min={0}
      max={100000}
      value={value ?? ''}
      placeholder={empty}
      aria-label={label}
      onFocus={(e) => e.target.select()}
      onChange={(e) => (e.target.value === '' && onEmpty ? onEmpty() : onChange(Math.max(0, Math.floor(Number(e.target.value) || 0))))}
      className={cn(inputClass, 'w-24')}
    />
  );
}
