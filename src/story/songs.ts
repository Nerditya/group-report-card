import type { Kit, KitOptions } from './instruments';

/**
 * The background songs. Each is an intro plus an 8-bar loop, written as code that schedules
 * one bar at a time on a Kit. All original compositions, synthesized: no licences needed.
 */
export interface Song extends KitOptions {
  id: string;
  name: string;
  vibe: string;
  /** Loudness trim so every song plays at about −16 LUFS (measured with ffmpeg ebur128 on the /?music previews). */
  gain: number;
  intro: number;
  loop: number;
  play(k: Kit, bar: number, t0: number): void;
}

/** [beat in bar, midi note, length in beats] */
type Note = [number, number, number];

const loopBar = (s: { intro: number; loop: number }, bar: number) => (bar < s.intro ? -1 : (bar - s.intro) % s.loop);

/* ---------------- 1. Lo-fi chill ---------------- */

const LOFI_CHORDS = [
  [53, 57, 60, 64], // Fmaj7
  [52, 55, 59, 62], // Em7
  [50, 53, 57, 60], // Dm7
  [55, 59, 60, 64], // Cmaj7
];
const LOFI_BASS = [41, 40, 38, 36];
const LOFI_MEL: Note[][] = [
  [[0.5, 81, 0.5], [1, 84, 0.5], [1.5, 81, 1.5]],
  [[0.5, 79, 0.5], [1, 81, 0.5], [1.5, 79, 0.5], [2, 76, 2]],
  [[0.5, 77, 0.5], [1, 81, 0.5], [1.5, 84, 0.5], [2, 86, 1], [3, 84, 1]],
  [[0.5, 79, 0.5], [1, 76, 1], [2, 72, 2]],
  [[0.5, 81, 0.5], [1, 84, 0.5], [1.5, 86, 0.5], [2, 84, 1], [3, 81, 1]],
  [[0.5, 79, 0.5], [1, 81, 0.5], [1.5, 79, 0.5], [2, 76, 1.5], [3.5, 74, 0.5]],
  [[0, 77, 0.5], [0.5, 81, 0.5], [1, 84, 1], [2, 86, 0.5], [2.5, 84, 0.5], [3, 81, 1]],
  [[0, 81, 1], [1, 79, 1], [2, 76, 2]],
];

const lofi: Song = {
  id: 'lofi',
  name: 'Lo-fi chill',
  vibe: 'Soft electric piano, dusty beat, record crackle. Calm, nostalgic.',
  bpm: 82,
  swing: 0.12,
  tone: 3800,
  gain: 0.38,
  intro: 1,
  loop: 8,
  play(k, bar, t0) {
    const lb = loopBar(this, bar);
    const c = lb < 0 ? 0 : lb % 4;
    k.crackle(t0, k.bar);
    LOFI_CHORDS[c]!.forEach((m, j) => {
      k.ep(k.at(t0, 0) + j * 0.012, m, 2 * k.beat, 0.11);
      k.ep(k.at(t0, 2.5) + j * 0.012, m, 1.4 * k.beat, 0.075);
    });
    if (lb < 0) return;
    k.bass(k.at(t0, 0), LOFI_BASS[c]!, 1.4 * k.beat, { vol: 0.42 });
    k.bass(k.at(t0, 2.5), LOFI_BASS[c]!, 0.9 * k.beat, { vol: 0.32 });
    k.kick(k.at(t0, 0), 0.8);
    k.kick(k.at(t0, 2.5), 0.7);
    if (lb % 2 === 1) k.kick(k.at(t0, 1.75), 0.45);
    k.snare(k.at(t0, 1), 0.42, 0.4);
    k.snare(k.at(t0, 3), 0.42, 0.4);
    for (let i = 0; i < 8; i++) k.hat(k.at(t0, i / 2), i % 2 ? 0.35 : 0.6, i === 7 && lb % 4 === 3);
    for (const [b, m, l] of LOFI_MEL[lb]!) k.ep(k.at(t0, b), m, l * k.beat, 0.1, 0.35, 0.2);
  },
};

