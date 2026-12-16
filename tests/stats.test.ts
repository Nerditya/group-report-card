import { describe, expect, it } from 'vitest';
import { computeCoverage, parseChat } from '../src/parser';
import type { Message } from '../src/parser/types';
import { computeStats, GM_MIN } from '../src/stats/computeStats';
import { emojis, isGoodMorning, isLaugh, words } from '../src/stats/text';

describe('text helpers', () => {
  it.each(['haha', 'hahaha', 'Hahahah', 'lol', 'LOLLL', 'lmao', 'lmfaooo', '😂😂😂', '🤣', 'hahaha 😂', 'lol!!'])('laugh: %s', (t) =>
    expect(isLaugh(t)).toBe(true));
  it.each(['bhai 😂', 'sahi hai 😭😭', 'lol kal milte'])('short laugh reply: %s', (t) => expect(isLaugh(t)).toBe(true));
  it.each(['hello', 'chal', 'holiday', 'haha but seriously where are we meeting', 'lollipop', 'Hello bhai kaise ho'])('not laugh: %s', (t) =>
    expect(isLaugh(t)).toBe(false));
  it('good morning variants', () => {
    for (const t of ['Good morning', 'gm', 'GM bhai', 'gud mrng', 'suprabhat 🙏', 'सुप्रभात']) expect(isGoodMorning(t)).toBe(true);
    for (const t of ['gmail', 'good mood', 'gmt']) expect(isGoodMorning(t)).toBe(false);
  });
  it('words drop stopwords, short words and links, keep Devanagari', () => {
    expect(words('Bhai kya scene hai https://x.com/abc PARTY party नमस्ते')).toEqual(['scene', 'party', 'party', 'नमस्ते']);
  });
  it('emoji keep ZWJ sequences whole', () => {
    expect(emojis('ok 👍🏽 👨‍👩‍👧 ❤️')).toEqual(['👍🏽', '👨‍👩‍👧', '❤']);
  });
});

describe('computeStats', () => {
  const at = (d: string, t: string, who: string, body: string) => `${d}/03/26, ${t} - ${who}: ${body}`;
  const lines = [
    at('13', '06:30', 'A', 'Good morning'),
    at('13', '06:31', 'B', 'gm'),
    at('13', '06:32', 'A', 'gm gm'),
    at('13', '06:33', 'A', 'good morning again'),
    at('13', '10:00', 'C', 'joke one'),
    at('13', '10:01', 'A', 'hahaha'),
    at('13', '10:05', 'C', 'joke two'),
    at('13', '10:06', 'B', '😂😂'),
    at('13', '10:10', 'C', 'joke three'),
    at('13', '10:11', 'A', 'lol'),
    at('13', '10:12', 'C', 'joke four'),
    at('13', '10:13', 'B', 'hahahaha'),
    at('13', '10:14', 'C', 'joke five'),
    at('13', '10:15', 'A', '🤣'),
    at('13', '10:20', 'C', 'not funny'),
    at('13', '10:25', 'A', 'lol'), // 5 min later: too late
    at('14', '01:00', 'B', 'still up'),
    at('14', '01:01', 'B', 'a'),
    at('14', '01:02', 'B', 'b'),
    at('14', '01:03', 'B', 'c'),
    at('14', '01:04', 'B', 'd'),
    at('14', '01:05', 'B', 'This message was deleted'),
    at('14', '01:06', 'B', 'This message was deleted'),
  ];
  const r = parseChat(lines.join('\n'));
  const s = computeStats(computeCoverage(r.messages));

  it('counts days and totals', () => {
    expect(s.total).toBe(23);
    expect(s.activeDays).toBe(2);
    expect(s.busiestDay).toEqual({ date: '2026-03-13', count: 16 });
  });
  it('3 good-mornings are not enough for a champion', () => {
    expect(s.gm.champion).toBeNull();
    expect(s.awards['A'] ?? []).not.toContain('Good Morning Champion');
  });
  it(`good morning champion needs ${GM_MIN}+`, () => {
    const gm = Array.from({ length: GM_MIN }, (_, i) => at(String(i + 1).padStart(2, '0'), '07:00', 'A', 'Good morning')).join('\n');
    const g = computeStats(computeCoverage(parseChat(gm + '\n' + at('20', '10:00', 'B', 'gm')).messages));
    expect(g.gm.champion).toEqual({ name: 'A', count: GM_MIN });
  });
  it('comedian is credited only within 2 minutes', () => {
    expect(s.comedian).toMatchObject({ name: 'C', count: 5, topFan: { name: 'A', count: 3 } });
  });
  it('night owl, deleted, bursts', () => {
    expect(s.night.owl).toEqual({ name: 'B', count: 7 });
    expect(s.deleted).toEqual({ name: 'B', count: 2 });
    expect(s.burst).toMatchObject({ name: 'B', count: 7, date: '2026-03-14' });
  });
  it('conversation starts after 4h silence', () => {
    // A at 06:30 (first), C at 10:00 (3.5h → no), B at 01:00 next day (14.6h → yes): A 1, B 1 → below the 3 minimum
    expect(s.starter).toBeNull();
  });
  it('report card gives awards', () => {
    expect(s.awards['C']).toContain('Group Comedian');
    expect(s.awards['B']).toContain('Night Owl');
  });
});

