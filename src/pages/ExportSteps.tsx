import { useState } from 'react';

/*
 * "How to export" as drawn mock-ups of each screen (no real screenshots: no app branding, nothing to go stale).
 * Each step highlights the one thing to tap.
 */
type Row = string | { hit: string };
function Mock({ title, rows, kind = 'menu' }: { title?: string; rows: Row[]; kind?: 'menu' | 'dialog' | 'share' }) {
  return (
    <div className={`mock mock-${kind}`}>
      {title && <div className="mock-title">{title}</div>}
      <div className="mock-rows">
        {rows.map((r, i) =>
          typeof r === 'string' ? (
            <div key={i} className="mock-row">
              {r}
            </div>
          ) : (
            <div key={i} className="mock-row hit">
              {r.hit} <span className="tap">👆</span>
            </div>
          ),
        )}
      </div>
    </div>
  );
}

const STEPS = {
  android: [
    {
      text: (
        <>
          Open the group. Tap <b>⋮</b> (top right) → <b>More</b> → <b>Export chat</b>.
        </>
      ),
      mock: <Mock rows={['Report', 'Exit group', { hit: 'Export chat' }, 'Add shortcut']} />,
    },
    {
      text: (
        <>
          Pick <b>Without media</b>. It's smaller and all we need.
        </>
      ),
      mock: <Mock kind="dialog" title="Include media?" rows={[{ hit: 'Without media' }, 'Include media']} />,
    },
    {
      text: (
        <>
          Save it to <b>Files</b> / <b>Downloads</b> (or Drive). Then come back here and tap <b>Upload chat</b>.
        </>
      ),
      mock: <Mock kind="share" rows={[{ hit: '📁 Files' }, '☁️ Drive', '✉️ Gmail']} />,
    },
  ],
  iphone: [
    {
      text: (
        <>
          Open the group. Tap the <b>group name</b> at the top, scroll down → <b>Export Chat</b>.
        </>
      ),
      mock: <Mock rows={['Starred Messages', 'Disappearing Messages', { hit: 'Export Chat' }, 'Clear Chat']} />,
    },
    {
      text: (
        <>
          Pick <b>Without Media</b>.
        </>
      ),
      mock: <Mock kind="dialog" rows={['Attach Media', { hit: 'Without Media' }, 'Cancel']} />,
    },
    {
      text: (
        <>
          Tap <b>Save to Files</b>. Then come back here, tap <b>Upload chat</b> and pick the <b>.zip</b>. No need to unzip it.
        </>
      ),
      mock: <Mock kind="share" rows={['💬 Messages', '✉️ Mail', { hit: '📁 Save to Files' }]} />,
    },
  ],
};

const guessPlatform = (): 'android' | 'iphone' => (/iPhone|iPad|iPod/.test(navigator.userAgent) ? 'iphone' : 'android');

export function ExportSteps() {
  const [tab, setTab] = useState<'android' | 'iphone'>(guessPlatform);
  return (
    <section className="howto">
      <h2>How to get your chat</h2>
      <div className="tabs" role="tablist">
        {(['android', 'iphone'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
            {t === 'android' ? 'Android' : 'iPhone'}
          </button>
        ))}
      </div>
      <ol className="steps">
        {STEPS[tab].map((s, i) => (
          <li key={tab + i} className="step">
            <div className="step-num">{i + 1}</div>
            <p>{s.text}</p>
            {s.mock}
          </li>
        ))}
      </ol>
    </section>
  );
}
