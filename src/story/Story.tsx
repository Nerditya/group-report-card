import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SITE_DOMAIN } from '../config';
import type { Stats } from '../stats/computeStats';
import { canShareImages, CARD_H, CARD_W, cardToPng, download, isIOS, shareFiles, zipFiles } from './exportImage';
import { makeNameFn } from './format';
import { playCard } from './animate';
import { StoryMusic } from './music';
import { buildSlides, outroSlide, slideSeconds } from './slides';

type VideoState = { phase: 'idle' } | { phase: 'making'; pct: number } | { phase: 'ready'; url: string; file: File } | { phase: 'error'; message: string };

export function Story({ stats, onReset }: { stats: Stats; onReset: () => void }) {
  const slides = useMemo(() => buildSlides(stats), [stats]);
  const [hideNames, setHideNames] = useState(false);
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const n = useMemo(() => makeNameFn(hideNames, stats.members.map((m) => m.name)), [hideNames, stats.members]);

  const order = useMemo(() => slides.map((s) => s.id), [slides]);
  const current = order[Math.min(i, order.length - 1)]!;
  const isLast = i === order.length - 1;
  const slide = slides.find((s) => s.id === current)!;

  const go = useCallback((d: number) => setI((x) => Math.max(0, Math.min(order.length - 1, x + d))), [order.length]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      music.start();
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  /* ---------------- Playback: animations, autoplay, music ---------------- */
  const music = useMemo(() => new StoryMusic(), []);
  useEffect(() => {
    music.start(); // plays at once if the upload tap unlocked sound; otherwise the first tap here starts it
    return () => music.stop();
  }, [music]);
  const [muted, setMuted] = useState(music.muted);
  const [video, setVideo] = useState<VideoState>({ phase: 'idle' });

  // Each slide plays its entrance when it comes on screen.
  const stageRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = stageRef.current?.querySelector<HTMLElement>('.card');
    return card ? playCard(card) : undefined;
  }, [current]);

  // Autoplay, like a story: the current segment fills, then the next slide comes. Holding the card pauses.
  // Stops at the last slide, and while anything is open on top.
  const fillRef = useRef<HTMLDivElement | null>(null);
  const held = useRef(false);
  const autoAdvance = !isLast && video.phase === 'idle' && !busy;
  useEffect(() => {
    const fill = fillRef.current;
    if (fill) fill.style.width = autoAdvance ? '0%' : '100%';
    if (!autoAdvance) return;
    const total = slideSeconds(current);
    let elapsed = 0;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      // Capped so a background tab doesn't skip ahead when it comes back.
      if (!held.current) elapsed += Math.min(0.1, (now - last) / 1000);
      last = now;
      if (fill) fill.style.width = `${Math.min(100, (elapsed / total) * 100)}%`;
      if (elapsed >= total) return go(1);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [current, autoAdvance, go]);

  const downAt = useRef(0);
  const onButton = (e: React.PointerEvent) => !!(e.target as HTMLElement).closest('button, a, input, label');

  // Fit the 360×640 card to the screen.
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => setScale(Math.min(1.4, (window.innerWidth - 24) / CARD_W, (window.innerHeight - 170) / CARD_H));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  // Unscaled copies of every card, offscreen, for export.
  const exportRefs = useRef(new Map<string, HTMLDivElement>());

  const render = async (id: string) => {
    const node = exportRefs.current.get(id)?.firstElementChild as HTMLElement | null;
    if (!node) throw new Error('missing card');
    return cardToPng(node);
  };
  const fileName = (id: string, k: number) => `group-report-card-${String(k + 1).padStart(2, '0')}-${id}.png`;

  const saveOne = async () => {
    setBusy('Saving…');
    try {
      download(await render(current), fileName(current, slides.findIndex((s) => s.id === current)));
    } finally {
      setBusy(null);
    }
  };
  /*
   * All images, rendered ahead of time once the last slide is reached. The share sheet only opens
   * straight after a tap, so the images must be ready when the tap comes, not a few seconds later.
   */
  const prepared = useRef<{ key: string; files: Promise<File[]> } | null>(null);
  const filesKey = `${slides.map((s) => s.id).join()}|${hideNames}`;
  const allFiles = (showProgress: boolean): Promise<File[]> => {
    if (prepared.current?.key === filesKey) return prepared.current.files;
    const files = (async () => {
      const out: File[] = [];
      for (const [k, s] of slides.entries()) {
        if (showProgress) setBusy(`Making image ${k + 1} of ${slides.length}…`);
        out.push(new File([await render(s.id)], fileName(s.id, k), { type: 'image/png' }));
      }
      return out;
    })();
    prepared.current = { key: filesKey, files };
    files.catch(() => (prepared.current = null));
    return files;
  };
  useEffect(() => {
    if (isLast) {
      const t = setTimeout(() => allFiles(false).catch(() => {}), 300);
      return () => clearTimeout(t);
    }
  }, [isLast, filesKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // If the share sheet refuses because rendering took too long after the tap, one more tap opens it.
  const [shareAgain, setShareAgain] = useState<{ files: File[]; text: string } | null>(null);
  const openShare = async (files: File[], text: string) => {
    try {
      return await shareFiles(files, text);
    } catch (e) {
      if ((e as Error).name === 'NotAllowedError') {
        setShareAgain({ files, text });
        return true;
      }
      throw e;
    }
  };
  const saveZip = async (files: File[]) => download(await zipFiles(files), 'group-report-card-2026.zip');

  const saveViaShareSheet = isIOS() && canShareImages();
  const saveAll = async () => {
    try {
      const files = await allFiles(true);
      setBusy(null);
      if (!(saveViaShareSheet && (await openShare(files, '')))) await saveZip(files);
    } finally {
      setBusy(null);
    }
  };
  const share = async () => {
    try {
      const files = await allFiles(true);
      setBusy(null);
      const ok = await openShare(files, `Our group's report card is out 😂 Make yours: ${SITE_DOMAIN}`);
      if (!ok) {
        await saveZip(files);
        alert('This browser can’t share images, so we saved them all in a zip instead. Post them from your gallery.');
      }
    } finally {
      setBusy(null);
    }
  };

  /* ---------------- Video export ---------------- */
  const videoAbort = useRef<AbortController | null>(null);
  const lastPct = useRef(-1);
  const startVideo = async () => {
    // The encoder is the biggest part of the app; load it only when someone makes a video.
    const { makeVideo, VideoCanceled, videoSupport } = await import('./video');
    const support = await videoSupport();
    if (!support.ok)
      return setVideo({ phase: 'error', message: 'This browser can’t make videos. Try Chrome, or Safari on iPhone (iOS 16.4 or newer). You can still save the images.' });
    const parts = [...slides, outroSlide].map((s) => ({ el: exportRefs.current.get(s.id)?.firstElementChild as HTMLElement | null, seconds: slideSeconds(s.id) }));
    if (parts.some((p) => !p.el)) return setVideo({ phase: 'error', message: 'Something went wrong. Reload the page and try again.' });
    const ac = new AbortController();
    videoAbort.current = ac;
    lastPct.current = -1;
    setVideo({ phase: 'making', pct: 0 });
    music.duck(true);
    try {
      const blob = await makeVideo(
        parts as { el: HTMLElement; seconds: number }[],
        (f) => {
          const pct = Math.floor(f * 100);
          if (pct !== lastPct.current && !ac.signal.aborted) setVideo({ phase: 'making', pct: (lastPct.current = pct) });
        },
        ac.signal,
      );
      if (ac.signal.aborted) return;
      setVideo({ phase: 'ready', url: URL.createObjectURL(blob), file: new File([blob], 'group-report-card-2026.mp4', { type: 'video/mp4' }) });
    } catch (e) {
      if (e instanceof VideoCanceled || ac.signal.aborted) return;
      setVideo({ phase: 'error', message: e instanceof Error ? e.message : 'Could not make the video.' });
    }
  };
  const closeVideo = () => {
    videoAbort.current?.abort();
    if (video.phase === 'ready') URL.revokeObjectURL(video.url);
    setVideo({ phase: 'idle' });
    music.duck(false);
  };
  const saveVideo = async () => {
    if (video.phase !== 'ready') return;
    // iPhone: the share sheet's "Save Video" puts it in Photos. Elsewhere: a normal download.
    if (!(isIOS() && (await openShare([video.file], '')))) download(video.file, video.file.name);
  };
  const shareVideo = async () => {
    if (video.phase !== 'ready') return;
    const ok = await openShare([video.file], `Our group's year in one video 😂 Make yours: ${SITE_DOMAIN}`);
    if (!ok) {
      download(video.file, video.file.name);
      alert('This browser can’t share videos, so we saved it instead. Post it from your gallery.');
    }
  };

  return (
    <div className="story" onPointerDown={() => music.start()}>
      <div className="progress">
        {order.map((id, k) => (
          <div key={id} className={`seg ${k < i ? 'seg-done' : ''}`}>
            {k === i && (
              <div
                className="seg-fill"
                ref={(el) => {
                  fillRef.current = el;
                }}
              />
            )}
          </div>
        ))}
      </div>
      <div className="story-top">
        <button className="link" onClick={onReset}>
          ← New chat
        </button>
        <div className="story-tools">
          <button
            className="link sound"
            aria-label={muted ? 'Turn music on' : 'Turn music off'}
            onClick={() => {
              music.setMuted(!muted);
              setMuted(!muted);
            }}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <label className="toggle">
            <input type="checkbox" checked={hideNames} onChange={(e) => setHideNames(e.target.checked)} /> Hide names
          </label>
        </div>
      </div>

      {/* Tap left third = back, rest = forward; hold = pause. */}
      <div
        className="stage"
        ref={stageRef}
        style={{ width: CARD_W * scale, height: CARD_H * scale }}
        onPointerDown={(e) => {
          if (onButton(e)) return;
          downAt.current = performance.now();
          held.current = true;
        }}
        onPointerUp={(e) => {
          held.current = false;
          if (onButton(e) || !downAt.current) return;
          const quick = performance.now() - downAt.current < 300;
          downAt.current = 0;
          if (!quick) return;
          const r = e.currentTarget.getBoundingClientRect();
          go(e.clientX - r.left < r.width * 0.32 ? -1 : 1);
        }}
        onPointerCancel={() => (held.current = false)}
        onPointerLeave={() => (held.current = false)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="stage-inner" style={{ transform: `scale(${scale})` }}>
          {slide.render(n)}
        </div>
      </div>

      <div className="actions">
        <button className="btn" onClick={saveOne} disabled={!!busy}>
          Save image
        </button>
        {isLast && (
          <>
            <button className="btn btn-hot" onClick={startVideo} disabled={!!busy}>
              🎬 Make video
            </button>
            <button className="btn" onClick={saveAll} disabled={!!busy}>
              {saveViaShareSheet ? 'Save all' : 'Save all (zip)'}
            </button>
            <button className="btn" onClick={share} disabled={!!busy}>
              Share images
            </button>
          </>
        )}
      </div>
      {busy && <div className="busy">{busy}</div>}
      {shareAgain && (
        <button
          className="btn btn-hot"
          onClick={() => {
            const s = shareAgain;
            setShareAgain(null);
            shareFiles(s.files, s.text).catch(() => {});
          }}
        >
          Images ready · tap to open
        </button>
      )}
      {video.phase !== 'idle' && (
        <div className="overlay">
          <div className="sheet video-sheet">
            {video.phase === 'making' && (
              <>
                <h3>Making your video…</h3>
                <div className="loadbar loadbar-light">
                  <span style={{ width: `${video.pct}%` }} />
                </div>
                <p className="fineprint" style={{ textAlign: 'left' }}>
                  {video.pct}% · keep this page open. It's made on your phone; nothing is uploaded.
                </p>
                <button className="btn btn-ghost" onClick={closeVideo}>
                  Cancel
                </button>
              </>
            )}
            {video.phase === 'ready' && (
              <>
                <video className="video-preview" src={video.url} controls autoPlay playsInline />
                <div className="btn-row">
                  <button className="btn btn-ghost" onClick={saveVideo}>
                    Save video
                  </button>
                  <button className="btn btn-hot" onClick={shareVideo}>
                    Share to WhatsApp
                  </button>
                </div>
                <button className="link video-close" onClick={closeVideo}>
                  Close
                </button>
              </>
            )}
            {video.phase === 'error' && (
              <>
                <h3>Couldn't make the video</h3>
                <p>{video.message}</p>
                <button className="btn btn-ghost" onClick={closeVideo}>
                  OK
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <div className="offscreen" aria-hidden>
        {[...slides, outroSlide].map((s) => (
          <div
            key={s.id}
            ref={(el) => {
              if (el) exportRefs.current.set(s.id, el);
              else exportRefs.current.delete(s.id);
            }}
          >
            {s.render(n)}
          </div>
        ))}
      </div>
    </div>
  );
}
