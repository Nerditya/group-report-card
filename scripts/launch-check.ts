/**
 * npm run launch-check: catches the launch mistakes a code review won't.
 * Exits 1 if anything blocking is left. Run it before every production deploy.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { SITE_DOMAIN } from '../src/config';

const fails: string[] = [];
const warns: string[] = [];
const ok: string[] = [];

if (SITE_DOMAIN.includes('groupreportcard.in')) warns.push(`Domain is still the placeholder "${SITE_DOMAIN}" (card watermark, link previews). Set SITE_DOMAIN in src/config.ts.`);
else ok.push(`Domain: ${SITE_DOMAIN}`);

if (!existsSync('dist/index.html')) fails.push('No build: run npm run build');
else {
  const html = readFileSync('dist/index.html', 'utf8');
  if (html.includes('%SITE_DOMAIN%') || html.includes('%PRODUCT_NAME%')) fails.push('dist/index.html has unfilled placeholders');
  for (const f of ['og.png', 'favicon.svg', 'apple-touch-icon.png', '_headers', 'robots.txt']) if (!existsSync(`dist/${f}`)) fails.push(`dist/${f} missing`);
  const js = readdirSync('dist/assets')
    .filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(`dist/assets/${f}`, 'utf8'))
    .join('\n');
  if (/__dev\/|sk-ant-|rzp_(live|test)_\w{6,}/.test(js)) fails.push('Build contains a dev route or what looks like a key.');
  else ok.push('Build has no dev routes or keys');
  // Nothing in the app may talk to a server: the privacy policy promises the chat never leaves the device.
  if (/fetch\(\s*['"`]\/api|XMLHttpRequest|sendBeacon/.test(js)) fails.push('Build calls a server API. The privacy policy says nothing is sent anywhere.');
  else ok.push('Build makes no API calls');
  if (existsSync('functions')) fails.push('functions/ exists: the site is meant to be static.');
}

for (const m of ok) console.log(`  ✓ ${m}`);
for (const m of warns) console.log(`  ! ${m}`);
for (const m of fails) console.log(`  ✗ ${m}`);
console.log(fails.length ? `\n${fails.length} thing(s) to fix before launch.` : '\nReady to deploy.');
process.exit(fails.length ? 1 : 0);
