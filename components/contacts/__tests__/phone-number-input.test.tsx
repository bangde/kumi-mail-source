import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as phone from '@/lib/contacts/phone-number';
import { PhoneNumberInput } from '../phone-number-input';

// jsdom has no layout to scroll.
Element.prototype.scrollIntoView ??= () => {};

const changed = vi.fn();
function Field({ start }: { start: string }) {
  const [value, setValue] = useState(start);
  return <PhoneNumberInput aria-label="phone" value={value} onChange={(n) => { changed(n); setValue(n); }} />;
}
const field = () => screen.getByLabelText<HTMLInputElement>('phone');
const picker = () => screen.getByRole('button');
function pick(search: string) {
  fireEvent.click(picker());
  fireEvent.change(screen.getByRole('combobox'), { target: { value: search } });
  fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
}

afterEach(() => { changed.mockReset(); vi.restoreAllMocks(); });

describe('PhoneNumberInput', () => {
  it('leaves a saved number without a code alone, also where the country is known', () => {
    vi.spyOn(phone, 'countryOfTimeZone').mockReturnValue('TH');
    render(<Field start="081 234 5678" />);
    expect(picker()).toHaveTextContent('code');
    fireEvent.focus(field());
    fireEvent.blur(field());
    expect(changed).not.toHaveBeenCalled();
    fireEvent.change(field(), { target: { value: '081 234 5679' } });
    fireEvent.blur(field());
    expect(changed).toHaveBeenLastCalledWith('081 234 5679');
  });

  it('gives it the picked code, and drops the 0 in front', () => {
    render(<Field start="081 234 5678" />);
    pick('thailand');
    expect(changed).toHaveBeenLastCalledWith('+66 81 234 5678');
    expect(picker()).toHaveTextContent('TH +66');
    expect(field().value).toBe('81 234 5678');
    fireEvent.click(picker());
    fireEvent.click(screen.getByRole('option', { name: 'none' }));
    expect(changed).toHaveBeenLastCalledWith('081 234 5678');
  });

  it('shows a saved code in the picker and changes nothing until something changes', () => {
    render(<Field start="+66812345678" />);
    expect(picker()).toHaveTextContent('TH +66');
    expect(field().value).toBe('812345678');
    fireEvent.blur(field());
    expect(changed).not.toHaveBeenCalled();
    // Changed and changed back: as it was stored.
    fireEvent.change(field(), { target: { value: '81234567' } });
    fireEvent.change(field(), { target: { value: '812345678' } });
    expect(changed).toHaveBeenLastCalledWith('+66812345678');
  });

  it('offers the country the computer is in for a new number, and saves nothing for an empty one', () => {
    vi.spyOn(phone, 'countryOfTimeZone').mockReturnValue('TH');
    render(<Field start="" />);
    expect(picker()).toHaveTextContent('TH +66');
    pick('852');
    expect(picker()).toHaveTextContent('HK +852');
    expect(changed).not.toHaveBeenCalled();
    fireEvent.change(field(), { target: { value: '66846594' } });
    expect(changed).toHaveBeenLastCalledWith('+852 6684 6594');
  });

  it('takes the country from a whole number pasted into the field', () => {
    vi.spyOn(phone, 'countryOfTimeZone').mockReturnValue('TH');
    render(<Field start="" />);
    fireEvent.change(field(), { target: { value: '+852 6684 6594' } });
    expect(picker()).toHaveTextContent('HK +852');
    expect(field().value).toBe('6684 6594');
    expect(changed).toHaveBeenLastCalledWith('+852 6684 6594');
  });
});
