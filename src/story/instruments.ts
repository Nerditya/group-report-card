/**
 * A small synth studio on the Web Audio API: drums, dhol, plucked strings (Karplus-Strong),
 * electric piano (FM), bells, whistle, leads, pads, basses, an 808, reverb and echo.
 * Songs (songs.ts) schedule notes on a `Kit`; nothing here knows about any one song.
 * Deterministic: the same song renders the same audio every time.
 */

export const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

export interface KitOptions {
  bpm: number;
  /** 0 = straight; 0.16 ≈ triplet shuffle. Delays off-beat 8ths (and 16ths by half). */
  swing?: number;
  /** Master low-pass in Hz (warm/lo-fi songs use ~3000). */
  tone?: number;
  /** Sidechain: the kick ducks the music bus (synthwave/EDM pump). */
  pump?: boolean;
  reverbSeconds?: number;
}

export interface PluckOpts {
  vol?: number;
  bright?: number;
  decay?: number;
  rev?: number;
  echo?: number;
  /** Damp the string after this many seconds. */
  len?: number;
}

export class Kit {
  readonly beat: number;
  readonly bar: number;
  private readonly drums: GainNode;
  private readonly music: GainNode;
  private readonly revIn: GainNode;
  private readonly echoIn: GainNode;
  private readonly pumpGain: GainNode | null;
  private readonly noise: AudioBuffer;
  private readonly rand = rng(12345);
  private readonly ks = new Map<string, AudioBuffer>();

  constructor(
    readonly ctx: BaseAudioContext,
    out: AudioNode,
    readonly o: KitOptions,
  ) {
    this.beat = 60 / o.bpm;
    this.bar = 4 * this.beat;

    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = o.tone ?? 18_000;
    tone.Q.value = 0.5;
    tone.connect(out);

    this.drums = ctx.createGain();
    this.drums.connect(tone);
    this.music = ctx.createGain();
    if (o.pump) {
      this.pumpGain = ctx.createGain();
      this.music.connect(this.pumpGain).connect(tone);
    } else {
      this.pumpGain = null;
      this.music.connect(tone);
    }

    // Reverb: convolution with a generated decaying-noise room.
    this.revIn = ctx.createGain();
    const conv = ctx.createConvolver();
    conv.buffer = this.impulse(o.reverbSeconds ?? 2.2);
    const revOut = ctx.createGain();
    revOut.gain.value = 0.7;
    const revHp = ctx.createBiquadFilter();
    revHp.type = 'highpass';
    revHp.frequency.value = 250;
    this.revIn.connect(revHp).connect(conv).connect(revOut).connect(tone);

    // Echo: dotted-8th delay, darkened on every repeat.
    this.echoIn = ctx.createGain();
    const delay = ctx.createDelay(2);
    delay.delayTime.value = this.beat * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const dark = ctx.createBiquadFilter();
    dark.type = 'lowpass';
    dark.frequency.value = 2800;
    this.echoIn.connect(delay).connect(dark).connect(fb).connect(delay);
    dark.connect(tone);
    dark.connect(this.revIn);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = this.rand() * 2 - 1;
  }

  /** Time of a position `beats` into the bar starting at `t0`, with swing. */
  at(t0: number, beats: number) {
    const s = this.o.swing ?? 0;
    const frac = beats - Math.floor(beats);
    let shift = 0;
    if (Math.abs(frac - 0.5) < 1e-6) shift = s * this.beat;
    else if (Math.abs(frac - 0.25) < 1e-6 || Math.abs(frac - 0.75) < 1e-6) shift = s * this.beat * 0.5;
    return t0 + beats * this.beat + shift;
  }

  /* ---------------- plumbing ---------------- */

  private impulse(seconds: number) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(seconds * sr);
    const ir = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (this.rand() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return ir;
  }

