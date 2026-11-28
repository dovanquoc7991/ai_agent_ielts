# Frontend

React 19 + TypeScript + Vite single-page app for the IELTS package store. It talks to the Laravel backend only through `docs/api-contract.md`.

## Setup

```
npm install
npm run dev        # http://localhost:5173
```

The backend must be running (`php artisan serve`, default http://localhost:8000) for data to load.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | `tsc -b` then `vite build` (also emits `dist/robots.txt`) |
| `npm run preview` | Serve `dist/` |
| `npm run lint` | oxlint |
| `npx tsc --noEmit -p tsconfig.app.json` | Type check |
| `npm test` / `npx vitest run` | Unit and component tests (Vitest + React Testing Library) |

## Environment variables

All `VITE_*` values are public. Never put secrets in them.

| Variable | Meaning | Default |
|---|---|---|
| `VITE_API_URL` | Backend origin, no trailing slash | `http://localhost:8000` |
| `VITE_SITE_URL` | Public origin of this site. Used for canonical URLs, Open Graph URLs and JSON-LD | `window.location.origin` at runtime |

## Structure

```
src/api/        typed API client, query keys and hooks (matches docs/api-contract.md)
src/components/ shared UI, layout and motion components
src/features/   home, packages, faq, contact feature modules
src/layouts/    public and dashboard shells
src/pages/      route components (lazy loaded)
src/router/     route table, error boundaries, auth guard
src/seo/        Seo component, JSON-LD builders, head manager
src/styles/     tokens and global CSS
src/theme/      light/dark theme provider
vite-plugins/   build-time plugins (robots.txt)
public/         static assets copied as is
```

## SEO

Tier 1 only (docs/DECISIONS.md #16): the app is client rendered, with no SSR or prerender.

- `src/seo/Seo.tsx` is mounted once per route page. It sets the title (at most 60 characters), description (at most 160), canonical (absolute, no query), robots, Open Graph and Twitter tags. `og:image` and `twitter:image` are emitted only when the `og_image` setting is an absolute http(s) URL. Tags are written to `<head>` in an effect and removed when the page unmounts. React 19 hoisting was not used because it cannot adopt the static tags in `index.html` and would leave duplicates.
- `noindex,follow`: legal pages while `LEGAL_REVIEWED` is false, login, register, dashboard, dev routes, package not found or error, the 404 page, and any `/packages` URL with a filter, search, sort or page above 1 (canonical is always the clean `/packages`).
- JSON-LD is rendered by `JsonLd`, which escapes `<`, `>`, `&` and line separators. Home has Organization and WebSite built only from configured settings. FAQPage is emitted by `FaqSection` only when there are FAQ entries. Packages has ItemList and BreadcrumbList. Package detail has Product with Offer (price converted from minor units using the currency exponent, InStock because the API only returns active packages) and BreadcrumbList. About and Contact have AboutPage and ContactPage, legal pages have WebPage.
- `public/robots.txt` is not a static file. `vite-plugins/robots.ts` generates it at build (and serves it in dev) from `VITE_API_URL` and `VITE_SITE_URL`. It disallows `/dashboard`, `/dev`, `/login`, `/register`, `/status` and points `Sitemap:` at `{VITE_API_URL}/sitemap.xml` (the backend serves it; falls back to the site origin, then to `http://localhost:8000`). Set both variables for production builds.
- Images: the hero is inline SVG. Any `<img>` needs `width`, `height`, `alt` and `decoding="async"`, plus `loading="lazy"` unless above the fold.

Limitations:

- A SPA cannot return an HTTP 404. An unknown route or missing package returns HTTP 200 with the app shell and an in-page "not found" view marked `noindex`. Search engines may log these as soft 404s.
- Crawlers that do not run JavaScript, and social link previews (Facebook, X, LinkedIn, messaging apps), only see the static tags in `index.html`, so every shared URL shows the generic title and description. Per-page previews need prerendering or SSR (Tier 2, not planned now).
- `/sitemap.xml` lists URLs built from the backend `FRONTEND_URL`; keep it equal to `VITE_SITE_URL`.
