import * as React from 'react';
import { FLOWERS, LOOKS, PLACES, placeOfZone, type Look, type Place, type Wear } from './janet-looks';

// Janet's portrait, as in KCC's src/ui/janet-face.tsx. The flower of the place is a pin on her top.
export function Face({ look, place, wear, size = 36 }: { look: Look; place: Place; wear: Wear; size?: number }) {
  const o: { skin: string; neck: string; hair: string; back: string; front: string; extra?: string; tint?: string } = LOOKS[look], f = wear === 'no' ? undefined : FLOWERS[place], top = wear === 'top' || look === 'hj';
  return <svg className="shrink-0" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#f6e3dc" /><path d={o.back} fill={o.hair} /><path d="M9 64c2-11 11-16 23-16s21 5 23 16z" fill="#ba2a2a" /><rect x="28" y="38" width="8" height="11" rx="3" fill={o.neck} /><ellipse cx="32" cy="30" rx="11" ry="12.5" fill={o.skin} /><path d={o.front} fill={o.hair} />
    <g fill="#2a1d18"><circle cx="27.5" cy="31" r="1.4" /><circle cx="36.5" cy="31" r="1.4" /></g><g fill="#f0a493" opacity=".55"><circle cx="25" cy="35" r="2.2" /><circle cx="39" cy="35" r="2.2" /></g><path d="M28.5 36.5q3.5 3 7 0" stroke="#9b4a3a" strokeWidth="1.6" fill="none" strokeLinecap="round" /><path d="M24 49l8 6 8-6" stroke="#fff" strokeWidth="2" fill="none" strokeLinejoin="round" />{o.extra && <path d={o.extra} fill={o.tint} />}
    {f && <g transform={top ? 'translate(22.5 57) scale(.82)' : 'translate(43 22.5)'}>{top && <circle r="6.4" fill={f.disc} />}<path d={f.petals} fill={f.color} stroke={top ? 'none' : 'rgb(15 23 42 / .25)'} strokeWidth=".4" /><circle r="1.3" fill={f.heart} /></g>}</svg>;
}

/** Janet as people in this time zone know her from KCC. */
export function Janet({ zone, size = 36 }: { zone: string; size?: number }) {
  const place = placeOfZone(zone);
  return <Face look={PLACES[place][1]} place={place} wear="top" size={size} />;
}
