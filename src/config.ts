/** Product config. Everything runs in the browser; there is no server. */
export const PRODUCT_NAME = 'Group Report Card';
/** Watermark on every card and the address in link previews. */
export const SITE_DOMAIN = 'group-report-card.pages.dev';
/** Background music for the story and video: one of the ids in src/story/songs.ts. Preview them at /?music (dev). */
export const MUSIC = 'ukulele';
/** Optional: an inbox for feedback, shown in the footer and privacy page. Leave empty to show none. */
export const CONTACT_EMAIL = '';
/** Date on the privacy policy and terms. */
export const POLICY_UPDATED = '16 December 2026';

/**
 * The person behind the site: shown in the footer, under the home page title, and on the video's
 * end card. Leave name empty to show no credit. Links appear in the order given.
 */
export const CREATOR = {
  name: 'Aditya Patil',
  /** Shown on the video's end card, e.g. '@yourhandle'. Empty = the name is shown instead. */
  handle: '',
  links: [
    { label: 'Instagram', url: 'https://www.instagram.com/aditya.in.sight' },
    { label: 'X', url: 'https://x.com/AdityaP03874881' },
    { label: 'LinkedIn', url: 'https://www.linkedin.com/in/aditya-patil-04b883223/' },
    { label: 'GitHub', url: 'https://github.com/Nerditya' },
  ] as { label: string; url: string }[],
};
