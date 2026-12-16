import { zipSync } from 'fflate';
import { toBlob } from 'html-to-image';

export const CARD_W = 360;
export const CARD_H = 640;
const SCALE = 3; // 360×640 → 1080×1920

/**
 * How many lines a text box takes on the page. A new line starts more than half a line below the last
 * one; big headings have tight line spacing, so their lines overlap and can't be told apart by edges.
 */
function lineCount(el: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0).sort((a, b) => a.top - b.top);
  let lines = 0;
  let lastTop = -Infinity;
  for (const r of rects) {
    if (r.top - lastTop > r.height / 2) {
      lines++;
      lastTop = r.top;
    }
  }
  return lines;
}

/**
 * The image renderer draws text a hair wider than the page does. Pills and bubbles are exactly as wide
 * as their text, so in the image a one-line label tips onto a second line, usually leaving an emoji on
 * a line of its own. This pins every text that is on one line on the page to one line in the image.
 * Call it with the card in its final state (animations finished); it returns the undo.
 */
export function holdLines(card: HTMLElement): () => void {
  const held: HTMLElement[] = [];
  for (const el of card.querySelectorAll<HTMLElement>('*')) {
    const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
    if (!hasText || getComputedStyle(el).whiteSpace === 'nowrap' || lineCount(el) !== 1) continue;
    el.style.whiteSpace = 'nowrap';
    held.push(el);
  }
  return () => held.forEach((el) => (el.style.whiteSpace = ''));
}

/** Renders a card element to a 1080×1920 PNG. */
export async function cardToPng(node: HTMLElement): Promise<Blob> {
  await document.fonts.ready;
  const opts = { width: CARD_W, height: CARD_H, pixelRatio: SCALE, cacheBust: true };
  const release = holdLines(node);
  try {
    // First pass warms html-to-image's font/image cache; Safari often drops fonts on the very first render.
    await toBlob(node, opts);
    const blob = await toBlob(node, opts);
    if (!blob) throw new Error('Could not render image');
    return blob;
  } finally {
    release();
  }
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

/**
 * All images in one .zip. Browsers let a page start only one download per tap, so several
 * separate downloads get blocked; one zip always goes through. PNGs are already compressed: store only.
 */
export async function zipFiles(files: File[]): Promise<Blob> {
  const entries: Record<string, Uint8Array> = {};
  for (const f of files) entries[f.name] = new Uint8Array(await f.arrayBuffer());
  return new Blob([zipSync(entries, { level: 0 })], { type: 'application/zip' });
}

/** iPhone/iPad: the share sheet's "Save N Images" puts them straight into Photos. */
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const canShareImages = () => {
  try {
    return Boolean(navigator.canShare?.({ files: [new File([new Uint8Array(1)], 'x.png', { type: 'image/png' })] }));
  } catch {
    return false;
  }
};

/** Web Share with image files (opens the share sheet → WhatsApp). Returns false if unsupported. */
export async function shareFiles(files: File[], text: string): Promise<boolean> {
  const data: ShareData = { files, text };
  if (!navigator.canShare?.(data)) return false;
  try {
    await navigator.share(data);
  } catch (e) {
    if ((e as Error).name !== 'AbortError') throw e;
  }
  return true;
}
