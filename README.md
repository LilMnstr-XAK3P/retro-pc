# Professor Lily Morningstar — Professional Portfolio

[![Deploy to GitHub Pages](https://github.com/LilMnstr-XAK3P/portfolio/actions/workflows/deploy.yml/badge.svg)](https://github.com/LilMnstr-XAK3P/portfolio/actions/workflows/deploy.yml)
[![Build](https://img.shields.io/badge/build-npm%20run%20build-blue)](#production-build)
[![License: All rights reserved](https://img.shields.io/badge/license-all%20rights%20reserved-red.svg)](LICENSE)
[![Accessibility](https://img.shields.io/badge/accessibility-WCAG%202.2%20AA%20goal-purple)](#accessibility)

A polished, responsive professional academic portfolio for **Professor Lily Morningstar** — Lead Cybersecurity Faculty at the College of Southern Nevada — covering cybersecurity education, Linux, digital forensics, AI leadership, curriculum development, research, student success, and media outreach.

All public content lives in **version-controlled TypeScript data files** (`src/data/`). Updating the site means editing data, not rewriting components.

## Technology stack

- [React 18](https://react.dev) + [TypeScript](https://www.typescriptlang.org) (strict mode)
- [Vite](https://vitejs.dev) build tooling
- [Tailwind CSS](https://tailwindcss.com) styling
- [React Router](https://reactrouter.com) client-side routing
- [Lucide](https://lucide.dev) icons
- [Vitest](https://vitest.dev) + [React Testing Library](https://testing-library.com) tests
- GitHub Actions → GitHub Pages deployment (fully static — no server, no database, no auth)

## Local installation

Requires Node.js 20+ (22 recommended).

```bash
git clone https://github.com/LilMnstr-XAK3P/portfolio.git
cd portfolio
npm install
```

## Development commands

| Command              | Purpose                              |
| -------------------- | ------------------------------------ |
| `npm run dev`        | Start the dev server with hot reload |
| `npm run lint`       | ESLint over the whole project        |
| `npm run test`       | Run the Vitest suite once            |
| `npm run test:watch` | Run tests in watch mode              |
| `npm run format`     | Format everything with Prettier      |
| `npm run build`      | Type-check and build for production  |
| `npm run preview`    | Serve the production build locally   |

## Production build

```bash
npm install
npm run build
```

The static site is emitted to `dist/`.

## GitHub Pages deployment

Pushing to `main` triggers `.github/workflows/deploy.yml`, which lints, tests, builds, and publishes `dist/` to the `gh-pages` branch, which GitHub Pages serves.

One-time setup (usually automatic once the `gh-pages` branch exists): **Settings → Pages → Build and deployment → Source: Deploy from a branch → `gh-pages` / root.**

### Repository base-path configuration

The site is hosted on **Cloudflare Pages** at [lilmnstr.com](https://lilmnstr.com). Every push to `main` (plus a daily rebuild that refreshes the repo list) runs `.github/workflows/deploy.yml`: lint → test → build → `wrangler pages deploy`. It needs two repository secrets: `CLOUDFLARE_API_TOKEN` (permission: Cloudflare Pages · Edit) and `CLOUDFLARE_ACCOUNT_ID`.

The base path defaults to `/` (domain root). To serve from a subpath, set `VITE_BASE_PATH`, e.g. `VITE_BASE_PATH=/retro-pc/ npm run build`. Response headers (frame protection, asset caching) live in `public/_headers`. Unknown paths fall back to `index.html` (Cloudflare's single-page-app mode), so there is deliberately no `404.html`.

## Updating content

Everything editable lives in `src/data/`. See [CONTENT_GUIDE.md](CONTENT_GUIDE.md) for copy-and-paste examples of every record type.

1. **Profile information** — `src/data/profile.ts`: name, titles, biography, philosophies, emails, affiliations.
2. **Add a professional-development activity** — append a record to `src/data/professionalDevelopment.ts`. Give it a unique `id`, an ISO `startDate`, and set `public: true`. Leave `hours` undefined until verified — unverified activities are excluded from hour totals automatically.
3. **Add a course** — `src/data/courses.ts` (courses taught) or `src/data/curriculum.ts` (new courses / redesigns).
4. **Add a project** — `src/data/projects.ts`. Tag it `'ai'` to show it on the AI Leadership page.
5. **Mark an item public or private** — every record has `public: boolean`. Only `public: true` records ever render. Use `internalNotes` for owner-only context; it is never displayed.
6. **Add evidence files** — put files under `public/evidence/`, then reference them from a record's `evidence` array: `{ label: 'Certificate', href: 'evidence/my-cert.pdf' }`. Set `private: true` on an evidence item (or `evidencePrivate: true` on the record) to keep it off the site.
7. **Replace the CV** — drop `Lily-Morningstar-CV.pdf` into `public/documents/`. The download button enables itself automatically; while the file is absent the site shows "Updated CV will be available soon."
8. **Update social links** — `src/data/profile.ts` → `socialLinks`. Leave `url: ''` for accounts you have not set up; blank entries are hidden (never guess URLs).
9. **Add a profile image** — save the headshot as `public/images/headshot.jpg`, then set `headshot: 'images/headshot.jpg'` in `src/data/profile.ts`.

## Accessibility

The site targets **WCAG 2.2 AA**:

- Semantic landmarks, skip-to-content link, and labeled navigation
- Full keyboard operability with visible focus states
- Light/dark/system themes with persistent preference and strong contrast
- `prefers-reduced-motion` support
- Print-friendly CV styling
- Responsive layout down to small phones

When adding content, keep link text descriptive and always provide `alt` text for images.

## Data safety

> **Never commit confidential student information, private personnel records, protected institutional documents, unpublished student grades, home addresses, private phone numbers, passwords, API keys, or restricted grant materials to this repository.**

The repository is public. `public: false` keeps a record off the **website**, but the data file itself is still visible in the repo — truly sensitive material must not be committed at all. Do not include student names unless explicitly approved.

## Troubleshooting

- **Direct links / refreshes return 404**: make sure no `404.html` is in `dist/` — its presence turns off Cloudflare's single-page-app fallback.
- **Blank page after deploy**: the base path is wrong. The workflow builds with `VITE_BASE_PATH: /`.
- **Deploy step fails with an auth error**: check the `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` repository secrets.
- **Old content after deploy**: hard-refresh.

## Repository naming: project site vs. user site

- `professional-portfolio` (or `portfolio`) → **project site**, served at `https://USERNAME.github.io/REPO/`. Needs the repo-name base path.
- `USERNAME.github.io` → **user site**, served at `https://USERNAME.github.io/`. Use base path `/`. Each account can have only one user site.

## Future enhancement ideas

- Generate the PDF CV automatically from the data files at build time
- Evidence gallery with lightbox for certificates and artifacts
- RSS/JSON feed of recent activity
- Automated accessibility checks (axe) in CI
- Structured-data (JSON-LD) expansion for courses and events
- Optional analytics via a privacy-friendly, cookie-free counter

## License

© 2026 Lily Morningstar. **All rights reserved.** The code, the retro-desktop design and concept, graphics, and all content are proprietary. The repository is public for viewing only; no license is granted to copy, modify, or reuse any part of it without written permission. See [LICENSE](LICENSE).