/* ---------------- 2. Bhangra party ---------------- */

// Chord per loop bar as a shift from D: D D C D G G A D.
const BH_SHIFT = [0, 0, -2, 0, -7, -7, -5, 0];
const BH_PAD: Record<number, number[]> = { 0: [62, 66, 69], [-2]: [60, 64, 67], [-7]: [62, 67, 71], [-5]: [61, 64, 69] };
// Tumbi riff as intervals from the chord root; two shapes that answer each other.
const RIFF_A: [number, number][] = [[0, 0], [0.5, 0], [1, 4], [1.5, 7], [2, 5], [2.5, 4], [3, 2], [3.5, 0]];
const RIFF_B: [number, number][] = [[0, 7], [0.5, 7], [1, 9], [1.5, 7], [2, 4], [2.5, 5], [3, 4], [3.5, 2]];

const bhangra: Song = {
  id: 'bhangra',
  name: 'Bhangra party',
  vibe: 'Dhol chaal, tumbi riff, claps. Shaadi-dance energy.',
  bpm: 98,
  swing: 0.16,
  gain: 0.38,
  intro: 1,
  loop: 8,
  play(k, bar, t0) {
    const lb = loopBar(this, bar);
    for (let b = 0; b < 4; b++) {
      k.dha(k.at(t0, b), b % 2 === 0 ? 1 : 0.75);
      k.na(k.at(t0, b + 0.5), 0.85);
      if (b % 2 === 1) k.na(k.at(t0, b), 0.4);
    }
    if (lb < 0 || lb % 4 === 3) {
      k.na(k.at(t0, 3.25), 0.5);
      k.na(k.at(t0, 3.75), 0.6);
    }
    if (lb < 0) return;
    const s = BH_SHIFT[lb]!;
    k.clap(k.at(t0, 1), 0.5);
    k.clap(k.at(t0, 3), 0.5);
    k.pad(t0, BH_PAD[s]!, k.bar, { vol: 0.028, cutoff: 1800, reed: true, attack: 0.08 });
    for (const b of [0, 1.5, 2, 3.5]) k.bass(k.at(t0, b), 38 + s, 0.45 * k.beat, { vol: 0.4 });
    const riff = lb % 2 === 0 ? RIFF_A : RIFF_B;
    for (const [b, iv] of riff) k.pluck(k.at(t0, b), 74 + s + iv, { vol: 0.26, bright: 0.95, decay: 0.45, rev: 0.12, echo: 0.12 });
  },
};

/* ---------------- 3. Retro synthwave ---------------- */

const SW_CHORDS = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [55, 60, 64], // C
  [55, 59, 62], // G
];
const SW_BASS = [45, 41, 36, 43];
const SW_ARP = [0, 1, 2, 3, 2, 1, 2, 1];
const SW_MEL: Note[][] = [
  [[0, 76, 1], [1, 79, 0.5], [1.5, 81, 1.5], [3, 79, 1]],
  [[0, 77, 1], [1, 76, 0.5], [1.5, 72, 2.5]],
  [[0, 72, 0.5], [0.5, 74, 0.5], [1, 76, 1], [2, 79, 1], [3, 76, 1]],
  [[0, 74, 1.5], [1.5, 71, 0.5], [2, 74, 2]],
];

