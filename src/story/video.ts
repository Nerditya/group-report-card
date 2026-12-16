import { getFontEmbedCSS, toCanvas } from 'html-to-image';
import { AudioBufferSource, BufferTarget, CanvasSource, canEncodeAudio, canEncodeVideo, Mp4OutputFormat, Output, QUALITY_HIGH } from 'mediabunny';
import { animationEnd, applyFrame } from './animate';
import { CARD_H, CARD_W, holdLines } from './exportImage';
import { renderSong } from './music';

/**
 * The whole story as one MP4 (H.264 + AAC, what WhatsApp plays), made in the browser.
 *
 * Each slide's entrance is snapshotted frame by frame with the same `applyFrame` the live story uses,
 * then the slide holds still for the rest of its time. Slides crossfade. The soundtrack is the same
 * synthesized song as the story. Nothing is uploaded.
 */

export const VIDEO_W = CARD_W * 2; // 720×1280: sharp on phones, quick to make
export const VIDEO_H = CARD_H * 2;
/** Frames per second while a slide animates; static stretches are held frames. */
const ANIM_FPS = 24;
const HOLD_STEP = 0.5;
const CROSSFADE = 0.3;

export interface VideoSlide {
  /** A rendered `.card` element (offscreen, unscaled). */
  el: HTMLElement;
  seconds: number;
}

export type VideoSupport = { ok: true; audio: 'aac' | 'opus' | null } | { ok: false };

export async function videoSupport(): Promise<VideoSupport> {
  if (typeof VideoEncoder === 'undefined') return { ok: false };
  if (!(await canEncodeVideo('avc', { width: VIDEO_W, height: VIDEO_H }))) return { ok: false };
  const audio = (await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48_000 }))
    ? 'aac'
    : (await canEncodeAudio('opus', { numberOfChannels: 2, sampleRate: 48_000 }))
      ? 'opus'
      : null;
  return { ok: true, audio };
}

export class VideoCanceled extends Error {}

export async function makeVideo(slides: VideoSlide[], onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<Blob> {
  const support = await videoSupport();
  if (!support.ok) throw new Error('This browser can’t make videos. Try Chrome, or Safari on iPhone (iOS 16.4+).');

  const canvas = document.createElement('canvas');
  canvas.width = VIDEO_W;
  canvas.height = VIDEO_H;
  const g = canvas.getContext('2d')!;

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: 'avc', quality: QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: ANIM_FPS });
  const audio = support.audio ? new AudioBufferSource({ codec: support.audio, quality: QUALITY_HIGH }) : null;
  if (audio) output.addAudioTrack(audio);
  await output.start();

  const total = slides.reduce((a, s) => a + s.seconds, 0);
  const releases: (() => void)[] = [];
  try {
    await document.fonts.ready;
    // Embedding the font once (not per frame) is what makes frame-by-frame snapshots fast enough.
    const fontEmbedCSS = await getFontEmbedCSS(slides[0]!.el);
    const snap = (el: HTMLElement) => toCanvas(el, { width: CARD_W, height: CARD_H, pixelRatio: VIDEO_W / CARD_W, fontEmbedCSS, cacheBust: false });

    let at = 0;
    let prev: HTMLCanvasElement | null = null;
    for (const s of slides) {
      // Measure lines with the slide finished (numbers counted up), then animate from the start.
      applyFrame(s.el, Infinity);
      releases.push(holdLines(s.el));
      const moving = Math.min(animationEnd(s.el), s.seconds);
      const frames = Math.ceil(moving * ANIM_FPS);
      for (let f = 0; f < frames; f++) {
        if (signal?.aborted) throw new VideoCanceled();
        const t = f / ANIM_FPS;
        applyFrame(s.el, t);
        const frame = await snap(s.el);
        if (prev && t < CROSSFADE) {
          g.globalAlpha = 1;
          g.drawImage(prev, 0, 0, VIDEO_W, VIDEO_H);
          g.globalAlpha = t / CROSSFADE;
        }
        g.drawImage(frame, 0, 0, VIDEO_W, VIDEO_H);
        g.globalAlpha = 1;
        await video.add(at + t, 1 / ANIM_FPS);
        onProgress(((at + t) / total) * 0.92);
      }
      applyFrame(s.el, Infinity);
      const still = await snap(s.el);
      g.drawImage(still, 0, 0, VIDEO_W, VIDEO_H);
      for (let t = frames / ANIM_FPS; t < s.seconds - 1e-6; t += HOLD_STEP) await video.add(at + t, Math.min(HOLD_STEP, s.seconds - t));
      prev = still;
      at += s.seconds;
    }

    if (audio) {
      onProgress(0.94);
      await audio.add(await renderSong(total));
    }
    onProgress(0.97);
    await output.finalize();
    onProgress(1);
    return new Blob([output.target.buffer!], { type: 'video/mp4' });
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  } finally {
    for (const s of slides) applyFrame(s.el, Infinity);
    for (const release of releases) release();
  }
}
