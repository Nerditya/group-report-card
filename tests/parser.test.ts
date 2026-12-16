import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeCoverage, displayName, maskPhone, parseChat, readExport, type Message } from '../src/parser';

const fx = (name: string) => readFileSync(join(__dirname, 'fixtures', name));
const parseFx = (name: string) => parseChat(readExport(new Uint8Array(fx(name))));
const iso = (m: Message) => new Date(m.ts).toISOString().slice(0, 16);
const byAuthor = (msgs: Message[], a: string) => msgs.filter((m) => m.author === a);

describe('Android d/m/yy 12h (Indian locale)', () => {
  const r = parseFx('android_dmy_12h.txt');

  it('detects format and date order', () => {
    expect(r.format).toBe('android');
    expect(r.dateOrder).toBe('DMY');
    expect(r.dateOrderAmbiguous).toBe(false);
  });

  it('skips system lines, including subjects with a colon in them', () => {
    // encrypted, created group, added, changed subject, description, icon, left, missed call
    expect(r.systemCount).toBe(8);
    expect(r.members.map((m) => m.name).sort()).toEqual(['+91 98765 44417', 'Priya', 'Rahul']);
  });

  it('keeps a real message that mentions "added"', () => {
    expect(r.messages.some((m) => m.text === 'I added you to the list btw')).toBe(true);
  });

  it('joins multi-line messages, including continuation lines with colons', () => {
    const m = r.messages.find((m) => m.text.startsWith('kal milte'))!;
    expect(m.text).toBe('kal milte hain\ntoh plan pakka?\nline three: with a colon');
    expect(iso(m)).toBe('2026-01-14T23:45');
  });

  it('classifies media, deleted and edited', () => {
    expect(r.messages.filter((m) => m.kind === 'media').map((m) => m.mediaType)).toEqual(['unknown']);
    expect(r.messages.filter((m) => m.kind === 'deleted')).toHaveLength(2);
    const ed = r.messages.find((m) => m.edited)!;
    expect(ed.text).toBe('typo fixed');
  });

  it('handles 12am/12pm and Devanagari', () => {
    const dev = r.messages.find((m) => m.text.includes('नमस्ते'))!;
    expect(iso(dev)).toBe('2026-01-15T00:05');
    expect(iso(r.messages.find((m) => m.text === 'typo fixed')!)).toBe('2026-01-15T12:30');
  });

  it('counts members by messages (system lines excluded)', () => {
    expect(r.members.map((m) => [m.name, m.messageCount])).toEqual([['Priya', 5], ['Rahul', 4], ['+91 98765 44417', 1]]);
    expect(r.members.find((m) => m.isPhone)?.name).toBe('+91 98765 44417');
  });
});

describe('Android m/d/yy 12h (US locale)', () => {
  const r = parseFx('android_mdy_12h.txt');
  it('detects MDY from a second field over 12', () => {
    expect(r.dateOrder).toBe('MDY');
    expect(r.messages.map(iso)).toEqual([
      '2026-01-05T09:05',
      '2026-01-14T23:45',
      '2026-01-14T12:00',
      '2026-01-15T00:10',
    ]);
  });
});

describe('Android 24h, 4-digit year', () => {
  const r = parseFx('android_dmy_24h.txt');
  it('parses 24h times and spans years', () => {
    expect(r.dateOrder).toBe('DMY');
    expect(r.messages.map(iso)).toEqual([
      '2025-12-31T22:15',
      '2026-01-01T00:01',
      '2026-01-01T00:02',
      '2026-02-13T23:59',
    ]);
    expect(r.members.map((m) => m.name)).toContain('Amit Kumar');
  });
});

