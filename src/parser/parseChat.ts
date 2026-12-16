import type { DateOrder, MediaType, Member, Message, ParseOptions, ParseResult } from './types';
import { isPhoneName } from './phone';

/* ------------------------------------------------------------------ *
 * Invisible characters
 * ------------------------------------------------------------------ */

const LRM = '‎';
// LRM, RLM, BOM, bidi embeddings (U+202A–202E) and isolates (U+2066–2069).
// ZWJ/ZWNJ (U+200C/U+200D) are kept on purpose: emoji sequences and Devanagari need them.
const INVISIBLE_RE = /[‎‏﻿‪-‮⁦-⁩]/g;
// No-break space, narrow no-break space (before AM/PM on iOS/Android), thin space.
const ODD_SPACE_RE = /[   ]/g;

export function cleanInvisible(s: string): string {
  return s.replace(INVISIBLE_RE, '').replace(ODD_SPACE_RE, ' ');
}

/* ------------------------------------------------------------------ *
 * Line headers
 * ------------------------------------------------------------------ */

// d/m/y (or m/d/y), then time with optional seconds and optional am/pm ("pm", "PM", "p.m.", "p. m.").
const DATE = String.raw`(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4}),?\s+`;
const TIME = String.raw`(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s*([ap])\.?\s?m\.?)?`;
// LRM is still present when headers are matched (we need it to spot iPhone system lines), so allow it.
const IPHONE_RE = new RegExp(String.raw`^‎?\[${DATE}${TIME}\]\s?(.*)$`, 'i');
const ANDROID_RE = new RegExp(String.raw`^‎?${DATE}${TIME}\s[-–]\s(.*)$`, 'i');

interface RawEntry {
  a: number; // first date field
  b: number; // second date field
  y: number;
  h: number;
  min: number;
  ampm: string | undefined;
  rest: string; // everything after the header, LRM still in place
}

function matchHeader(line: string): { entry: RawEntry; format: 'android' | 'iphone' } | null {
  let m = IPHONE_RE.exec(line);
  let format: 'android' | 'iphone' = 'iphone';
  if (!m) {
    m = ANDROID_RE.exec(line);
    format = 'android';
  }
  if (!m) return null;
  const [, a, b, y, h, min, , ampm, rest] = m;
  let year = Number(y);
  if (year < 100) year += 2000;
  return {
    format,
    entry: {
      a: Number(a),
      b: Number(b),
      y: year,
      h: Number(h),
      min: Number(min),
      ampm: ampm?.toLowerCase(),
      rest: rest ?? '',
    },
  };
}

/* ------------------------------------------------------------------ *
 * System lines, media and deleted placeholders
 * ------------------------------------------------------------------ */

