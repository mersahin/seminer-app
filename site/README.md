# almanyada-emlak.com – brand site

Static "coming soon" site + contact form for the brand **Almanya'da Emlak**.
Separate Worker (`almanyada-emlak-site`) from the seminar app (`seminer-app` on seminer.almanyada-emlak.com).

- `public/` static assets (TR default, DE via `data-de` attributes + language toggle). Self-hosted fonts, no cookies, no third-party requests.
- `src/worker.js` handles `POST /api/contact` (Brevo → `CONTACT_TO`), redirects www → apex, adds security headers/CSP.
- Routes: custom domains `almanyada-emlak.com` and `www.almanyada-emlak.com` (see `wrangler.jsonc`).

## Deploy

```bash
cd site
npx wrangler deploy                      # needs CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID
npx wrangler secret put BREVO_API_KEY    # once; without it the form runs dry (logs only)
```

Or run the "Deploy site" GitHub workflow (uses the same repo secrets as the app).

## Local

```bash
cd site && npx wrangler dev
```
