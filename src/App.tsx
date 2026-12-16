import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { PRODUCT_NAME } from './config';
import { local } from './region';
import { demoStats } from './demo/demoChat';
import { ExportSteps } from './pages/ExportSteps';
import { Credit, Footer, isLegalPath, LegalPage } from './pages/Legal';
import { unlockAudio } from './story/music';
import { buildSlides } from './story/slides';
import { makeNameFn } from './story/format';
import type { DateOrder } from './parser/types';
import type { Stats } from './stats/computeStats';
import { Story } from './story/Story';
import { analyze, type AnalyzeResponse, type Stage } from './worker/analyze';

const OgImage = import.meta.env.DEV ? lazy(() => import('./demo/OgImage')) : null;
const MusicPicker = import.meta.env.DEV ? lazy(() => import('./demo/MusicPicker')) : null;

type Screen =
  | { kind: 'home' }
  | { kind: 'working'; stage: Stage | 'start' }
  | { kind: 'error'; message: string }
  | { kind: 'tooFew'; count: number }
  | { kind: 'askOrder'; bytes: ArrayBuffer }
  | { kind: 'story'; stats: Stats; capped: boolean };

export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'home' });

  const run = async (bytes: ArrayBuffer, dateOrder?: DateOrder) => {
    setScreen({ kind: 'working', stage: 'start' });
    const copy = bytes.slice(0); // the worker takes ownership of what we send
    const res: AnalyzeResponse = await analyze({ bytes, dateOrder }, (stage) => setScreen({ kind: 'working', stage }));
    if (!res.ok) return setScreen({ kind: 'error', message: res.error });
    if (res.dateOrderAmbiguous && !dateOrder) return setScreen({ kind: 'askOrder', bytes: copy });
    if (res.tooFew || !res.stats) return setScreen({ kind: 'tooFew', count: res.yearMessages });
    setScreen({ kind: 'story', stats: res.stats, capped: res.stats.likelyCapped });
  };

  // Dev: /?dev loads the export named by DEV_CHAT in .env.local.
  useEffect(() => {
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('dev')) {
      fetch('/__dev/chat')
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('Set DEV_CHAT in .env.local'))))
        .then((b) => run(b))
        .catch((e: Error) => setScreen({ kind: 'error', message: e.message }));
    }
  }, []);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 200 * 1024 * 1024) return setScreen({ kind: 'error', message: 'That file is very big. Export the chat "Without media" and try again.' });
    if (/\.(jpe?g|png|webp|heic|mp4|opus|pdf)$/i.test(f.name))
      return setScreen({ kind: 'error', message: "That's not a chat export. Pick the .txt or .zip file you got from Export chat." });
    run(await f.arrayBuffer());
  };

  if (isLegalPath(location.pathname)) return <LegalPage path={location.pathname} />;
  if (MusicPicker && new URLSearchParams(location.search).has('music'))
    return (
      <Suspense>
        <MusicPicker />
      </Suspense>
    );
  if (OgImage && new URLSearchParams(location.search).has('og'))
    return (
      <Suspense>
        <OgImage />
      </Suspense>
    );

  switch (screen.kind) {
    case 'story':
      return (
        <>
          {screen.capped && <div className="tip">Tip: this looks like a cut-off Android export. On iPhone, exports include everything still on the phone.</div>}
          <Story stats={screen.stats} onReset={() => setScreen({ kind: 'home' })} />
        </>
      );
    case 'working': {
      const pct = { start: 8, reading: 25, parsing: 55, counting: 85 }[screen.stage];
      return (
        <Center>
          <div className="loadbar">
            <span style={{ width: `${pct}%` }} />
          </div>
          <p>{screen.stage === 'counting' ? 'Counting who carried the chat…' : 'Reading your chat…'}</p>
          <p className="fineprint">🔒 It never leaves your phone.</p>
        </Center>
      );
    }
    case 'error':
      return (
        <Center>
          <h2>Hmm, that didn't work</h2>
          <p>{screen.message}</p>
          <button className="btn btn-ink" onClick={() => setScreen({ kind: 'home' })}>
            Try another file
          </button>
        </Center>
      );
    case 'tooFew':
      return (
        <Center>
          <h2>Thoda aur chat karo 😅</h2>
          <p>We found only {screen.count} messages from 2026. A report card needs at least 300, so this group isn't ready yet.</p>
          <button className="btn btn-ink" onClick={() => setScreen({ kind: 'home' })}>
            Try another group
          </button>
        </Center>
      );
    case 'askOrder':
      return (
        <Center>
          <h2>Quick question</h2>
          <p>How does your phone write the date for 5 June?</p>
          <div className="stack-btns">
            <button className="btn btn-ink" onClick={() => (unlockAudio(), run(screen.bytes, 'DMY'))}>
              05/06 (day first)
            </button>
            <button className="btn btn-ink" onClick={() => (unlockAudio(), run(screen.bytes, 'MDY'))}>
              06/05 (month first)
            </button>
          </div>
        </Center>
      );
    default:
      return <Home onFile={onFile} />;
  }
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="center">{children}</div>;
}