// Phrases that mark a system line. Checked against the part of the line *before* the first ": "
// (so "Rahul: I added you" is a message but "Rahul added Priya" is not), and, for iPhone,
// against a body that started with an LRM ("Family: ‎Rahul added Priya").
const SYSTEM_PHRASES: RegExp[] = [
  /messages and calls are end-to-end encrypted/i,
  /messages to this group are now secured/i,
  /\bcreated (the )?group\b/i,
  /\bcreated this group\b/i,
  /\badded\b/i,
  /\bwere added\b/i,
  /\bleft$/i,
  /\bremoved\b/i,
  /\bjoined using this group'?s invite link/i,
  /\bjoined from the community\b/i,
  /\bchanged (the|this) group'?s? (description|icon|name|settings)/i,
  /\bchanged the subject\b/i,
  /\bchanged the group (description|name|icon|settings)/i,
  /\bdeleted (this|the) group'?s? (icon|description)/i,
  /\bchanged (their|his|her) phone number\b/i,
  /\bchanged to \+?\d/i,
  /\b(is|are|'re) now an admin\b/i,
  /\bno longer an admin\b/i,
  /\bturned (on|off) disappearing messages\b/i,
  /\bpinned a message\b/i,
  /\bsecurity code\b.*\bchanged\b/i,
];

// Call lines. Anchored so "Video call kal karte hain" stays a message:
// "Missed voice call", "Missed video call, 9 min • 4 joined", "Video call, 1 hr • 12 joined".
const CALL_RE = /^(missed )?(group )?(voice|video) call(\.|, .*)?$/i;

// Bodies that are system lines even with an author ("Rahul: Missed voice call").
const ALWAYS_SYSTEM_BODY: RegExp[] = [
  /^messages and calls are end-to-end encrypted/i,
  CALL_RE,
  /^your security code with .+ changed/i,
];

const CAPTIONED_RE = /\u200E(image|video|sticker|audio|gif|video note|contact card|document) omitted\s*$/i;
function captionedType(k: string): MediaType {
  const t = k.toLowerCase();
  if (t === 'contact card') return 'contact';
  if (t === 'video note') return 'video';
  return t as MediaType;
}

const DELETED_RE = /^(this message was deleted|you deleted this message)\.?$/i;
// iPhone, after an LRM: "‎Rahul deleted this message." (sender or an admin).
const NAMED_DELETED_RE = /^.{1,60} deleted this message\.?$/i;
const CREATED_RE = /\bcreated (the |this )?group\b/i;

/** iPhone marks people not in your contacts as "~ Name" (tilde + narrow space). Same person as "Name". */
function normalizeAuthor(name: string): string {
  const n = name.replace(/^~\s*/, '').trim();
  return n === '' ? name.trim() : n;
}
/** WhatsApp's built-in AI. It answers in groups, but it isn't a member. */
const BOT_AUTHORS = new Set(['Meta AI']);

const EDITED_SUFFIX_RE = /\s*<this message was edited>$/i;

const EXT_TYPES: Record<string, MediaType> = {
  jpg: 'image', jpeg: 'image', png: 'image', heic: 'image',
  mp4: 'video', mov: 'video', '3gp': 'video',
  webp: 'sticker',
  opus: 'audio', ogg: 'audio', m4a: 'audio', mp3: 'audio', aac: 'audio',
  gif: 'gif',
  pdf: 'document', doc: 'document', docx: 'document', xls: 'document', xlsx: 'document', ppt: 'document', pptx: 'document',
  vcf: 'contact',
};

function mediaFromExt(name: string): MediaType {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return EXT_TYPES[ext] ?? 'unknown';
}

export function detectMedia(body: string): MediaType | null {
  const t = body.trim();
  if (/^<media omitted>$/i.test(t)) return 'unknown';
  let m = /^(image|video|sticker|audio|gif|contact card|video note) omitted$/i.exec(t);
  if (m) {
    const k = m[1]!.toLowerCase();
    if (k === 'contact card') return 'contact';
    if (k === 'video note') return 'video';
    return k as MediaType;
  }
  if (/document omitted$/i.test(t)) return 'document'; // iPhone: "Report.pdf • 3 pages ‎document omitted"
  // Exports made *with* media.
  m = /^(.+?\.\w{2,4}) \(file attached\)/i.exec(t); // Android
  if (m) return mediaFromExt(m[1]!);
  m = /^<attached: (.+?)>$/i.exec(t); // iPhone
  if (m) return mediaFromExt(m[1]!);
  return null;
}

/* ------------------------------------------------------------------ *
 * Dates
 * ------------------------------------------------------------------ */

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function toTs(e: RawEntry, order: DateOrder): number | null {
  const day = order === 'DMY' ? e.a : e.b;
  const month = order === 'DMY' ? e.b : e.a;
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(e.y, month)) return null;
  let h = e.h;
  if (e.ampm) {
    if (h < 1 || h > 12) return null;
    if (e.ampm === 'a' && h === 12) h = 0;
    else if (e.ampm === 'p' && h < 12) h += 12;
  } else if (h > 23) return null;
  if (e.min > 59) return null;
  return Date.UTC(e.y, month - 1, day, h, e.min);
}

