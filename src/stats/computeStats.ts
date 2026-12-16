import type { Message } from '../parser/types';
import type { Coverage } from '../parser/coverage';
import { emojis, isGoodMorning, isLaugh, words } from './text';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Definitions from the brief. */
export const CONVO_GAP = 4 * HOUR; // a message after 4h+ of silence starts a conversation
export const REPLY_WINDOW = 30 * MIN; // different member within 30 min = reply
export const LAUGH_WINDOW = 2 * MIN; // laugh within 2 min credits the joke
export const BURST_GAP = 10 * MIN; // messages in a row by one member, each within 10 min
const MIN_REPLIES_FOR_MEDIAN = 15;
/** Reply king also needs at least this share of the group's replies, so a near-silent member can't win on a handful. */
const MIN_REPLY_SHARE = 0.05;
/** Laughs a member must cause to be the comedian (slide and award use the same bar). */
export const COMEDIAN_MIN = 5;
/** Good-mornings needed for the Good Morning Champion slide and award: 4 in a year isn't a champion. */
export const GM_MIN = 8;
/**
 * "Silent" means sending less than this fraction of an equal share of the chat: under 6.25% in a group of
 * 8 (half of 12.5%). The quietest three who qualify make the slide; if nobody is that quiet, there is no slide.
 */
export const SILENT_SHARE = 0.5;

export interface Count {
  name: string;
  count: number;
}

export interface Stats {
  year: number;
  /** "Aug–Dec 2026" when the export is cut off, else null. */
  coverageLabel: string | null;
  /** Use "in these months" instead of "this year". */
  partialPeriod: boolean;
  likelyCapped: boolean;
  periodDays: number;

  total: number;
  activeDays: number;
  busiestDay: { date: string; count: number };

  /** All members with ≥1 message in the period, most first. */
  members: (Count & { share: number })[];
  silent: Count[];

  gm: { champion: Count | null; earlyImages: Count | null };
  night: { owl: Count | null; hours: number[]; busiestHour: number };
  media: {
    total: number;
    /** False on Android "<Media omitted>" exports: types unknown. */
    typed: boolean;
    top: Count | null;
    images: Count | null;
    stickers: Count | null;
    voice: Count | null;
    gifs: Count | null;
  };
  comedian: (Count & { topFan: Count | null }) | null;
  starter: Count | null;
  replyKing: { name: string; medianSec: number; replies: number } | null;
  words: { word: string; count: number }[];
  emoji: { emoji: string; count: number } | null;
  deleted: Count | null;
  burst: { name: string; count: number; date: string } | null;

  /** Report card: award names per member. */
  awards: Record<string, string[]>;
}

const dayKey = (ts: number) => new Date(ts).toISOString().slice(0, 10);
const hourOf = (ts: number) => new Date(ts).getUTCHours();