  /** A gain node feeding `bus`, plus optional reverb and echo sends. */
  private out(bus: 'drums' | 'music', vol: number, rev = 0, echo = 0) {
    const g = this.ctx.createGain();
    g.gain.value = vol;
    g.connect(bus === 'drums' ? this.drums : this.music);
    if (rev > 0) {
      const s = this.ctx.createGain();
      s.gain.value = rev;
      g.connect(s).connect(this.revIn);
    }
    if (echo > 0) {
      const s = this.ctx.createGain();
      s.gain.value = echo;
      g.connect(s).connect(this.echoIn);
    }
    return g;
  }

  private env(param: AudioParam, t: number, peak: number, attack: number, decay: number) {
    param.setValueAtTime(0.0001, t);
    param.exponentialRampToValueAtTime(peak, t + attack);
    param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private osc(type: OscillatorType, f: number, t: number, stop: number, dest: AudioNode) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.connect(dest);
    o.start(t);
    o.stop(stop);
    return o;
  }

  private noiseHit(t: number, dest: AudioNode, filter: BiquadFilterType, f: number, peak: number, decay: number, q = 0.7, attack = 0.001) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const fl = this.ctx.createBiquadFilter();
    fl.type = filter;
    fl.frequency.value = f;
    fl.Q.value = q;
    const g = this.ctx.createGain();
    this.env(g.gain, t, peak, attack, decay);
    s.connect(fl).connect(g).connect(dest);
    s.start(t, this.rand() * 0.5);
    s.stop(t + attack + decay + 0.02);
  }

  /** Release envelope: full volume until `t`, then a quick fade. */
  private release(t: number, time = 0.08) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(1, t);
    g.gain.setTargetAtTime(0, t, time / 3);
    return g;
  }

  /* ---------------- drums ---------------- */

  kick(t: number, v = 1) {
    const out = this.out('drums', v);
    const g = this.ctx.createGain();
    this.env(g.gain, t, 0.95, 0.002, 0.38);
    const o = this.osc('sine', 155, t, t + 0.45, g);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.11);
    g.connect(out);
    this.noiseHit(t, out, 'highpass', 2500, 0.22, 0.012);
    if (this.pumpGain) {
      const p = this.pumpGain.gain;
      p.setValueAtTime(0.35, t + 0.005);
      p.setTargetAtTime(1, t + 0.03, this.beat * 0.16);
    }
  }

  snare(t: number, v = 1, rev = 0.3) {
    const out = this.out('drums', v, rev);
    this.noiseHit(t, out, 'highpass', 1400, 0.5, 0.17);
    this.noiseHit(t, out, 'bandpass', 3800, 0.25, 0.09, 1);
    const g = this.ctx.createGain();
    this.env(g.gain, t, 0.4, 0.001, 0.09);
    const o = this.osc('triangle', 210, t, t + 0.12, g);
    o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
    g.connect(out);
  }

  clap(t: number, v = 1, rev = 0.25) {
    const out = this.out('drums', v, rev);
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const fl = this.ctx.createBiquadFilter();
    fl.type = 'bandpass';
    fl.frequency.value = 1250;
    fl.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < 3; i++) {
      g.gain.setValueAtTime(0.7, t + i * 0.011);
      g.gain.exponentialRampToValueAtTime(0.08, t + i * 0.011 + 0.009);
    }
    g.gain.setValueAtTime(0.65, t + 0.033);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.033 + 0.17);
    s.connect(fl).connect(g).connect(out);
    s.start(t, this.rand() * 0.5);
    s.stop(t + 0.25);
  }

  hat(t: number, v = 1, open = false) {
    const out = this.out('drums', v);
    this.noiseHit(t, out, 'highpass', 7500, 0.22, open ? 0.3 : 0.045);
    this.noiseHit(t, out, 'bandpass', 10_000, 0.12, open ? 0.25 : 0.03, 1.2);
  }

  shaker(t: number, v = 1) {
    this.noiseHit(t, this.out('drums', v), 'bandpass', 6500, 0.13, 0.06, 1.2, 0.012);
  }

  /** Dhol bass side ("dagga"): a deep, round boom. */
  dha(t: number, v = 1) {
    const out = this.out('drums', v, 0.08);
    const g = this.ctx.createGain();
    this.env(g.gain, t, 0.85, 0.003, 0.42);
    const o = this.osc('sine', 105, t, t + 0.5, g);
    o.frequency.exponentialRampToValueAtTime(68, t + 0.16);
    const o2 = this.osc('triangle', 210, t, t + 0.2, g);
    o2.frequency.exponentialRampToValueAtTime(140, t + 0.1);
    g.connect(out);
    this.noiseHit(t, out, 'lowpass', 500, 0.35, 0.05);
  }

  /** Dhol treble side ("tilli"): a sharp crack. */
  na(t: number, v = 1) {
    const out = this.out('drums', v, 0.1);
    const g = this.ctx.createGain();
    this.env(g.gain, t, 0.35, 0.001, 0.11);
    this.osc('sine', 340, t, t + 0.14, g);
    this.osc('triangle', 690, t, t + 0.08, g);
    g.connect(out);
    this.noiseHit(t, out, 'bandpass', 3200, 0.35, 0.035, 1.5);
  }

  /** Record-player hiss and crackle for `dur` seconds. */
  crackle(t: number, dur: number, v = 1) {
    const out = this.out('drums', v);
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const fl = this.ctx.createBiquadFilter();
    fl.type = 'bandpass';
    fl.frequency.value = 3500;
    fl.Q.value = 0.6;
    const g = this.ctx.createGain();
    g.gain.value = 0.018;
    s.connect(fl).connect(g).connect(out);
    s.start(t, this.rand());
    s.stop(t + dur);
    const pops = Math.round(dur * 7);
    for (let i = 0; i < pops; i++) this.noiseHit(t + this.rand() * dur, out, 'highpass', 1800, 0.03 + this.rand() * 0.12, 0.004);
  }

  /* ---------------- pitched ---------------- */

  /** Karplus-Strong string: a noise burst in a tuned, damped delay loop. Cached per note. */
  private string(midi: number, bright: number, decay: number) {
    const key = `${midi}|${bright}|${decay}`;
    const hit = this.ks.get(key);
    if (hit) return hit;
    const sr = this.ctx.sampleRate;
    const f = hz(midi);
    const len = Math.ceil(sr * Math.min(4, decay * 1.5 + 0.1));
    const buf = this.ctx.createBuffer(1, len, sr);
    const y = buf.getChannelData(0);
    const D = sr / f - 0.5; // the averaging filter adds half a sample
    const N = Math.floor(D);
    const fr = D - N;
    const rho = Math.exp(-6.9 / (f * decay)); // −60 dB after `decay` seconds
    const a = 0.08 + 0.92 * bright;
    let lp = 0;
    let mean = 0;
    for (let i = 0; i < N && i < len; i++) {
      lp += a * (this.rand() * 2 - 1 - lp);
      y[i] = lp;
      mean += lp / N;
    }
    for (let i = 0; i < N && i < len; i++) y[i] = y[i]! - mean;
    let prev = 0;
    for (let i = N; i < len; i++) {
      const d = (1 - fr) * y[i - N]! + fr * (i - N - 1 >= 0 ? y[i - N - 1]! : 0);
      y[i] = rho * 0.5 * (d + prev);
      prev = d;
    }
    let peak = 0;
    for (let i = 0; i < Math.min(len, N * 4); i++) peak = Math.max(peak, Math.abs(y[i]!));
    if (peak > 0) for (let i = 0; i < len; i++) y[i] = y[i]! / peak;
    this.ks.set(key, buf);
    return buf;
  }

  /** Plucked string: guitar, ukulele, tumbi, harp depending on brightness and decay. */
  pluck(t: number, midi: number, o: PluckOpts = {}) {
    const { vol = 0.3, bright = 0.5, decay = 1, rev = 0.15, echo = 0, len } = o;
    const s = this.ctx.createBufferSource();
    s.buffer = this.string(midi, bright, decay);
    const out = this.out('music', vol, rev, echo);
    if (len !== undefined) s.connect(this.release(t + len, 0.06)).connect(out);
    else s.connect(out);
    s.start(t);
    s.stop(t + Math.min(s.buffer.duration, (len ?? 99) + 0.1));
  }

  /** Strums a chord, low string first (down) or high first (up). */
  strum(t: number, midis: number[], down: boolean, o: PluckOpts & { spread?: number } = {}) {
    const notes = down ? midis : [...midis].reverse();
    const vol = (o.vol ?? 0.2) * (down ? 1 : 0.7);
    notes.forEach((m, i) => this.pluck(t + i * (o.spread ?? 0.013), m, { ...o, vol }));
  }

  /** Electric piano (FM, Rhodes-like): soft bell attack, warm body. */
  ep(t: number, midi: number, len: number, vol = 0.2, rev = 0.25, echo = 0) {
    const f = hz(midi);
    const out = this.out('music', vol, rev, echo);
    const rel = this.release(t + len, 0.25);
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(1, t + 0.006);
    amp.gain.setTargetAtTime(0.0001, t + 0.006, 0.9);
    const car = this.osc('sine', f, t, t + len + 0.4, amp);
    const mod = this.ctx.createOscillator();
    mod.frequency.value = f;
    const idx = this.ctx.createGain();
    idx.gain.setValueAtTime(f * 2.2, t);
    idx.gain.setTargetAtTime(f * 0.25, t, 0.15);
    mod.connect(idx).connect(car.frequency);
    mod.start(t);
    mod.stop(t + len + 0.4);
    // Tine: a faint high partial that dies fast.
    const tg = this.ctx.createGain();
    this.env(tg.gain, t, 0.06, 0.002, 0.25);
    this.osc('sine', f * 7.1, t, t + 0.3, tg);
    tg.connect(amp);
    amp.connect(rel).connect(out);
  }

  /** Glockenspiel / bell. */
  bell(t: number, midi: number, vol = 0.15, rev = 0.3, echo = 0.15) {
    const f = hz(midi);
    const out = this.out('music', vol, rev, echo);
    const parts: [number, number, number][] = [
      [1, 1, 1.4],
      [2.76, 0.45, 0.55],
      [5.4, 0.22, 0.25],
      [8.93, 0.1, 0.12],
    ];
    for (const [ratio, amp, decay] of parts) {
      const g = this.ctx.createGain();
      this.env(g.gain, t, amp, 0.002, decay);
      this.osc('sine', f * ratio, t, t + decay + 0.05, g);
      g.connect(out);
    }
  }

  /** Whistle: pure tone with a little scoop into the note and a delayed vibrato. */
  whistle(t: number, midi: number, len: number, vol = 0.12, rev = 0.3, echo = 0.2) {
    const f = hz(midi);
    const out = this.out('music', vol, rev, echo);
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(1, t + 0.035);
    amp.gain.setValueAtTime(1, t + Math.max(0.04, len - 0.06));
    amp.gain.linearRampToValueAtTime(0, t + len + 0.04);
    const o = this.osc('sine', f * 0.96, t, t + len + 0.1, amp);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 5.6;
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(f * 0.007, t + Math.min(0.35, len));
    lfo.connect(depth).connect(o.frequency);
    lfo.start(t);
    lfo.stop(t + len + 0.1);
    amp.connect(out);
  }

  /** Synth lead: two detuned oscillators, filter sweep, delayed vibrato. */
  lead(t: number, midi: number, len: number, o: { vol?: number; cutoff?: number; rev?: number; echo?: number; type?: OscillatorType } = {}) {
    const { vol = 0.1, cutoff = 2400, rev = 0.25, echo = 0.3, type = 'sawtooth' } = o;
    const f = hz(midi);
    const out = this.out('music', vol, rev, echo);
    const fl = this.ctx.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.setValueAtTime(cutoff * 1.8, t);
    fl.frequency.setTargetAtTime(cutoff, t, 0.08);
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(1, t + 0.012);
    amp.gain.setValueAtTime(1, t + Math.max(0.02, len - 0.05));
    amp.gain.linearRampToValueAtTime(0, t + len + 0.08);
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 5.2;
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(0.4, len));
    lfo.connect(depth);
    for (const det of [-7, 7]) {
      const x = this.osc(type, f, t, t + len + 0.12, fl);
      x.detune.value = det;
      depth.connect(x.frequency);
    }
    lfo.start(t);
    lfo.stop(t + len + 0.12);
    fl.connect(amp).connect(out);
  }

  /** Short filtered-saw pluck, for arpeggios. */
  arp(t: number, midi: number, vol = 0.07, echo = 0.35) {
    const out = this.out('music', vol, 0.2, echo);
    const fl = this.ctx.createBiquadFilter();
    fl.type = 'lowpass';
    fl.Q.value = 4;
    fl.frequency.setValueAtTime(4200, t);
    fl.frequency.exponentialRampToValueAtTime(500, t + 0.18);
    const g = this.ctx.createGain();
    this.env(g.gain, t, 1, 0.003, 0.24);
    this.osc('sawtooth', hz(midi), t, t + 0.3, fl);
    this.osc('square', hz(midi), t, t + 0.3, fl).detune.value = 5;
    fl.connect(g).connect(out);
  }

  /** Sustained chord. `reed` sounds like a harmonium. */
  pad(t: number, midis: number[], len: number, o: { vol?: number; cutoff?: number; attack?: number; rev?: number; reed?: boolean } = {}) {
    const { vol = 0.04, cutoff = 1100, attack = 0.25, rev = 0.35, reed = false } = o;
    const out = this.out('music', vol, rev);
    const fl = this.ctx.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.value = cutoff;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(1, t + attack);
    amp.gain.setValueAtTime(1, t + Math.max(attack, len - 0.1));
    amp.gain.linearRampToValueAtTime(0, t + len + 0.25);
    for (const m of midis)
      for (const det of [-8, 8]) {
        const x = this.osc(reed && det > 0 ? 'square' : 'sawtooth', hz(m), t, t + len + 0.3, fl);
        x.detune.value = det;
      }
    fl.connect(amp).connect(out);
  }

  bass(t: number, midi: number, len: number, o: { vol?: number; kind?: 'round' | 'saw' } = {}) {
    const { vol = 0.35, kind = 'round' } = o;
    const out = this.out('music', vol);
    const fl = this.ctx.createBiquadFilter();
    fl.type = 'lowpass';
    if (kind === 'saw') {
      fl.frequency.setValueAtTime(1100, t);
      fl.frequency.setTargetAtTime(380, t, 0.06);
    } else fl.frequency.value = 700;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(1, t + 0.006);
    amp.gain.setTargetAtTime(0.6, t + 0.006, 0.25);
    amp.gain.setValueAtTime(0.6, t + Math.max(0.01, len - 0.04));
    amp.gain.linearRampToValueAtTime(0, t + len + 0.04);
    this.osc('sine', hz(midi), t, t + len + 0.1, fl);
    this.osc(kind === 'saw' ? 'sawtooth' : 'triangle', hz(midi), t, t + len + 0.1, fl);
    fl.connect(amp).connect(out);
  }

  /** 808 bass: long sine boom with saturation; can glide into the next note. */
  b808(t: number, midi: number, len: number, o: { vol?: number; glideTo?: number } = {}) {
    const { vol = 0.5, glideTo } = o;
    const out = this.out('music', vol);
    const shaper = this.ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(2.2 * x) / Math.tanh(2.2);
    }
    shaper.curve = curve;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(1, t + 0.004);
    amp.gain.setTargetAtTime(0.0001, t + 0.004, Math.max(0.25, len * 0.7));
    const rel = this.release(t + len, 0.05);
    const o1 = this.osc('sine', hz(midi), t, t + len + 0.1, shaper);
    if (glideTo !== undefined) {
      o1.frequency.setValueAtTime(hz(midi), t + len * 0.55);
      o1.frequency.exponentialRampToValueAtTime(hz(glideTo), t + len * 0.95);
    }
    shaper.connect(amp).connect(rel).connect(out);
  }
}
