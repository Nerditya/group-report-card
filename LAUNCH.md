# Launch

The site is static: no Functions, no storage, no secrets. Publishing is building `dist/` and uploading it to Cloudflare Pages.

## First time

1. `npx wrangler login` (opens Cloudflare in the browser; approve it).
2. `npx wrangler pages project create group-report-card --production-branch main --force`
   (`--force` creates a classic Pages project; without it, newer Wrangler tries to make a Worker and fails on this config.)
   Cloudflare answers with the address, e.g. `group-report-card.pages.dev`.
3. Put that address in `SITE_DOMAIN` in `src/config.ts` (it's the watermark on every card and in link previews).
4. Open `http://127.0.0.1:5173/?og` with `npm run dev` running, to remake the link-preview image with the new address.
5. `npm run deploy` (runs the launch check, then uploads).

## Every update

`npm run deploy`

## Optional

- Cloudflare dashboard → the Pages project → Metrics → turn on Web Analytics (cookie-free visit counts). The privacy policy already allows for it.
- A contact email: set `CONTACT_EMAIL` in `src/config.ts`; it then shows in the footer and privacy page.
- Your own domain: add it in the Pages project (Custom domains), then update `SITE_DOMAIN` and redo step 4.
