import type { Message } from './types';

export const TARGET_YEAR = 2026;
export const MIN_MESSAGES = 300;
/** Android exports stop at roughly the most recent 40,000 messages. */
export const ANDROID_CAP_RANGE: [number, number] = [39_000, 40_000];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface Coverage {
  year: number;
  /** Messages (text, media, deleted) in `year`. */
  yearMessages: Message[];
  firstTs: number | null;
  lastTs: number | null;
  /** First message of the year is after Jan 7 (and the group wasn't created this year) → the export is cut off. */
  partial: boolean;
  /** Group was created this year: stats are "since <month>", not "this year". */
  createdThisYear: boolean;
  /** e.g. "Aug–Dec 2026", or null when the export covers the whole year. */
  label: string | null;
  /** Fewer than MIN_MESSAGES in the year → "not enough chat" screen. */
  tooFew: boolean;
  /** File has 39k–40k messages: probably hit Android's export cap. */
  likelyCapped: boolean;
}

/** Filters to `year` and works out how much of it the export covers. Assumes messages are in time order. */
export function computeCoverage(all: Message[], year = TARGET_YEAR, createdTs: number | null = null): Coverage {
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  const yearMessages = all.filter((m) => m.ts >= start && m.ts < end);
  const firstTs = yearMessages[0]?.ts ?? null;
  const lastTs = yearMessages[yearMessages.length - 1]?.ts ?? null;
  // A group created this year starts late because it's new, not because the export was cut off.
  const createdThisYear = createdTs !== null && createdTs >= start;
  const partial = !createdThisYear && firstTs !== null && firstTs >= Date.UTC(year, 0, 8);
  let label: string | null = null;
  if (partial && firstTs !== null && lastTs !== null) {
    const a = MONTHS[new Date(firstTs).getUTCMonth()];
    const b = MONTHS[new Date(lastTs).getUTCMonth()];
    label = a === b ? `${a} ${year}` : `${a}–${b} ${year}`;
  }
  const n = all.length;
  return {
    year,
    yearMessages,
    firstTs,
    lastTs,
    partial,
    createdThisYear,
    label,
    tooFew: yearMessages.length < MIN_MESSAGES,
    likelyCapped: n >= ANDROID_CAP_RANGE[0] && n <= ANDROID_CAP_RANGE[1],
  };
}
