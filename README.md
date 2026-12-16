# Group Report Card

A free, browser-only recap of a WhatsApp group chat export: an animated story with music, a report card that grades everyone, and image and video export. The chat never leaves the device: there is no server, only static files on Cloudflare Pages.

Two versions, picked from the device's time zone: India (Hinglish punchlines, lakh-style numbers) and International (plain English). Visitors can switch in the footer; `?region=in` or `?region=intl` forces one.

**Live: https://group-report-card.pages.dev**

Made by **Aditya Patil** · [Instagram](https://www.instagram.com/aditya.in.sight) · [X](https://x.com/AdityaP03874881) · [LinkedIn](https://www.linkedin.com/in/aditya-patil-04b883223/) · [GitHub](https://github.com/Nerditya)

## Develop

```bash
npm install
npm run dev            # http://127.0.0.1:5173
```

- `/?dev=1` loads the export named by `DEV_CHAT` in `.env.local` (no file picker).
- `/?music` previews the background songs; `/?og` regenerates `public/og.png` and the icon.
- `npm run inspect -- <export>` and `npm run stats -- <export>` print counts and stats, never message text.

## Check

```bash
npm test
npm run typecheck
npm run launch-check   # build + pre-launch checks
npm run preview        # serve dist/ like Cloudflare does, with the real headers (port 8788)
```

## Where things are

- `src/parser`: reads Android and iPhone exports (.txt or .zip).
- `src/stats`: all the numbers.
- `src/story`: slides, animation (`animate.ts`), music (`instruments.ts`, `songs.ts`, `music.ts`), image and video export.
- `src/config.ts`: name, domain, music choice, optional contact email.
- `backups/`: the earlier version with Razorpay payments and the AI tier.