const synthwave: Song = {
  id: 'synthwave',
  name: 'Retro synthwave',
  vibe: '80s neon: pumping synths, big echoey snare, a soaring lead.',
  bpm: 108,
  pump: true,
  reverbSeconds: 2.8,
  gain: 0.36,
  intro: 1,
  loop: 8,
  play(k, bar, t0) {
    const lb = loopBar(this, bar);
    const c = lb < 0 ? 0 : lb % 4;
    const ch = SW_CHORDS[c]!;
    k.pad(t0, ch, k.bar, { vol: 0.035, cutoff: 1500, attack: 0.15 });
    const tones = [ch[0]! + 12, ch[1]! + 12, ch[2]! + 12, ch[0]! + 24];
    for (let i = 0; i < 16; i++) k.arp(k.at(t0, i / 4), tones[SW_ARP[i % 8]!]!, lb < 0 ? 0.04 : 0.055);
    if (lb < 0) return;
    for (let i = 0; i < 8; i++) k.bass(k.at(t0, i / 2), SW_BASS[c]! + (i % 2 ? 12 : 0), 0.42 * k.beat, { vol: 0.32, kind: 'saw' });
    for (let b = 0; b < 4; b++) {
      k.kick(k.at(t0, b), 0.85);
      k.hat(k.at(t0, b + 0.5), 0.45);
      if (lb >= 4) k.hat(k.at(t0, b + 0.25), 0.18);
    }
    k.snare(k.at(t0, 1), 0.6, 0.55);
    k.snare(k.at(t0, 3), 0.6, 0.55);
    if (lb >= 4) for (const [b, m, l] of SW_MEL[lb - 4]!) k.lead(k.at(t0, b), m, l * k.beat, { vol: 0.075 });
  },
};

/* ---------------- 4. Sunny ukulele ---------------- */

const UKE = [
  [67, 60, 64, 72], // C
  [67, 62, 67, 71], // G
  [69, 60, 64, 69], // Am
  [69, 60, 65, 69], // F
];
const UKE_BASS = [36, 43, 45, 41];
const STRUM: [number, boolean][] = [[0, true], [1, true], [1.5, false], [2.5, false], [3, true], [3.5, false]];
const UKE_MEL: Note[][] = [
  [[0, 76, 0.5], [0.5, 79, 0.5], [1, 84, 1], [2, 83, 0.5], [2.5, 81, 0.5], [3, 79, 1]],
  [[0, 79, 0.5], [0.5, 81, 0.5], [1, 79, 0.5], [1.5, 74, 1.5], [3, 71, 1]],
  [[0, 72, 0.5], [0.5, 76, 0.5], [1, 81, 1], [2, 79, 0.5], [2.5, 76, 0.5], [3, 79, 1]],
  [[0, 77, 1], [1, 76, 0.5], [1.5, 74, 0.5], [2, 72, 2]],
];
const UKE_END: Note[] = [[0, 77, 0.5], [0.5, 79, 0.5], [1, 81, 1], [2, 79, 2]];

const ukulele: Song = {
  id: 'ukulele',
  name: 'Sunny ukulele',
  vibe: 'Strummed ukulele, claps, whistled tune. Happy, playful.',
  bpm: 116,
  swing: 0.05,
  gain: 0.40,
  intro: 1,
  loop: 8,
  play(k, bar, t0) {
    const lb = loopBar(this, bar);
    const c = lb < 0 ? 0 : lb % 4;
    for (const [b, down] of STRUM) k.strum(k.at(t0, b), UKE[c]!, down, { vol: 0.16, bright: 0.55, decay: 0.9, len: 0.9 * k.beat });
    if (lb < 0) return;
    k.bass(k.at(t0, 0), UKE_BASS[c]!, 0.9 * k.beat, { vol: 0.38 });
    k.bass(k.at(t0, 2), UKE_BASS[c]! + 7, 0.9 * k.beat, { vol: 0.3 });
    k.kick(k.at(t0, 0), 0.6);
    k.kick(k.at(t0, 2), 0.5);
    k.clap(k.at(t0, 1), 0.45);
    k.clap(k.at(t0, 3), 0.45);
    for (let i = 0; i < 8; i++) k.shaker(k.at(t0, i / 2), i % 2 ? 0.6 : 0.35);
    const mel = lb === 7 ? UKE_END : UKE_MEL[lb % 4]!;
    for (const [b, m, l] of mel) {
      if (lb < 4) k.bell(k.at(t0, b), m + 12, 0.09);
      else k.whistle(k.at(t0, b), m, l * k.beat * 0.92, 0.1);
    }
  },
};