function top(map: Map<string, number>, min = 1): Count | null {
  let best: Count | null = null;
  for (const [name, count] of map) {
    if (count >= min && (!best || count > best.count)) best = { name, count };
  }
  return best;
}
const inc = (m: Map<string, number>, k: string, by = 1) => m.set(k, (m.get(k) ?? 0) + by);

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export function computeStats(cov: Coverage): Stats {
  const msgs: Message[] = cov.yearMessages;
  const year = cov.year;

  // Period length: whole year unless the export starts late or the group is new.
  const partialPeriod = cov.partial || cov.createdThisYear;
  const periodDays =
    partialPeriod && cov.firstTs !== null && cov.lastTs !== null
      ? Math.round((Date.parse(dayKey(cov.lastTs)) - Date.parse(dayKey(cov.firstTs))) / DAY) + 1
      : 365;

  const perMember = new Map<string, number>();
  const perDay = new Map<string, number>();
  const hours = new Array<number>(24).fill(0);
  const gm = new Map<string, number>();
  const earlyImg = new Map<string, number>();
  const night = new Map<string, number>();
  const media = new Map<string, number>();
  const images = new Map<string, number>();
  const stickers = new Map<string, number>();
  const voice = new Map<string, number>();
  const gifs = new Map<string, number>();
  const deleted = new Map<string, number>();
  const starts = new Map<string, number>();
  const replyTimes = new Map<string, number[]>();
  const laughsCaused = new Map<string, number>();
  const fans = new Map<string, Map<string, number>>();
  const wordCounts = new Map<string, number>();
  // Members calling each other by name would crowd out the group's actual words.
  const nameWords = new Set<string>();
  for (const m of msgs) for (const w of m.author.toLowerCase().split(/[^\p{L}]+/u)) if (w.length >= 3) nameWords.add(w);
  const emojiCounts = new Map<string, number>();
  let mediaTotal = 0;
  let typed = false;

  let burst: Stats['burst'] = null;
  let runName = '';
  let runLen = 0;
  let runStart = 0;

  // Last non-laugh text message, for crediting laughs.
  let lastJoke: Message | null = null;

  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i]!;
    const prev = i > 0 ? msgs[i - 1]! : null;
    const h = hourOf(m.ts);
    inc(perMember, m.author);
    inc(perDay, dayKey(m.ts));
    hours[h]!++;
    if (h < 4) inc(night, m.author);

    // Conversation starts and replies.
    if (!prev || m.ts - prev.ts >= CONVO_GAP) inc(starts, m.author);
    else if (prev.author !== m.author && m.ts - prev.ts <= REPLY_WINDOW) {
      const arr = replyTimes.get(m.author) ?? [];
      arr.push((m.ts - prev.ts) / 1000);
      replyTimes.set(m.author, arr);
    }

    // Bursts: same author in a row, each within BURST_GAP.
    if (prev && prev.author === m.author && m.ts - prev.ts <= BURST_GAP) runLen++;
    else {
      runName = m.author;
      runLen = 1;
      runStart = m.ts;
    }
    if (!burst || runLen > burst.count) burst = { name: runName, count: runLen, date: dayKey(runStart) };

    if (m.kind === 'deleted') {
      inc(deleted, m.author);
      continue;
    }
    if (m.kind === 'media') {
      mediaTotal++;
      inc(media, m.author);
      const t = m.mediaType;
      if (t && t !== 'unknown') typed = true;
      if (t === 'image') {
        inc(images, m.author);
        if (h >= 4 && h < 9) inc(earlyImg, m.author);
      } else if (t === 'sticker') inc(stickers, m.author);
      else if (t === 'audio') inc(voice, m.author);
      else if (t === 'gif') inc(gifs, m.author);
      continue;
    }

    // Text.
    const text = m.text;
    if (isLaugh(text)) {
      if (lastJoke && lastJoke.author !== m.author && m.ts - lastJoke.ts <= LAUGH_WINDOW) {
        inc(laughsCaused, lastJoke.author);
        const f = fans.get(lastJoke.author) ?? new Map<string, number>();
        inc(f, m.author);
        fans.set(lastJoke.author, f);
      }
      for (const e of emojis(text)) inc(emojiCounts, e);
      continue; // a laugh isn't a joke, and "hahaha" isn't one of the group's words
    }
    lastJoke = m;
    if (isGoodMorning(text)) inc(gm, m.author);
    for (const w of words(text)) if (!nameWords.has(w)) inc(wordCounts, w);
    for (const e of emojis(text)) inc(emojiCounts, e);
  }

  // Busiest day.
  let busiestDay = { date: '', count: 0 };
  for (const [date, count] of perDay) if (count > busiestDay.count) busiestDay = { date, count };

  const total = msgs.length;
  const members = [...perMember]
    .map(([name, count]) => ({ name, count, share: count / total }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  // Silent ones: the quietest 3 of those who really are quiet, only when the group is big enough for it to be a joke.
  const quiet = members.length >= 5 ? members.filter((m) => m.share < SILENT_SHARE / members.length) : [];
  const silent = quiet.slice(-3).reverse().map(({ name, count }) => ({ name, count }));

  // Reply king: fastest median among members with enough replies. Exports are usually to the minute,
  // so medians tie a lot: break ties by the share of replies sent within the same minute, then by volume.
  let replyKing: Stats['replyKing'] = null;
  let kingFast = 0;
  const allReplies = [...replyTimes.values()].reduce((a, t) => a + t.length, 0);
  const minReplies = Math.max(MIN_REPLIES_FOR_MEDIAN, Math.ceil(allReplies * MIN_REPLY_SHARE));
  for (const [name, times] of replyTimes) {
    if (times.length < minReplies) continue;
    const med = Math.round(median(times));
    const fast = times.filter((t) => t < 60).length / times.length;
    const better =
      !replyKing ||
      med < replyKing.medianSec ||
      (med === replyKing.medianSec && (fast > kingFast || (fast === kingFast && times.length > replyKing.replies)));
    if (better) {
      replyKing = { name, medianSec: med, replies: times.length };
      kingFast = fast;
    }
  }

  const comedianTop = top(laughsCaused, COMEDIAN_MIN);
  const comedian = comedianTop ? { ...comedianTop, topFan: top(fans.get(comedianTop.name) ?? new Map()) } : null;

  const topWords = [...wordCounts].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([word, count]) => ({ word, count }));
  const topEmoji = [...emojiCounts].sort((a, b) => b[1] - a[1])[0];

  const busiestHour = hours.indexOf(Math.max(...hours));

  const stats: Stats = {
    year,
    coverageLabel: cov.label,
    partialPeriod,
    likelyCapped: cov.likelyCapped,
    periodDays,
    total,
    activeDays: perDay.size,
    busiestDay,
    members,
    silent,
    gm: { champion: top(gm, GM_MIN), earlyImages: top(earlyImg, 3) },
    night: { owl: top(night, 5), hours, busiestHour },
    media: {
      total: mediaTotal,
      typed,
      top: top(media, 3),
      images: top(images, 3),
      stickers: top(stickers, 3),
      voice: top(voice, 3),
      gifs: top(gifs, 3),
    },
    comedian,
    starter: top(starts, 3),
    replyKing,
    words: topWords,
    emoji: topEmoji ? { emoji: topEmoji[0], count: topEmoji[1] } : null,
    deleted: top(deleted, 2),
    burst: burst && burst.count >= 5 ? burst : null,
    awards: {},
  };
  stats.awards = buildAwards(stats);
  return stats;
}

