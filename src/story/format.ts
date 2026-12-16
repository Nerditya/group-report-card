import { LOCALE } from '../region';
import { displayName } from '../parser/phone';

const nf = new Intl.NumberFormat(LOCALE);
export const num = (n: number) => nf.format(n);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-11-14" → "14 Nov" */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1]}`;
}

/** 22 → "10 PM" */
export function hourLabel(h: number): string {
  const ampm = h < 12 ? 'AM' : 'PM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh} ${ampm}`;
}

/** 60 → "1 min", 45 → "45 sec" */
export function duration(sec: number): string {
  if (sec < 60) return 'under a minute';
  const m = Math.round(sec / 60);
  return `${m} min`;
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;

/** First word of a name, for tight spots. Phone numbers stay masked. */
export function firstName(name: string): string {
  const d = displayName(name);
  if (d.startsWith('+') || d.startsWith('•') || d === 'Mystery member') return d;
  return cap(d.split(/\s+/)[0] ?? d);
}

/** "rahul" → "Rahul" (names are shown as people saved them, but lowercase looks like a typo on a card). */
const cap = (w: string) => w.charAt(0).toLocaleUpperCase() + w.slice(1);

function initials(name: string): string {
  const d = displayName(name);
  if (d === 'Mystery member') return '?';
  if (d.startsWith('+') || d.startsWith('•')) return '#' + d.slice(-2);
  return d
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => [...w][0]?.toUpperCase() ?? '')
    .join('');
}

export type NameFn = (name: string, short?: boolean) => string;

/**
 * Short name that stays unique in the group: "Neha Kapoor" and "Neha 2" become "Neha K." and
 * "Neha 2" rather than two "Neha".
 */
function uniqueShort(name: string, clash: boolean): string {
  const first = firstName(name);
  if (!clash) return first;
  const second = displayName(name).split(/\s+/)[1];
  if (!second) return first;
  return /^\p{L}{3,}/u.test(second) ? `${first} ${cap([...second][0]!)}.` : `${first} ${second}`;
}

/** Returns the name formatter used on every card ("Hide names" swaps in initials). Pass the members to keep short names unique. */
export function makeNameFn(hide: boolean, members: string[] = []): NameFn {
  const seen = new Map<string, number>();
  for (const m of members) seen.set(firstName(m), (seen.get(firstName(m)) ?? 0) + 1);
  return (name, short) =>
    hide ? initials(name) : short ? uniqueShort(name, (seen.get(firstName(name)) ?? 0) > 1) : displayName(name).split(' ').map(cap).join(' ');
}