function Home({ onFile }: { onFile: (f: File | undefined) => void }) {
  const upload = (
    <label className="btn btn-hot upload" onClick={unlockAudio}>
      Upload chat
      <input type="file" accept=".txt,.zip,text/plain,application/zip" hidden onChange={(e) => onFile(e.target.files?.[0])} />
    </label>
  );
  return (
    <main className="home">
      <div className="brand">{PRODUCT_NAME}</div>
      <Credit className="byline" />
      <h1>
        Your group's 2026, <span className="hl">exposed.</span>
      </h1>
      <p className="sub">Who carried the chat, who only says good morning, who deletes everything. A funny story for your WhatsApp group chats, ready to post back in the group.</p>

      <Samples />

      <p className="privacy">🔒 Your chat stays on your phone.</p>
      {upload}
      <p className="fineprint">Free · takes 5 seconds</p>

      <ExportSteps />
      {upload}

      <section className="pricing">
        <h2>What you get</h2>
        <div className="plan">
          <p>
            An animated story with music: who carried the chat, night owls, the comedian, the delete-button expert, the group's words, and a report card that grades everyone.
          </p>
          <p>Save it as images or as one video with music, ready for WhatsApp status or the group itself.</p>
        </div>
        <p className="fineprint">Free · no sign-up · no app to install</p>
      </section>

      <section className="faq">
        <h2>Questions</h2>
        <details>
          <summary>Is my chat uploaded anywhere?</summary>
          <p>
            No. Everything runs inside your browser, on your own phone or computer. There's no server that receives chats. <a href="/privacy">Details</a>.
          </p>
        </details>
        <details>
          <summary>Is it really free?</summary>
          <p>Yes. No sign-up, no payment, no catch.</p>
        </details>
        <details>
          <summary>{local('Does it work with Hindi and Hinglish chats?', 'Does it work with chats in other languages?')}</summary>
          <p>
            {local(
              'Yes. Word stats understand Hinglish and Devanagari.',
              'Yes. Messages, members, times and media are counted in any language. The group\'s top words work best in English and Hindi.',
            )}
          </p>
        </details>
        <details>
          <summary>My story only covers a few months. Why?</summary>
          <p>
            Android exports only the most recent ~40,000 messages, so busy groups get part of the year. On iPhone, exports include everything still on the phone. Your story says which
            months it covers.
          </p>
        </details>
        <details>
          <summary>Will my friends see it?</summary>
          <p>Only if you share it. Turn on "Hide names" to show initials instead of names on every card.</p>
        </details>
      </section>

      <Footer />
    </main>
  );
}

/** Three cards from a made-up group, so people see what they're getting before exporting anything. */
function Samples() {
  const slides = useMemo(() => {
    const all = buildSlides(demoStats());
    return ['report', 'carried', 'night'].map((id) => all.find((s) => s.id === id)).filter((s) => s !== undefined);
  }, []);
  const n = useMemo(() => makeNameFn(false), []);
  return (
    <div className="samples" aria-label="Sample cards from a made-up group">
      {slides.map((s) => (
        <div className="sample" key={s.id}>
          <div className="sample-inner">{s.render(n)}</div>
        </div>
      ))}
      <p className="samples-note">Sample cards · made-up group</p>
    </div>
  );
}