/** One line per award, in report-card order. */
export const AWARD_NAMES = {
  carrier: 'Chat Carrier',
  gm: 'Good Morning Champion',
  owl: 'Night Owl',
  media: 'Media Machine',
  comedian: 'Group Comedian',
  starter: 'Conversation Starter',
  reply: 'Reply King',
  deleted: 'Delete Button Expert',
  burst: 'Double Texter',
  silent: 'Silent Observer',
} as const;

function buildAwards(s: Stats): Record<string, string[]> {
  const a: Record<string, string[]> = {};
  const give = (name: string | undefined, award: string) => {
    if (!name) return;
    (a[name] ??= []).push(award);
  };
  give(s.members[0]?.name, AWARD_NAMES.carrier);
  give(s.gm.champion?.name, AWARD_NAMES.gm);
  give(s.night.owl?.name, AWARD_NAMES.owl);
  give(s.media.top?.name, AWARD_NAMES.media);
  give(s.comedian?.name, AWARD_NAMES.comedian);
  give(s.starter?.name, AWARD_NAMES.starter);
  give(s.replyKing?.name, AWARD_NAMES.reply);
  give(s.deleted?.name, AWARD_NAMES.deleted);
  give(s.burst?.name, AWARD_NAMES.burst);
  give(s.silent[0]?.name, AWARD_NAMES.silent);
  return a;
}
