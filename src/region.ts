/**
 * Two versions of the site: India (Hinglish punchlines, lakh-style numbers) and International (plain English).
 * Picked from the device's time zone, so nothing is looked up online and nothing leaves the browser:
 * a phone set to India time gets the India version. People can switch in the footer, and ?region=in or
 * ?region=intl forces one (handy for testing and sharing).
 */
export type Region = 'in' | 'intl';

const KEY = 'grc:region';
const INDIA_ZONES = new Set(['Asia/Kolkata', 'Asia/Calcutta']);

function detect(): Region {
  if (typeof window === 'undefined') return 'in'; // tests and build scripts
  const forced = new URLSearchParams(window.location.search).get('region');
  if (forced === 'in' || forced === 'intl') return forced;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'in' || saved === 'intl') return saved;
  } catch {
    /* storage blocked: fall through to the time zone */
  }
  try {
    return INDIA_ZONES.has(Intl.DateTimeFormat().resolvedOptions().timeZone) ? 'in' : 'intl';
  } catch {
    return 'intl';
  }
}

export const REGION: Region = detect();
export const IN_INDIA = REGION === 'in';
/** Number and date locale: 1,00,000 in India, 100,000 elsewhere. */
export const LOCALE = IN_INDIA ? 'en-IN' : 'en-US';
/** The India text or the international one. */
export const local = <T,>(india: T, world: T): T => (IN_INDIA ? india : world);

/** Remember the choice and reload, so every card and number is rebuilt in the new version. */
export function setRegion(r: Region) {
  try {
    localStorage.setItem(KEY, r);
  } catch {
    /* private mode: the URL parameter still works */
  }
  const url = new URL(window.location.href);
  url.searchParams.delete('region');
  window.location.href = url.toString();
}
