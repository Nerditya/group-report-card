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

/** The story's background music. Browsers allow sound only after a tap, so call `start()` from one. */
export class StoryMusic {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private src: AudioBufferSourceNode | null = null;
  /** Off unless the visitor turned music on before ('0' = not muted). */
  muted = localStorage.getItem(MUTE_KEY) !== '0';
  private ducked = false;
  private onVis = () => (document.hidden ? this.ctx?.suspend() : this.ctx?.resume());

  /**
   * The song takes a few seconds to render. It starts when the story opens if music is on, or the first
   * time someone turns it on, so phones don't spend that work on music nobody hears.
   */
  private loop: ReturnType<typeof renderLoop> | null = null;

  constructor(private readonly songId: string = MUSIC) {
    if (!this.muted) this.render();
  }

  private render() {
    if (!this.loop) {
      this.loop = renderLoop(this.songId);
      this.loop.catch(() => {});
    }
    return this.loop;
  }

  /** Safe to call on every tap: starts once. */
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(ctx.destination);
    document.addEventListener('visibilitychange', this.onVis);
    void this.render().then(({ buffer, loopStart, loopEnd }) => {
      if (this.ctx !== ctx) return;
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
    if (!m) this.render();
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
    document.removeEventListener('visibilitychange', this.onVis);
    this.src?.stop();
    void this.ctx?.close();
    this.ctx = null;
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