describe('iPhone [d/m/yy, h:mm:ss AM]', () => {
  const zip = parseFx('iphone.zip');
  const txt = parseFx('iphone_chat.txt');

  it('reads the zip the same as the txt', () => {
    expect(zip.messages).toEqual(txt.messages);
  });

  it('drops group-name system lines and does not list the group as a member', () => {
    expect(zip.format).toBe('iphone');
    // encrypted, created, added, missed call, icon
    expect(zip.systemCount).toBe(5);
    expect(zip.members.map((m) => m.name)).not.toContain('Goa Gang');
  });

  it('strips LRM / NBSP from phone-number names', () => {
    expect(zip.members.map((m) => m.name)).toContain('+91 98765 44417');
  });

  it('types every iPhone media placeholder', () => {
    const media = zip.messages.filter((m) => m.kind === 'media').map((m) => m.mediaType);
    expect(media).toEqual(['image', 'sticker', 'audio', 'video', 'gif', 'document']);
  });

  it('handles deleted, multi-line, and "left" inside a normal message', () => {
    expect(byAuthor(zip.messages, 'Priya').filter((m) => m.kind === 'deleted')).toHaveLength(1);
    expect(zip.messages.some((m) => m.text === 'multi\nline\nmessage')).toBe(true);
    expect(zip.messages.some((m) => m.text.startsWith('I left my phone'))).toBe(true);
  });

  it('parses seconds-bearing times, dropping the seconds', () => {
    expect(iso(zip.messages.at(-1)!)).toBe('2026-01-15T00:00');
  });
});

describe('date order detection', () => {
  it('uses time order when every day is ≤ 12', () => {
    // As DMY this goes 1 Feb → 2 Jan → 3 Jan (backwards); as MDY it goes Jan 2 → Feb 1 → Mar 1.
    const text = ['1/2/26, 10:00 - A: x', '2/1/26, 10:00 - B: y', '3/1/26, 10:00 - A: z'].join('\n');
    const r = parseChat(text);
    expect(r.dateOrder).toBe('MDY');
    expect(r.dateOrderAmbiguous).toBe(false);
  });

  it('flags truly ambiguous files and accepts an override', () => {
    const text = '5/5/26, 10:00 - A: x\n5/5/26, 10:01 - B: y';
    expect(parseChat(text).dateOrderAmbiguous).toBe(true);
    const forced = parseChat('1/2/26, 10:00 - A: x', { dateOrder: 'MDY' });
    expect(iso(forced.messages[0]!)).toBe('2026-01-02T10:00');
  });
});

describe('edge cases', () => {
  it('returns a warning for non-chat files', () => {
    const r = parseChat('hello\nworld');
    expect(r.messages).toHaveLength(0);
    expect(r.format).toBe('unknown');
    expect(r.warnings.join(' ')).toMatch(/No messages found/);
  });

  it('keeps ZWJ emoji sequences intact', () => {
    const r = parseChat('01/01/26, 10:00 - A: 👨‍👩‍👧 family');
    expect(r.messages[0]!.text).toBe('👨‍👩‍👧 family');
  });

  it('handles CRLF line endings and a BOM', () => {
    const r = parseChat('﻿13/01/26, 10:00 - A: one\r\n13/01/26, 10:01 - B: two\r\n');
    expect(r.messages.map((m) => m.text)).toEqual(['one', 'two']);
  });

  it('accepts "p.m." style', () => {
    const r = parseChat('13/01/26, 10:00 p.m. - A: one');
    expect(iso(r.messages[0]!)).toBe('2026-01-13T22:00');
  });
});

describe('maskPhone', () => {
  it.each([
    ['+91 98765 44417', '+91 ••••• 4417'],
    ['+919876544417', '+91 ••••• 4417'],
    ['+1 (415) 555-0199', '+1 ••••• 0199'],
    ['98765 44417', '••••• 4417'],
    ['Rahul', 'Rahul'],
  ])('%s → %s', (input, out) => expect(maskPhone(input)).toBe(out));
});

describe('computeCoverage', () => {
  const mk = (iso: string, i: number): Message => ({ id: i, ts: Date.parse(iso + 'Z'), author: 'A', text: 'x', kind: 'text' });

  it('labels a partial export by real months', () => {
    const msgs = ['2025-12-30T10:00', '2026-08-03T10:00', '2026-12-14T10:00'].map(mk);
    const c = computeCoverage(msgs);
    expect(c.yearMessages).toHaveLength(2);
    expect(c.partial).toBe(true);
    expect(c.label).toBe('Aug–Dec 2026');
    expect(c.tooFew).toBe(true);
  });

  it('treats a start on or before Jan 7 as the full year', () => {
    const c = computeCoverage(['2026-01-07T23:00', '2026-12-01T10:00'].map(mk));
    expect(c.partial).toBe(false);
    expect(c.label).toBeNull();
  });

  it('flags files near the Android 40k cap', () => {
    const msgs = Array.from({ length: 39_500 }, (_, i) => mk('2026-06-01T10:00', i));
    const c = computeCoverage(msgs);
    expect(c.likelyCapped).toBe(true);
    expect(c.tooFew).toBe(false);
  });
});