/** Decide d/m vs m/d from the data. Returns ambiguous only when nothing settles it. */
export function detectDateOrder(entries: RawEntry[]): { order: DateOrder; ambiguous: boolean; mixed: boolean } {
  let aOver12 = false;
  let bOver12 = false;
  for (const e of entries) {
    if (e.a > 12) aOver12 = true;
    if (e.b > 12) bOver12 = true;
    if (aOver12 && bOver12) break;
  }
  if (aOver12 && !bOver12) return { order: 'DMY', ambiguous: false, mixed: false };
  if (bOver12 && !aOver12) return { order: 'MDY', ambiguous: false, mixed: false };

  // Either both (broken/mixed file) or neither (every date has day ≤ 12).
  // Messages are in time order, so the right reading goes backwards least often.
  const score = (order: DateOrder) => {
    let bad = 0;
    let prev = -Infinity;
    for (const e of entries) {
      const ts = toTs(e, order);
      if (ts === null) { bad += 2; continue; }
      if (ts < prev - 60_000) bad++;
      prev = ts;
    }
    return bad;
  };
  const dmy = score('DMY');
  const mdy = score('MDY');
  const mixed = aOver12 && bOver12;
  if (dmy === mdy) return { order: 'DMY', ambiguous: true, mixed }; // Indian default, but ask
  return { order: dmy < mdy ? 'DMY' : 'MDY', ambiguous: false, mixed };
}

/* ------------------------------------------------------------------ *
 * parseChat
 * ------------------------------------------------------------------ */

interface Pending {
  entry: RawEntry;
  lines: string[]; // continuation lines (cleaned)
}

