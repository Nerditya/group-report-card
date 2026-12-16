import { LOCALE } from '../region';
/**
 * Slide animations, driven by a clock instead of CSS keyframes.
 *
 * `applyFrame(card, t)` puts a rendered card into its state at `t` seconds after the slide appears.
 * The live story calls it every animation frame; the video export calls it once per video frame and
 * snapshots the card. Same function, so the video looks exactly like the story.
 *
 * The choreography is generic: the kicker pops in, then each block of the card body (or each item of a
 * list: bubbles, bars, report-card rows, roasts…) enters in turn. Numbers marked `data-count` count up,
 * bars grow. Slides need no per-slide animation code.
 */

/** Containers whose children enter one by one instead of all at once. */
const LISTS = ['stack', 'bars', 'rows', 'roasts', 'awards', 'months', 'rc'];

const KICKER_AT = 0.05;
const FIRST_BEAT = 0.35;
const BEAT_DUR = 0.5;
const MAX_STAGGER = 0.16;
/** All beats start within this window, however many there are. */
const STAGGER_WINDOW = 1.5;
const COUNT_DUR = 1.0;
const BAR_DELAY = 0.15;
const BAR_DUR = 0.7;
const HOUR_STAGGER = 0.025;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const easeBack = (x: number) => {
  const c = 1.7;
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
};
const progress = (t: number, start: number, dur: number) => clamp01((t - start) / dur);

interface Plan {
  kicker: HTMLElement | null;
  beats: { el: HTMLElement; start: number }[];
  quiet: HTMLElement[];
  end: number;
}

const plans = new WeakMap<HTMLElement, Plan>();

function plan(card: HTMLElement): Plan {
  const cached = plans.get(card);
  if (cached && cached.beats.every((b) => b.el.isConnected)) return cached;

  const els: HTMLElement[] = [];
  const body = card.querySelector<HTMLElement>('.card-body');
  for (const child of Array.from(body?.children ?? []) as HTMLElement[]) {
    if (LISTS.some((c) => child.classList.contains(c)) && child.children.length > 1) els.push(...(Array.from(child.children) as HTMLElement[]));
    else els.push(child);
  }
  const step = Math.min(MAX_STAGGER, STAGGER_WINDOW / Math.max(1, els.length));
  const beats = els.map((el, k) => ({ el, start: FIRST_BEAT + k * step }));

  // Longest-running effect decides when the slide stops moving.
  let end = FIRST_BEAT + BEAT_DUR;
  for (const b of beats) {
    let e = b.start + BEAT_DUR;
    if (b.el.querySelector('[data-count]') || b.el.hasAttribute('data-count')) e = Math.max(e, b.start + COUNT_DUR);
    if (b.el.querySelector('.bar')) e = Math.max(e, b.start + BAR_DELAY + BAR_DUR);
    if (b.el.classList.contains('hours')) e = Math.max(e, b.start + 24 * HOUR_STAGGER + BAR_DUR);
    end = Math.max(end, e);
  }
  const p: Plan = {
    kicker: card.querySelector<HTMLElement>('.kicker-bubble'),
    beats,
    quiet: Array.from(card.querySelectorAll<HTMLElement>('.card-foot > *')),
    end,
  };
  plans.set(card, p);
  return p;
}

/** Seconds until the card stops moving. */
export const animationEnd = (card: HTMLElement) => plan(card).end;

function set(el: HTMLElement, opacity: number, transform: string) {
  // At rest, remove inline styles entirely so the card is exactly its static design.
  if (opacity >= 1 && transform === '') {
    el.style.opacity = '';
    el.style.transform = '';
    return;
  }
  el.style.opacity = String(opacity);
  el.style.transform = transform;
}

function enter(el: HTMLElement, p: number) {
  const e = easeOut(p);
  if (el.classList.contains('bubble') || el.classList.contains('quote-wrap') || el.classList.contains('award')) {
    const right = el.classList.contains('bubble-right');
    el.style.transformOrigin = right ? '100% 100%' : '0% 100%';
    const s = 0.82 + 0.18 * easeBack(p);
    set(el, e, p >= 1 ? '' : `translateY(${(1 - e) * 10}px) scale(${s})`);
  } else if (el.classList.contains('rc-row') || el.classList.contains('bar-row') || el.classList.contains('row') || el.classList.contains('month')) {
    set(el, e, p >= 1 ? '' : `translateX(${(1 - e) * -18}px)`);
  } else if (el.classList.contains('big') || el.classList.contains('hero-name') || el.classList.contains('emoji-row')) {
    const s = 0.7 + 0.3 * easeBack(p);
    el.style.transformOrigin = '0% 60%';
    set(el, e, p >= 1 ? '' : `scale(${s})`);
  } else {
    set(el, e, p >= 1 ? '' : `translateY(${(1 - e) * 16}px)`);
  }
}

const fmt = new Intl.NumberFormat(LOCALE);

function countUp(el: HTMLElement, p: number) {
  const target = Number(el.dataset.count);
  if (!Number.isFinite(target)) return;
  el.textContent = p >= 1 ? fmt.format(target) : fmt.format(Math.round(target * easeOut(p)));
}

/** Puts `card` into its animated state at `t` seconds. `t = Infinity` = final, static design. */
export function applyFrame(card: HTMLElement, t: number) {
  const p = plan(card);

  if (p.kicker) {
    const k = progress(t, KICKER_AT, 0.4);
    p.kicker.style.transformOrigin = '0% 50%';
    set(p.kicker, easeOut(k), k >= 1 ? '' : `scale(${0.6 + 0.4 * easeBack(k)})`);
  }
  for (const q of p.quiet) set(q, easeOut(progress(t, 0.2, 0.5)), '');

  for (const { el, start } of p.beats) {
    enter(el, progress(t, start, BEAT_DUR));

    const counts = el.hasAttribute('data-count') ? [el] : Array.from(el.querySelectorAll<HTMLElement>('[data-count]'));
    for (const c of counts) countUp(c, progress(t, start, COUNT_DUR));

    for (const bar of Array.from(el.querySelectorAll<HTMLElement>('.bar'))) {
      const b = easeOut(progress(t, start + BAR_DELAY, BAR_DUR));
      bar.style.transformOrigin = '0% 50%';
      bar.style.transform = b >= 1 ? '' : `scaleX(${b})`;
    }
    if (el.classList.contains('hours')) {
      Array.from(el.children).forEach((h, k) => {
        const b = easeOut(progress(t, start + k * HOUR_STAGGER, BAR_DUR));
        (h as HTMLElement).style.transformOrigin = '50% 100%';
        (h as HTMLElement).style.transform = b >= 1 ? '' : `scaleY(${b})`;
      });
    }
  }
}

/** Plays a card's entrance on screen. Returns a stop function. Reduced motion: shows the final state. */
export function playCard(card: HTMLElement): () => void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    applyFrame(card, Infinity);
    return () => {};
  }
  plans.delete(card);
  const t0 = performance.now();
  const end = animationEnd(card);
  let raf = 0;
  const tick = () => {
    const t = (performance.now() - t0) / 1000;
    applyFrame(card, t);
    if (t <= end) raf = requestAnimationFrame(tick);
  };
  applyFrame(card, 0);
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf);
    applyFrame(card, Infinity);
  };
}
