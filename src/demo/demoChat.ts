import { computeCoverage } from '../parser/coverage';
import type { Message, MediaType } from '../parser/types';
import { local } from '../region';
import { computeStats, type Stats } from '../stats/computeStats';

/**
 * A made-up group, for the sample cards on the landing page and the link-preview image.
 * Deterministic (seeded), so the samples look the same on every visit. No real people.
 */
const NAMES = local(
  ['Rohan Mehta', 'Priya', 'Kabir', 'Sneha Iyer', 'Arjun', 'Meera', 'Vikram', 'Tanya'],
  ['Jake Miller', 'Emma', 'Leo', 'Sophie Clarke', 'Noah', 'Maya', 'Lucas', 'Ava'],
);
// Roles, by index in NAMES: 0 carries the chat, 1 is the comedian, 2 the night owl, 3 says good morning,
// 4 sends the morning photos, 6 deletes things, 7 barely speaks.
const [CARRIER, COMIC, OWL, GM, PHOTOS, FAN, DELETER] = NAMES as [string, string, string, string, string, string, string, string];
const LINES = local(
  [
    'kal plan pakka?', 'bhai kaha ho', 'party kab de raha hai', 'office se nikal gaya', 'chai pe chalein',
    'ye dekho 😂', 'kya scene hai aaj', 'done ✅', 'sahi hai', 'traffic bohot hai yaar', 'match dekh raha hai koi?',
    'weekend goa?', 'birthday cake kaun laayega', 'reached', 'mummy bula rahi hai', 'ok fine', 'ekdum mast',
    'happy birthday 🎉🎉', 'movie tickets book kar', 'pizza order kiya', 'kal milte hain', 'kitna late hai tu',
  ],
  [
    'still on for tomorrow?', 'where are you guys', "who's buying drinks", 'just left work', 'coffee?',
    'look at this 😂', "what's the plan tonight", 'done ✅', 'nice one', 'traffic is insane', 'anyone watching the game?',
    'beach this weekend?', "who's bringing the cake", 'here', 'mum is calling', 'ok fine', 'love it',
    'happy birthday 🎉🎉', 'book the movie tickets', 'ordered pizza', 'see you tomorrow', 'how late are you',
  ],
);
const GM_LINES = local(['Good morning ☀️', 'gm all 🌸', 'Suprabhat 🙏'], ['Good morning ☀️', 'gm all 🌸', 'Morning everyone 🙏']);
const NIGHT_LINES = local(['koi jaag raha hai?', 'neend nahi aa rahi', 'ye song sun 🎧', 'bhook lagi hai'], ['anyone awake?', "can't sleep", 'listen to this song 🎧', 'so hungry']);
const RANT_LINES = local(['bhai sun', 'ek baat bataun', 'seriously', 'koi reply karo 😤'], ['ok listen', 'one more thing', 'seriously', 'someone reply 😤']);
const LAUGHS = ['😂😂😂', 'hahahaha', 'lol', '🤣', 'hahaha 😂'];

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function demoMessages(): Message[] {
  const r = rng(2026);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)]!;
  // Who talks most: Rohan carries the chat, Tanya barely speaks.
  const weights = [30, 18, 14, 12, 11, 8, 5, 2];
  const total = weights.reduce((a, b) => a + b, 0);
  const author = () => {
    let x = r() * total;
    for (let i = 0; i < weights.length; i++) if ((x -= weights[i]!) < 0) return NAMES[i]!;
    return NAMES[0]!;
  };
  const out: Omit<Message, 'id'>[] = [];
  const push = (ts: number, a: string, kind: Message['kind'], text = '', mediaType?: MediaType) => out.push({ ts, author: a, kind, text, mediaType });

  for (let d = 0; d < 365; d++) {
    const day = Date.UTC(2026, 0, 1) + d * 86_400_000;
    if (r() < 0.08) continue; // a few quiet days
    // Sneha says good morning almost every day.
    if (r() < 0.85) push(day + (7 * 60 + Math.floor(r() * 60)) * 60_000, GM, 'text', pick(GM_LINES));
    // Arjun's morning forward.
    if (r() < 0.4) push(day + (8 * 60 + Math.floor(r() * 50)) * 60_000, PHOTOS, 'media', '', 'image');
    const busy = d === 318 ? 160 : 6 + Math.floor(r() * 18); // 15 Nov: someone's wedding
    let t = day + (18 + Math.floor(r() * 3)) * 3_600_000;
    for (let k = 0; k < busy; k++) {
      t += Math.floor(r() * 9 + 1) * 60_000;
      const a = author();
      const roll = r();
      if (roll < 0.1) push(t, a === CARRIER ? PHOTOS : a, 'media', '', pick(['sticker', 'sticker', 'image', 'audio'] as const));
      else if (roll < 0.13 && a === DELETER) push(t, a, 'deleted');
      else {
        push(t, a, 'text', pick(LINES));
        // Priya's jokes land.
        if (a === COMIC && r() < 0.5) push(t + 40_000, pick([OWL, FAN, CARRIER]), 'text', pick(LAUGHS));
      }
    }
    if (r() < 0.05) push(t + 3 * 60_000, DELETER, 'deleted');
    // Kabir, up at 2 AM.
    if (r() < 0.35) push(day + (60 + Math.floor(r() * 150)) * 60_000, OWL, 'text', pick(NIGHT_LINES));
  }
  // Rohan's famous 23-message rant.
  const rant = Date.UTC(2026, 6, 12, 21, 0);
  for (let k = 0; k < 23; k++) push(rant + k * 20_000, CARRIER, 'text', pick(RANT_LINES));
  out.sort((a, b) => a.ts - b.ts);
  return out.map((m, id) => ({ ...m, id }));
}

let cached: Stats | null = null;
export function demoStats(): Stats {
  return (cached ??= computeStats(computeCoverage(demoMessages(), 2026, Date.UTC(2025, 3, 1))));
}
