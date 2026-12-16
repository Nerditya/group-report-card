import type { ReactNode } from 'react';
import { CONTACT_EMAIL, CREATOR, POLICY_UPDATED, PRODUCT_NAME, SITE_DOMAIN } from '../config';
import { REGION, setRegion, type Region } from '../region';

const Mail = () => <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

const PAGES: Record<string, { title: string; body: ReactNode }> = {
  '/privacy': {
    title: 'Privacy policy',
    body: (
      <>
        <p>
          <b>Short version: your chat never leaves your device.</b> {PRODUCT_NAME} has no server that receives chats, no accounts and no database.
        </p>
        <h2>Your chat</h2>
        <p>
          When you pick a chat export, this web page reads it inside your own browser. The stats, the story, the images and the video are all made on your phone or computer. The chat
          is not uploaded, sent or saved anywhere, by us or anyone else. Closing the page removes it from memory.
        </p>
        <p>The images and video you save or share go only where you send them.</p>
        <h2>What your browser keeps</h2>
        <p>Only two settings: whether you turned the music off, and which version of the site you picked (India or International). Nothing from your chat is stored.</p>
        <h2>Analytics</h2>
        <p>
          The site is hosted on Cloudflare Pages. We may use Cloudflare Web Analytics, which counts page visits without cookies and without building a profile of you. No ads, no
          trackers, and we never sell data, because we don't have any.
        </p>
        {CONTACT_EMAIL && (
          <>
            <h2>Questions</h2>
            <p>
              Write to <Mail />.
            </p>
          </>
        )}
        <p className="fineprint" style={{ textAlign: 'left' }}>
          Last updated {POLICY_UPDATED}.
        </p>
      </>
    ),
  },
  '/terms': {
    title: 'Terms of use',
    body: (
      <>
        <p>By using {PRODUCT_NAME} ({SITE_DOMAIN}) you agree to these terms.</p>
        <h2>What this is</h2>
        <p>
          A free, fun recap of your group chat, made in your browser from a chat export you choose. It's for entertainment: stats depend on what your export contains and can be
          imperfect. {PRODUCT_NAME} is not made by, affiliated with, or endorsed by WhatsApp or Meta.
        </p>
        <h2>Your chat, your responsibility</h2>
        <ul>
          <li>Only use chats you are a member of.</li>
          <li>Your friends are in that chat too. Use "Hide names" if someone might not want to be named, and think before you share.</li>
          <li>Don't use the cards to bully, harass or embarrass anyone.</li>
        </ul>
        <h2>No warranty</h2>
        <p>The site is provided as is, free of charge, without any guarantee that it works on every chat or device.</p>
        <p className="fineprint" style={{ textAlign: 'left' }}>
          Last updated {POLICY_UPDATED}.
        </p>
      </>
    ),
  },
};

export const isLegalPath = (p: string) => p.replace(/\/$/, '') in PAGES;

export function LegalPage({ path }: { path: string }) {
  const page = PAGES[path.replace(/\/$/, '')]!;
  document.title = `${page.title} · ${PRODUCT_NAME}`;
  return (
    <main className="legal">
      <a className="brand" href="/">
        {PRODUCT_NAME}
      </a>
      <h1>{page.title}</h1>
      {page.body}
      <Footer />
    </main>
  );
}

/** "Made by Name · Instagram · X", from CREATOR in config.ts. Nothing if no name is set. */
export function Credit({ className = 'credit' }: { className?: string }) {
  if (!CREATOR.name) return null;
  return (
    <p className={className}>
      Made by <b>{CREATOR.name}</b>
      {CREATOR.links.map((l) => (
        <span key={l.url}>
          {' · '}
          <a href={l.url} target="_blank" rel="noopener noreferrer me">
            {l.label}
          </a>
        </span>
      ))}
    </p>
  );
}

const REGIONS: [Region, string][] = [
  ['in', '🇮🇳 India'],
  ['intl', '🌍 International'],
];

/** Picked automatically from the time zone; this lets people change it. */
function RegionSwitch() {
  return (
    <p className="region-switch">
      Version:{' '}
      {REGIONS.map(([r, label], i) => (
        <span key={r}>
          {i > 0 && ' · '}
          {r === REGION ? (
            <b aria-current="true">{label}</b>
          ) : (
            <button type="button" className="linklike" onClick={() => setRegion(r)}>
              {label}
            </button>
          )}
        </span>
      ))}
    </p>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <Credit />
      <nav>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
        {CONTACT_EMAIL && <a href={`mailto:${CONTACT_EMAIL}`}>Contact</a>}
      </nav>
      <RegionSwitch />
      <p>
        {PRODUCT_NAME} is for your WhatsApp group chats. Not made by or affiliated with WhatsApp or Meta.
      </p>
    </footer>
  );
}