describe('fairness fixes from a real export', () => {
  const t0 = Date.UTC(2026, 4, 1, 18, 0);
  let id = 0;
  const msg = (min: number, author: string, text = 'ok'): Message => ({ id: id++, ts: t0 + min * 60_000, author, text, kind: 'text' });
  const stats = (m: Message[]) => computeStats(computeCoverage(m, 2026, Date.UTC(2025, 0, 1)));

  it('a near-silent member cannot be reply king on a few same-minute replies', () => {
    const m: Message[] = [];
    // Big talkers trade 400 replies, 2 minutes apart; Q replies in the same minute 16 times (under 5% of all replies).
    for (let i = 0; i < 400; i++) m.push(msg(i * 2, i % 2 ? 'Arjun Big' : 'Bela Big'));
    for (let i = 0; i < 16; i++) m.push(msg(i * 2 + 0, 'Quiet Q'));
    m.sort((a, b) => a.ts - b.ts || a.id - b.id);
    const s = stats(m.map((x, i) => ({ ...x, id: i })));
    expect(s.replyKing?.name).not.toBe('Quiet Q');
  });

  it('member names are not counted as the group\'s words', () => {
    const m: Message[] = [];
    for (let i = 0; i < 40; i++) m.push(msg(i, i % 2 ? 'Rohan Verma' : 'Abhinav', i % 2 ? 'abhinav sun' : 'verma bhai movie'));
    const s = stats(m);
    const w = s.words.map((x) => x.word);
    expect(w).not.toContain('verma');
    expect(w).not.toContain('abhinav');
    expect(w).toContain('movie');
  });

  // Messages per member, posted round-robin so nobody else's stats get in the way.
  const group = (counts: Record<string, number>) => {
    const m: Message[] = [];
    let min = 0;
    for (const [who, n] of Object.entries(counts)) for (let i = 0; i < n; i++) m.push(msg((min += 3), who));
    return stats(m);
  };

  it('silent ones are only members under half an equal share, quietest first', () => {
    // 8 members, 1,000 messages: an equal share is 12.5%, so silent means under 6.25%.
    const s = group({ Rohan: 300, Sneha: 150, Priya: 150, Kabir: 150, Arjun: 100, Meera: 90, Vikram: 45, Tanya: 15 });
    expect(s.silent.map((x) => x.name)).toEqual(['Tanya', 'Vikram']);
    expect(s.awards['Tanya']).toContain('Silent Observer');
    expect(s.awards['Meera'] ?? []).not.toContain('Silent Observer');
  });

  it('a group where everyone talks has no silent ones', () => {
    const s = group({ A: 120, B: 110, C: 100, D: 95, E: 90, F: 85 });
    expect(s.silent).toEqual([]);
    expect(Object.values(s.awards).flat()).not.toContain('Silent Observer');
  });

  it('at most three silent ones, the quietest', () => {
    const s = group({ A: 500, B: 400, C: 300, D: 10, E: 8, F: 6, G: 4 });
    expect(s.silent.map((x) => x.name)).toEqual(['G', 'F', 'E']);
  });

  it('comedian needs 5 laughs, for the slide and the award alike', () => {
    const m: Message[] = [];
    for (let i = 0; i < 4; i++) m.push(msg(i * 10, 'Cee', 'joke'), msg(i * 10 + 1, 'Dee', '😂😂'));
    const s = stats(m);
    expect(s.comedian).toBeNull();
    expect(Object.values(s.awards).flat()).not.toContain('Group Comedian');
  });
});
