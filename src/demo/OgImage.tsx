import { toBlob } from 'html-to-image';
import { useMemo, useRef, useState } from 'react';
import { PRODUCT_NAME, SITE_DOMAIN } from '../config';
import { makeNameFn } from '../story/format';
import { buildSlides } from '../story/slides';
import { demoStats } from './demoChat';

/**
 * Dev only (/?og): draws the link-preview image (1200×630) and the home-screen icon from the real
 * card design, and saves them into public/ through the dev server. Not part of the production build.
 */
export default function OgImage() {
  const og = useRef<HTMLDivElement>(null);
  const icon = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState('');
  const cards = useMemo(() => {
    const all = buildSlides(demoStats());
    return ['carried', 'report', 'night'].map((id) => all.find((s) => s.id === id)!);
  }, []);
  const n = makeNameFn(false);

  const save = async () => {
    await document.fonts.ready;
    for (const [el, name, w, h] of [
      [og.current!, 'og.png', 1200, 630],
      [icon.current!, 'apple-touch-icon.png', 180, 180],
    ] as const) {
      await toBlob(el, { width: w, height: h, pixelRatio: 1, cacheBust: true }); // first pass loads fonts
      const blob = await toBlob(el, { width: w, height: h, pixelRatio: 1 });
      const r = await fetch(`/__dev/save?name=${name}`, { method: 'POST', body: blob });
      if (!r.ok) return setStatus(`failed: ${name}`);
    }
    setStatus('saved og.png and apple-touch-icon.png to public/');
  };

  return (
    <div style={{ padding: 20 }}>
      <button className="btn" id="save-og" onClick={save}>
        Save to public/
      </button>{' '}
      <span id="og-status">{status}</span>
      <div style={{ height: 16 }} />
      <div ref={og} className="og">
        <div className="og-text">
          <div className="brand">{PRODUCT_NAME}</div>
          <div className="og-h1">
            Your group's 2026, <span className="hl">exposed.</span>
          </div>
          <div className="og-sub">Who carried the chat, who deletes everything, who's up at 2 AM.</div>
          <div className="og-domain">{SITE_DOMAIN}</div>
        </div>
        <div className="og-cards">
          {cards.map((c, i) => (
            <div key={c.id} className={`og-card og-card-${i}`}>
              {c.render(n)}
            </div>
          ))}
        </div>
      </div>
      <div style={{ height: 16 }} />
      <div ref={icon} className="og-icon">
        <svg viewBox="0 0 64 64" width="180" height="180">
          <rect width="64" height="64" fill="#121214" />
          <path d="M10 14h44a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H24l-10 9v-9h-4a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4z" fill="#ffb000" />
          <text x="32" y="38.5" textAnchor="middle" fontFamily="Bricolage Grotesque Variable" fontWeight="800" fontSize="21" fill="#121214">
            A+
          </text>
        </svg>
      </div>
    </div>
  );
}
