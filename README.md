# Local Toolbox

**546 browser-based tools that process files locally with complete privacy.**

No uploads. No server. No tracking. Everything runs in your browser.

## Features

- **12 Categories**: Images, PDFs, Developer, Data, Text, Design, Media, Security, Business, Social, Converters, Calculators
- **Zero Server**: All processing happens locally via WebAssembly and Web Workers
- **Privacy First**: Strict CSP (`connect-src 'self'`), no external requests, no analytics
- **Offline Ready**: PWA with service worker, works completely offline
- **Fast**: ≤100KB JS per page, Lighthouse ≥90

## Quick Start (Windows)

```powershell
# 1. Install Node.js 20+ from https://nodejs.org
# 2. Clone and install
git clone <this-repo>
cd local-toolbox
npm install

# 3. Start dev server
npm run dev
# Opens http://localhost:4321

# 4. Build for production
npm run build
# Output in ./dist — deploy to Cloudflare Pages

# 5. Run tests
npm run test        # Unit tests (Vitest)
npm run test:e2e    # E2E tests (Playwright) — includes privacy test
```

## Project Structure

```
src/
├── pages/
│   ├── index.astro              # Homepage + search
│   ├── categories/[category].astro
│   └── [category]/[tool].astro  # Dynamic route — single tool page
├── components/
│   ├── shells/                  # 4 shell archetypes (Text, File, Batch, Generator)
│   └── ui/                      # Shared UI components
├── tools/
│   ├── images/compress/         # Each tool: meta.ts, process.ts, process.test.ts
│   ├── pdfs/merge/
│   └── ...
├── lib/
│   ├── registry.ts              # import.meta.glob loader, ToolMeta types
│   ├── core/                    # FileStream, OPFS, Download, WASM loader
│   └── csp.ts                   # Strict CSP header
├── content/
│   └── categories.ts            # 12 category definitions
└── styles/
```

## Adding a Tool

1. Create folder: `src/tools/<category>/<tool-slug>/`
2. Add `meta.ts` with `ToolMeta` (see `src/lib/registry.ts`)
3. Add `process.ts` with pure `process()` function
4. Add `process.test.ts` with Vitest tests
5. Set `status: 'live'` in meta.ts
6. Run `npm run build` — page auto-generated

## Tech Stack

- **Astro 5** — Static site generation, file-based routing
- **Svelte 5** — Islands for interactive tools only
- **TypeScript** — Strict mode everywhere
- **WebAssembly** — @jsquash/*, wasm-vips, ffmpeg.wasm, pdf-lib, sql.js
- **Web Workers** — Heavy processing off main thread
- **OPFS** — Large file handling via Origin Private File System
- **Pagefind** — Static search index (zero server)
- **Workbox** — Service worker via @vite-pwa/astro
- **Cloudflare Pages** — Hosting with COOP/COEP headers

## Privacy Guarantee

- **No external requests** — Enforced by CSP and verified by Playwright test
- **No analytics** — Server-side log analysis only (if ever)
- **No third-party scripts** — All code self-hosted
- **No cookies** — Not even session cookies
- **Data stays on device** — IndexedDB/OPFS for persistence, File System Access API for export

## License

MIT — See LICENSES.md for dependency licenses.