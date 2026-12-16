import { MUSIC } from '../config';
import { Kit } from './instruments';
import { songById, type Song } from './songs';

/**
 * Background music: one of the synthesized songs in songs.ts (picked in config.ts), rendered
 * offline with the Web Audio API. The story loops it; the video gets it at full length with a
 * fade-out. To use a licensed track instead, replace `renderSong` with code that decodes that file.
 */

/**
 * Song level → one gentle compressor → output. (Web Audio compressors add their own make-up
 * gain, so the song's level goes in before it, and there's no brick-wall limiter to squash it.)
 */
function master(ctx: BaseAudioContext, level: number) {
  const input = ctx.createGain();
  input.gain.value = level;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.knee.value = 8;
  comp.ratio.value = 3;
  comp.attack.value = 0.004;
  comp.release.value = 0.15;
  const gain = ctx.createGain();
  gain.gain.value = 1;
  input.connect(comp).connect(gain).connect(ctx.destination);
  return { input, gain };
}

function schedule(ctx: BaseAudioContext, song: Song, bars: number) {
  const { input, gain } = master(ctx, song.gain);
  const k = new Kit(ctx, input, song);
  for (let b = 0; b < bars; b++) song.play(k, b, b * k.bar);
  return { k, gain };
}

const barSeconds = (song: Song) => (4 * 60) / song.bpm;

/** `seconds` of the song: intro, then the loop, fading out at the end. */
export async function renderSong(seconds: number, songId: string = MUSIC, sampleRate = 48_000): Promise<AudioBuffer> {
  const song = songById(songId);
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const { gain } = schedule(ctx, song, Math.ceil(seconds / barSeconds(song)) + 1);
  const fade = Math.min(1.8, seconds / 4);
  const v = gain.gain.value;
  gain.gain.setValueAtTime(v, seconds - fade);
  gain.gain.linearRampToValueAtTime(0.0001, seconds);
  return ctx.startRendering();
}

/**
 * Intro + the loop twice; playback loops over the second pass. Its start already carries the
 * reverb and echo tails of the first pass, so the wrap-around is seamless.
 */
export async function renderLoop(songId: string = MUSIC, sampleRate = 48_000) {
  const song = songById(songId);
  const bar = barSeconds(song);
  const loopStart = (song.intro + song.loop) * bar;
  const loopEnd = (song.intro + 2 * song.loop) * bar;
  const ctx = new OfflineAudioContext(2, Math.ceil((loopEnd + 0.05) * sampleRate), sampleRate);
  schedule(ctx, song, song.intro + 2 * song.loop);
  return { buffer: await ctx.startRendering(), loopStart, loopEnd };
}

const MUTE_KEY = 'grc:muted';

/** One audio context for the page: once a tap has unlocked it, every story can use it. */
let shared: AudioContext | null = null;

/**
 * Call from the tap that opens a story (the upload button, the date question). Browsers only allow
 * sound that a tap started, and the story opens a few seconds after the tap, once the chat is read.
 * Unlocking here lets the music start the moment the story appears, with no second tap.
 */
export function unlockAudio() {
  try {
    // iPhone: web audio is silenced by the ring/silent switch unless the page says it plays media.
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = 'playback';
    shared ??= new AudioContext();
    if (shared.state !== 'running') void shared.resume();
    // Older iPhones unlock only on a sound started inside the tap: one silent sample.
    const blip = shared.createBufferSource();
    blip.buffer = shared.createBuffer(1, 1, shared.sampleRate);
    blip.connect(shared.destination);
    blip.start();
  } catch {
    /* no Web Audio: the story is still fine, just silent */
  }
}

/** The story's background music. Starts when the story opens if a tap unlocked sound, else on the first tap in it. */
export class StoryMusic {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private src: AudioBufferSourceNode | null = null;
  muted = localStorage.getItem(MUTE_KEY) === '1';
  private ducked = false;
  /** Bumped by stop(), so a song that finishes rendering after the story closed never starts. */
  private run = 0;
  private onVis = () => (document.hidden ? this.ctx?.suspend() : this.ctx?.resume());

  /** Rendering needs no tap, so it starts as soon as the story opens; the tap only starts playback. */
  private readonly loop: ReturnType<typeof renderLoop>;

  constructor(songId: string = MUSIC) {
    this.loop = renderLoop(songId);
    this.loop.catch(() => {});
  }

  /** Safe to call on every tap: starts once. */
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    const ctx = (shared ??= new AudioContext());
    if (ctx.state === 'suspended' && !document.hidden) void ctx.resume();
    this.ctx = ctx;
    const run = ++this.run;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(ctx.destination);
    document.addEventListener('visibilitychange', this.onVis);
    void this.loop.then(({ buffer, loopStart, loopEnd }) => {
      if (this.run !== run || this.ctx !== ctx) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.loopStart = loopStart;
      src.loopEnd = loopEnd;
      src.connect(this.gain!);
      src.start();
      this.src = src;
      this.apply();
    });
  }

  setMuted(m: boolean) {
    this.muted = m;
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    this.apply();
  }

  /** Quiet while something else makes sound (the video preview). */
  duck(on: boolean) {
    this.ducked = on;
    this.apply();
  }

  private apply() {
    if (!this.ctx || !this.gain) return;
    const target = this.muted || this.ducked ? 0 : 0.7;
    this.gain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.15);
  }

  stop() {
    this.run++;
    document.removeEventListener('visibilitychange', this.onVis);
    this.src?.stop();
    this.gain?.disconnect();
    this.src = null;
    this.gain = null;
    this.ctx = null; // the shared context stays open for the next story
  }
}

/** WAV file of an AudioBuffer (16-bit PCM). Dev tools use it to save previews. */
export function toWav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels;
  const n = buf.length;
  const data = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o: number, s: string) => [...s].forEach((c, i) => data.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  data.setUint32(4, 36 + n * ch * 2, true);
  str(8, 'WAVEfmt ');
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, ch, true);
  data.setUint32(24, buf.sampleRate, true);
  data.setUint32(28, buf.sampleRate * ch * 2, true);
  data.setUint16(32, ch * 2, true);
  data.setUint16(34, 16, true);
  str(36, 'data');
  data.setUint32(40, n * ch * 2, true);
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++)
    for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, chans[c]![i]!));
      data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      o += 2;
    }
  return new Blob([data.buffer], { type: 'audio/wav' });
}