export function parseChat(input: string, opts: ParseOptions = {}): ParseResult {
  const warnings: string[] = [];
  // NBSP/NNBSP → space now (headers need it); LRM stays until we've looked at it.
  const text = input.replace(/^﻿/, '').replace(ODD_SPACE_RE, ' ');
  const lines = text.split(/\r\n|\r|\n/);

  // Pass 1: group lines into entries.
  const pending: Pending[] = [];
  let android = 0;
  let iphone = 0;
  let orphanLines = 0;
  for (const line of lines) {
    const hit = matchHeader(line);
    if (hit) {
      if (hit.format === 'android') android++;
      else iphone++;
      pending.push({ entry: hit.entry, lines: [] });
    } else if (pending.length > 0) {
      pending[pending.length - 1]!.lines.push(line); // cleaned in pass 2, after we've looked for LRM markers
    } else if (line.trim() !== '') {
      orphanLines++;
    }
  }
  if (orphanLines > 0) warnings.push(`Skipped ${orphanLines} line(s) before the first message.`);
  const format = android === 0 && iphone === 0 ? 'unknown' : android >= iphone ? 'android' : 'iphone';
  if (format === 'unknown') {
    warnings.push('No messages found. Is this a WhatsApp chat export (.txt)?');
  }

  // Date order.
  let dateOrder: DateOrder;
  let dateOrderAmbiguous = false;
  if (opts.dateOrder) {
    dateOrder = opts.dateOrder;
  } else {
    const d = detectDateOrder(pending.map((p) => p.entry));
    dateOrder = d.order;
    dateOrderAmbiguous = d.ambiguous;
    if (d.mixed) warnings.push('Dates in this file use both day/month and month/day order; some dates may be wrong.');
  }

  // Pass 2: build messages.
  const messages: Message[] = [];
  let systemCount = 0;
  let badDates = 0;
  let createdTs: number | null = null;
  // iPhone posts system notices under the group's name ("Family: ‎Rahul added Priya"). The first one is
  // the encryption notice, which tells us that name; after that, any LRM-led text under it is a notice,
  // including kinds of notice whose wording we don't know.
  let groupAuthor: string | null = null;
  const noteSystem = (t: string, ts: number) => {
    systemCount++;
    if (createdTs === null && CREATED_RE.test(t)) createdTs = ts;
  };
  for (const p of pending) {
    const ts = toTs(p.entry, dateOrder);
    if (ts === null) {
      badDates++;
      // Treat as text of the previous message rather than dropping it.
      const prev = messages[messages.length - 1];
      if (prev && prev.kind === 'text') prev.text += '\n' + cleanInvisible(p.entry.rest);
      continue;
    }

    const rest = p.entry.rest;
    const sep = rest.indexOf(': ');
    const head = sep === -1 ? rest : rest.slice(0, sep);

    // No "Name: " → system line. Or a system phrase before the first ": "
    // (e.g. `X changed the subject from "Trip: Goa"`).
    if (sep === -1 || SYSTEM_PHRASES.some((re) => re.test(cleanInvisible(head)))) {
      noteSystem(cleanInvisible(rest), ts);
      continue;
    }

    const author = normalizeAuthor(cleanInvisible(head));
    const rawBody = rest.slice(sep + 2);
    const startsWithLrm = rawBody.startsWith(LRM);
    const fullRaw = (p.lines.length ? rawBody + '\n' + p.lines.join('\n') : rawBody).trimEnd();
    // iPhone media with a caption: "Happy birthday bro ‎image omitted" (LRM before the placeholder).
    const captioned = CAPTIONED_RE.exec(fullRaw);
    let body = cleanInvisible(captioned ? fullRaw.slice(0, captioned.index) : fullRaw).trimEnd();

    let edited = false;
    if (EDITED_SUFFIX_RE.test(body)) {
      body = body.replace(EDITED_SUFFIX_RE, '');
      edited = true;
    }
    const trimmed = body.trim();

    if (ALWAYS_SYSTEM_BODY.some((re) => re.test(trimmed))) {
      if (startsWithLrm && groupAuthor === null && /^messages and calls are end-to-end encrypted/i.test(trimmed)) groupAuthor = author;
      noteSystem(trimmed, ts);
      continue;
    }
    if (BOT_AUTHORS.has(author)) {
      noteSystem(trimmed, ts);
      continue;
    }

    const media = captioned ? captionedType(captioned[1]!) : detectMedia(trimmed);
    if (!media && startsWithLrm && author === groupAuthor && !NAMED_DELETED_RE.test(trimmed)) {
      noteSystem(trimmed, ts);
      continue;
    }
    if (!media && startsWithLrm && SYSTEM_PHRASES.some((re) => re.test(trimmed))) {
      // iPhone puts system lines under the group's name: "[..] Family: ‎Rahul added Priya".
      noteSystem(trimmed, ts);
      continue;
    }

    const msg: Message = { id: messages.length, ts, author, text: '', kind: 'text' };
    if (media) {
      msg.kind = 'media';
      msg.mediaType = media;
      if (captioned && trimmed) msg.text = body; // keep the caption
    } else if (DELETED_RE.test(trimmed) || (startsWithLrm && NAMED_DELETED_RE.test(trimmed))) {
      msg.kind = 'deleted';
    } else {
      msg.text = body;
    }
    if (edited) msg.edited = true;
    messages.push(msg);
  }
  if (badDates > 0) warnings.push(`${badDates} line(s) had an impossible date and were merged into the previous message.`);

  return {
    messages,
    members: buildMembers(messages),
    warnings,
    format,
    dateOrder,
    dateOrderAmbiguous,
    systemCount,
    createdTs,
  };
}

function buildMembers(messages: Message[]): Member[] {
  const counts = new Map<string, number>();
  for (const m of messages) counts.set(m.author, (counts.get(m.author) ?? 0) + 1);
  return [...counts]
    .map(([name, messageCount]) => ({ name, isPhone: isPhoneName(name), messageCount }))
    .sort((x, y) => y.messageCount - x.messageCount || x.name.localeCompare(y.name));
}