/* ---------------- 5. Trap bounce ---------------- */

const TR_ROOT = [36, 36, 32, 32, 29, 29, 31, 31]; // C C Ab Ab F F G G
const TR_PAD = [
  [55, 60, 63],
  [55, 60, 63],
  [56, 60, 63],
  [56, 60, 63],
  [56, 60, 65],
  [56, 60, 65],
  [55, 59, 62],
  [55, 59, 62],
];
const TR_A: Note[] = [[0, 72, 0.5], [0.5, 75, 0.5], [1, 79, 0.75], [1.75, 77, 0.25], [2, 75, 0.5], [2.5, 72, 0.5], [3, 70, 1]];
const TR_B: Note[] = [[0, 72, 0.5], [0.5, 75, 0.5], [1, 72, 0.5], [1.5, 67, 0.5], [2, 68, 1], [3, 67, 1]];
const TR_A_G: Note[] = [[0, 74, 0.5], [0.5, 71, 0.5], [1, 79, 0.75], [1.75, 77, 0.25], [2, 74, 0.5], [2.5, 71, 0.5], [3, 67, 1]];
const TR_B_G: Note[] = [[0, 74, 0.5], [0.5, 71, 0.5], [1, 74, 0.5], [1.5, 67, 0.5], [2, 71, 1], [3, 67, 1]];

const trap: Song = {
  id: 'trap',
  name: 'Trap bounce',
  vibe: 'Booming 808s, rolling hi-hats, dark bells. Hard-hitting.',
  bpm: 140,
  gain: 0.48,
  intro: 1,
  loop: 8,
  play(k, bar, t0) {
    const lb = loopBar(this, bar);
    const i = lb < 0 ? 0 : lb;
    k.pad(t0, TR_PAD[i]!, k.bar, { vol: 0.03, cutoff: 900, attack: 0.2 });
    const g = i >= 6;
    const mel = i % 2 === 0 ? (g ? TR_A_G : TR_A) : g ? TR_B_G : TR_B;
    for (const [b, m] of mel) k.bell(k.at(t0, b), m + 12, 0.085, 0.3, 0.2);
    if (lb < 0) return;

    const hits = [0, 1.5, ...(lb % 2 ? [2.75] : []), ...(lb === 7 ? [3.5] : [])];
    hits.forEach((b, j) => {
      const next = hits[j + 1] ?? 4;
      k.kick(k.at(t0, b), 0.85);
      const glide = lb === 7 && j === hits.length - 1 ? TR_ROOT[0] : undefined;
      k.b808(k.at(t0, b), TR_ROOT[lb]!, (next - b) * k.beat, { vol: 0.5, glideTo: glide });
    });
    k.snare(k.at(t0, 2), 0.55, 0.3);
    k.clap(k.at(t0, 2), 0.45);

    if (lb % 4 === 3) {
      for (let s = 0; s < 4; s++) k.hat(k.at(t0, s / 2), s % 2 ? 0.25 : 0.4);
      for (let s = 0; s < 6; s++) k.hat(t0 + (2 + s / 6) * k.beat, 0.2 + s * 0.03);
      for (let s = 0; s < 4; s++) k.hat(k.at(t0, 3 + s / 4), 0.3);
    } else {
      for (let s = 0; s < 8; s++) k.hat(k.at(t0, s / 2), s % 2 ? 0.25 : 0.4);
      if (lb % 2 === 1) for (const s of [3.25, 3.75]) k.hat(k.at(t0, s), 0.22);
    }
  },
};

export const SONGS: Song[] = [ukulele, bhangra, lofi, synthwave, trap];
export type SongId = 'lofi' | 'bhangra' | 'synthwave' | 'ukulele' | 'trap';
export const songById = (id: string) => SONGS.find((s) => s.id === id) ?? SONGS[0]!;