describe('performance', () => {
  it('parses 100k messages quickly', () => {
    const lines: string[] = [];
    for (let i = 0; i < 100_000; i++) {
      const d = (i % 28) + 1;
      const mo = Math.floor(i / 9000) + 1;
      lines.push(`${d}/${mo}/26, ${(i % 12) + 1}:${String(i % 60).padStart(2, '0')} pm - User ${i % 15}: message number ${i} kya scene hai 😂`);
    }
    const text = lines.join('\n');
    const t0 = performance.now();
    const r = parseChat(text);
    const ms = performance.now() - t0;
    expect(r.messages).toHaveLength(100_000);
    console.log(`parsed 100k messages in ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1500); // desktop; a mid-range phone is roughly 3–5× slower
  });
});

describe('quirks found in a real iPhone export', () => {
  const L = '‎';
  const N = ' ';
  const line = (t: string, who: string, body: string) => `[25/06/26, ${t}${N}PM] ${who}: ${body}`;
  const text = [
    line('3:46:00', 'FILM CLUB', `${L}Messages and calls are end-to-end encrypted.`),
    line('3:46:01', 'FILM CLUB', `${L}Rahul created this group.`),
    line('3:47:00', `~${N}Neha`, 'hello'),
    line('3:48:00', 'Neha', 'saved as contact now'),
    line('3:49:00', `~${N}.`, 'who am i'),
    line('3:50:00', 'Rahul', `${L}Video call, 1 hr • 12 joined`),
    line('3:51:00', 'Rahul', `${L}Missed video call, 9 min • 4 joined`),
    line('3:52:00', 'Rahul', 'Video call kal karte hain'),
    line('3:53:00', 'Rahul', `${L}Rahul deleted this message.`),
    line('3:54:00', 'Rahul', `Happy birthday bro 🎉 ${L}image omitted`),
  ].join('\n');
  const later = [
    text,
    line('3:55:00', 'FILM CLUB', `${L}Rahul turned on admin approval to join this group.`),
    line('3:56:00', 'Meta AI', 'Here are 5 movies you might like…'),
    line('3:57:00', 'Neha', 'meta ai bhi movie suggest karta hai 😂'),
  ].join('\n');
  const r = parseChat(text);

  it('merges "~ Name" with "Name"', () => {
    expect(r.members.find((m) => m.name === 'Neha')?.messageCount).toBe(2);
    expect(r.members.map((m) => m.name)).not.toContain('~ Neha');
  });

  it('reads captioned iPhone media as media, keeping the caption', () => {
    const m = r.messages.at(-1)!;
    expect(m).toMatchObject({ kind: 'media', mediaType: 'image', text: 'Happy birthday bro 🎉' });
  });

  it('gives punctuation-only names a stand-in', () => {
    expect(r.members.map((m) => m.name)).toContain('.');
    expect(displayName('.')).toBe('Mystery member');
  });

  it('skips call lines but keeps messages that start with "Video call"', () => {
    const k = byAuthor(r.messages, 'Rahul');
    expect(k.filter((m) => m.kind === 'text').map((m) => m.text)).toEqual(['Video call kal karte hain']);
    expect(k.filter((m) => m.kind === 'deleted')).toHaveLength(1);
    expect(r.systemCount).toBe(4);
  });

  it("drops notices posted under the group's name, even unfamiliar ones, and bot replies", () => {
    const r2 = parseChat(later);
    const names = r2.members.map((m) => m.name);
    expect(names).not.toContain('FILM CLUB');
    expect(names).not.toContain('Meta AI');
    expect(r2.messages.at(-1)?.text).toBe('meta ai bhi movie suggest karta hai 😂');
    expect(r2.systemCount).toBe(r.systemCount + 2);
  });

  it('records group creation so a June start is not called a cut-off export', () => {
    expect(r.createdTs).toBe(Date.UTC(2026, 5, 25, 15, 46));
    const msgs = r.messages.map((m) => ({ ...m }));
    const c = computeCoverage(msgs, 2026, r.createdTs);
    expect(c.partial).toBe(false);
    expect(c.createdThisYear).toBe(true);
    expect(c.label).toBeNull();
  });
});
