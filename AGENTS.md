# Local-First Toolbox — Phase 1 Plan (Revised)

## Project Overview
**Goal:** 546 browser-based, privacy-first tools across 12 categories, processing files locally with zero server uploads.
**Stack:** Astro + TypeScript, Svelte islands for reactive tools only.
**Hosting:** Cloudflare Pages with COOP/COEP headers.
**Phase 1 Target:** 25–30 live tools, full infrastructure, zero external requests verified by test.

---

## 0. Status / To-Do (updated after the UI/design pass — Dec 2026)

**Current state: 18 live tools across 7 shells** (text 6 · pdfs 7 · business 1 · images 1 · media 1 · security 2). Phase 1 target: 25–30.

**Done**
- [x] Contracts: ToolMeta as **discriminated union** (`shell` literal → config type), single definition in `src/lib/registry.ts` (shells/types.ts re-exports only)
- [x] Dynamic route + category pages + homepage; strict CSP generated from `csp.ts` → `public/_headers` (single source of truth, prebuild hook)
- [x] `extract-inline-for-csp` build hook: Astro inline scripts/styles → external `/_inline/*` (islands hydrate under `script-src 'self'`; no hashes/nonces/unsafe-inline)
- [x] Canary test: external fetch blocked + CSP violation reported (3 browsers)
- [x] Test server (`scripts/test-server.ts`) serving `dist/` with `dist/_headers` applied; Playwright uses it
- [x] Lazy process loading (`import.meta.glob` non-eager) — each tool's process.ts is its own chunk
- [x] Registry validation: folder/category mismatch, folder/slug mismatch, duplicates → build fails (unit-tested)
- [x] Worker protocol (`src/lib/workers/protocol.ts`): run/**run-batch**/cancel/progress/result/error; static factory map in `client.ts`
- [x] **PDF page-range parser** — shared `src/lib/core/page-ranges.ts` ("1-3, 5, 8-10" → 0-based indices; strict errors: out of range, reversed, zero/negative, garbage; dedupes + sorts)
- [x] **PDF Viewer** (pdfs/viewer, **ViewerShell — 7th shell**) — pdf.js renders the current page to a devicePixelRatio-aware canvas; zoom 50–400 % + fit-width + 100 %; page nav (buttons, input, arrow/PageUp/PageDown keys); **full-document search** that indexes every page's text items (`viewer/core.ts`: char→item map, phrase search across items, match→highlight rects via the pdf.js text-layer transform math) with yellow/current-orange overlay divs. Race fixed: toolbar gated behind an "Opening PDF…" state so `addFile`'s tail can't clobber user input; teardown never throws (pdf.js destroy can). E2E 15/15 across 3 browsers, serial mode (heavy workers); privacy green.
- [x] **PDF tools, 7 live**: Merge (BatchShell, per-file error messages, ↑/↓ reorder), Extract / Delete / Rotate / Split (FileShell, pdf-lib in worker; Split → ZIP via client-zip), **Reorder Pages** (PageShell: pdfjs-dist ≥4.2.0 incl. CVE-2024-4367 fix, `isEvalSupported: false`, pdf.js worker + standard fonts + cmaps bundled locally, pointer-based dragging + ↑/↓ fallback, lazy thumbnails, 100-page cap — all thumbnail-shell conditions met), **Viewer** (see above)
- [x] **Text tools, 6 live**: Format JSON (TextShell; **JSON syntax highlighting** via `lib/core/json-highlight.ts` — HTML-escaped, CSP-safe token classes, 512 KB cap, opt-in via `config.language: 'json'`), Base64, URL Encode/Decode, Hash, JWT Decoder, Text Diff (TwoPaneShell)
- [x] **Compress Image** (FileShell, maxFiles 1, MozJPEG/OxiPNG wasm **in a static-URL Worker**, cancel + progress protocol, OPFS path for large outputs)
- [x] **Extract Audio from Video (WAV)** — AudioContext.decodeAudioData + pure-JS 16-bit PCM WAV encoder, **main thread** (decodeAudioData is a DOM API). Caps: 200 MB file, 30 min duration, 750 MB decoded-PCM guard. MediaRecorder WebM has no duration header (PCM cap guards memory). E2E matrix 2026-12: Chromium/Chrome × MP4/WebM ✓, no-audio error ✓; WebKit fixtures not recordable (skipped).
- [x] **Password Generator** (GeneratorShell, Web Crypto)
- [x] **Word to PDF** (business/word-to-pdf, FileShell + worker) — pure-JS pipeline (no WASM needed): fflate unzip → OOXML parse (styles/numbering/tables/images, `docx-parse.ts`) → layout engine with line-wrap/lists/tables/page-breaks (`layout.ts`) → pdf-lib render with **metric-compatible fonts** Carlito/Arimo/Tinos/Cousine (SIL OFL 1.1, subset 6.9 MB → 1.0 MB via `npm run fonts:word`). Legacy .doc rejected with a Save-As hint; PDF→Word deliberately deferred (fidelity/effort tradeoff, user decision Dec 2026). E2E 9/9 incl. mobile; privacy test green.
- [x] Safari copy fallback (select text + Ctrl/Cmd+C hint)
- [x] **Pagefind search + live-only sitemap**
- [x] **Site UI**: design tokens (`tokens.css`, light + dark), self-hosted OFL fonts, theme controller with pre-paint restore + OS fallback + no-throw (`public/theme.js`, storage key `lt-theme`), header/footer/search/category nav, homepage (hero, facts strip, how-it-works, FAQ — every count registry-driven)
- [x] **Design-review fixes (Dec 2026)**: boolean option labels deduped in all 5 shells (a11y names were "Minify instead Minify instead"); TextShell grid bug fixed (3-column template with 2 children left the 280px track empty, squeezing the panes — now `1fr 280px` like FileShell); GeneratorShell rhythm fixed (controls no longer inner-scroll and cut off options, text previews top-align and hug their content)

**Next**
- [ ] Image tools: enforce a **pixel-dimension limit** (reject e.g. > 12000×12000 or dimension-based memory guard before decode; configurable via meta)
- [ ] Compress Image: add a **PNG compression test** (OxiPNG path: valid PNG output, ≤ input size, correct magic bytes)
- [ ] Add an **offline test**: after first use of wasm tools, go offline and re-run — wasm must be served from Workbox runtime cache (CacheFirst on `*.wasm`), and assert `.wasm` files are NOT in the precache manifest
- [ ] E2E-prove the OPFS large-output path (unit-tested only so far; needs a >64 MB output fixture or a lowered test threshold)
- [ ] Move heavy text processing (10 MB) to a Worker → un-skip WebKit large-input test
- [ ] WebP support for Compress Image (`@jsquash/webp`)
- [ ] Lighthouse ≥90 audit pass; bundle-size budget check in CI
- [ ] Sponsor banner slot (static, self-hosted); CONTRIBUTING + tool authoring guide
- [ ] **Phase 2: verify the @ffmpeg/core licence in a scratch branch before shipping it** (official core builds may include GPL codecs via --enable-gpl/libx264; only ship a verified non-GPL build — e.g. custom --disable-gpl audio-only build)
- [ ] **PDF → Word** (deferred by user decision Dec 2026 — best-effort reconstruction via pdf.js text extraction + `docx` npm writer; complex layouts approximate, scanned PDFs need OCR first)
- [ ] Next tool candidates (max shell reuse): Regex Tester, Lorem Ipsum, Minify JS/CSS/HTML (TextShell); Images→PDF, Compress PDF (Batch/File); Color Converter, Gradient Generator, Placeholder Image (Generator); Hash/Verify File (File)

**Proposal status**
1. **ZIP output — APPROVED, SHIPPED** (`client-zip` 2.6.0, MIT, ~2 KB, streaming; `fflate` added as devDependency for test unzipping only).
2. **Thumbnail shell — APPROVED, SHIPPED** (every condition met — see Reorder Pages above).
3. ffmpeg.wasm build/license decision → see the Phase 2 item above.

**Known constraints**
- WebKit OOM on 10 MB textarea processing (renderer crash) — Phase 2 worker move
- oxipng MT path uses SharedArrayBuffer → requires COOP/COEP (already shipped)
- `crypto.getRandomValues` 64 KB/call cap (test fixtures chunk it)
- pdf-lib normalizes 0-page PDFs to 1 blank page (documented in core.test.ts)
- pdf-lib cannot CREATE encrypted PDFs; the encrypted fixture is a hand-crafted
  minimal PDF with a trailer /Encrypt entry (verified to trip pdf-lib's parser)

---

## 1. Architecture

### 1.1 Repository Structure
```
local-toolbox/
├── src/
│   ├── pages/
│   │   ├── index.astro                    # Homepage + search (Pagefind)
│   │   ├── categories/
│   │   │   └── [category].astro           # Category landing pages
│   │   └── [category]/[tool].astro        # Dynamic route — single tool page
│   ├── components/
│   │   ├── core/                          # Layout, Header, Footer, Search, CategoryGrid
│   │   ├── shells/                        # 4 shell archetypes (Astro + Svelte islands)
│   │   │   ├── TextShell.astro/.svelte    # text in → text out
│   │   │   ├── FileShell.astro/.svelte    # file in → file out
│   │   │   ├── BatchShell.astro/.svelte   # multiple files → zip/merged
│   │   │   └── GeneratorShell.astro/.svelte # options → generated asset
│   │   ├── ui/                            # Button, Input, Select, Modal, Toast, Progress, FileDropzone
│   │   └── islands/                       # Svelte: CanvasEditor, CodeEditor, VideoTrimmer, etc.
│   ├── lib/
│   │   ├── registry.ts                    # import.meta.glob loader → ToolRegistry
│   │   ├── core/                          # FileStream, BlobUtils, Download, OPFS, WASM loader
│   │   ├── wasm/                          # Pinned npm packages (@jsquash/*, ffmpeg.wasm, etc.)
│   │   ├── workers/                       # Web Worker pool (streaming, chunked processing)
│   │   ├── search.ts                      # Pagefind/FlexSearch index build + client search
│   │   └── csp.ts                         # CSP header builder (connect-src 'self')
│   ├── tools/
│   │   ├── images/
│   │   │   ├── compress/                  # meta.ts, process.ts, process.test.ts
│   │   │   ├── resize/
│   │   │   └── ...
│   │   ├── pdfs/
│   │   ├── developer/
│   │   ├── data/
│   │   ├── text/
│   │   ├── design/
│   │   ├── media/
│   │   ├── security/
│   │   ├── business/
│   │   └── social/
│   ├── content/
│   │   └── categories.json                # 12 category definitions (slug, title, description, icon)
│   └── styles/
│       ├── global.css                     # Design tokens, reset
│       └── shells.css                     # Shell-specific utilities
├── public/
│   ├── _headers                           # Cloudflare Pages headers (COOP/COEP, CSP)
│   └── _redirects                         # Optional legacy redirects
├── tests/
│   ├── e2e/
│   │   ├── privacy.spec.ts                # Fails if any external network request
│   │   ├── text-tool.spec.ts
│   │   ├── image-tool.spec.ts
│   │   └── pdf-tool.spec.ts
│   └── unit/                              # Vitest: lib/core, lib/wasm, lib/workers, process.ts
├── scripts/
│   └── licenses.ts                        # Generates LICENSES.md from package.json + wasm deps
├── astro.config.mjs
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── playwright.config.ts
└── README.md
```

### 1.2 Dynamic Route & Registry
- **Single dynamic route:** `src/pages/[category]/[tool].astro`
- **`getStaticPaths`** reads registry built via `import.meta.glob('../../tools/*/*/meta.ts', { eager: true })`
- **Only `status: 'live'` tools** are included in paths, search index, sitemap, navigation.
- **No stub pages published.** `draft` tools exist in source but are excluded from build output.

### 1.3 Tool Module Contract (Colocated Metadata)
Each tool lives in `src/tools/<category>/<tool>/` with three files:

#### `meta.ts` — Static metadata (analyzable at build time)
```ts
// src/tools/images/compress/meta.ts
export const meta = {
  slug: 'compress',
  category: 'images',
  title: 'Compress Image',
  description: 'Reduce JPEG/PNG/WebP file size with adjustable quality. Runs locally with mozjpeg/oxipng.',
  keywords: ['compress', 'jpeg', 'png', 'webp', 'optimize', 'mozjpeg', 'oxipng'],
  status: 'live' as const,                    // 'draft' | 'live'
  shell: 'file' as const,                     // 'text' | 'file' | 'batch' | 'generator'
  version: 1,
  // Shell-specific config (validated by shell)
  config: {
    accept: ['image/jpeg', 'image/png', 'image/webp'],
    maxFileSize: 50 * 1024 * 1024,            // 50 MB
    maxFiles: 10,
    outputFormat: 'original' as const,        // 'original' | 'webp' | 'jpeg' | 'png'
    options: [
      { key: 'quality', label: 'Quality', type: 'range', min: 10, max: 95, default: 75 },
      { key: 'progressive', label: 'Progressive JPEG', type: 'boolean', default: true },
    ],
  },
  // WASM / worker deps (for preload hints & license audit)
  dependencies: {
    wasm: ['@jsquash/mozjpeg', '@jsquash/oxipng'],
    worker: true,
  },
} satisfies ToolMeta;
```

#### `process.ts` — Pure transformation function
```ts
// src/tools/images/compress/process.ts
import type { ProcessFn, FileToolInput, FileToolOutput } from '@/lib/registry';

export const process: ProcessFn<FileToolInput, FileToolOutput> = async ({
  files,
  options,
  signal,
  reportProgress,
}) => {
  // 1. Validate inputs (size, type, count)
  // 2. Stream each file through worker (file.stream() → ReadableStream)
  // 3. Process in worker: decode → compress (mozjpeg/oxipng) → encode
  // 4. Write output to OPFS or return Blob
  // 5. Report progress via reportProgress(0..1)
  // 6. Return { files: [{ name, blob, mime }], meta: { originalSize, compressedSize, ... } }
};
```

#### `process.test.ts` — Unit test (Vitest)
```ts
// src/tools/images/compress/process.test.ts
import { describe, it, expect } from 'vitest';
import { process } from './process';

describe('compress', () => {
  it('compresses a JPEG under 50MB', async () => {
    const jpeg = new Blob([/* test fixture */], { type: 'image/jpeg' });
    const result = await process({ files: [new File([jpeg], 'test.jpg')], options: { quality: 75 } });
    expect(result.files[0].blob.size).toBeLessThan(jpeg.size);
  });

  it('rejects files over maxFileSize', async () => {
    const huge = new Blob([new Uint8Array(60 * 1024 * 1024)], { type: 'image/jpeg' });
    await expect(process({ files: [new File([huge], 'huge.jpg')], options: {} }))
      .rejects.toThrow('File too large');
  });
});
```

---

## 2. Shell Archetypes (Build First — Before Any Tools)

Each shell is an Astro component + optional Svelte island for interactivity. Tools call the shell with `meta.config` and their `process` function.

### 2.1 TextShell — Text in → Text out
- **UI:** Two panes (input / output), copy/download buttons, options sidebar
- **Island:** Svelte component for live preview (debounced), syntax highlighting (Shiki)
- **Use cases:** Formatters, converters, minifiers, encoders, generators (QR, UUID, Lorem Ipsum)

### 2.2 FileShell — File in → File out
- **UI:** Dropzone → options → progress → download/zip
- **Island:** FileDropzone (Svelte), ProgressRing, batch queue
- **Streaming:** `file.stream()` → Web Worker → OPFS for large outputs
- **Use cases:** Image compress/resize/convert, PDF merge/split, audio extract, video trim

### 2.3 BatchShell — Multiple files → Single output (zip, merged PDF, sprite sheet)
- **UI:** Multi-file dropzone, reorder, per-file options, combined progress
- **Island:** Sortable list, batch options
- **Use cases:** PDF merge, image→PDF, ZIP creator, sprite sheet generator

### 2.4 GeneratorShell — Options → Generated asset (no input file)
- **UI:** Form controls → live preview → download
- **Island:** Canvas/OffscreenCanvas preview, color picker, font loader
- **Use cases:** Placeholder images, gradients, patterns, badges, social cards, QR codes

### 2.5 Shell Interface (TypeScript)
```ts
// src/components/shells/types.ts
export type ShellType = 'text' | 'file' | 'batch' | 'generator';

export interface ToolMeta {
  slug: string;
  category: string;
  title: string;
  description: string;
  keywords: string[];
  status: 'draft' | 'live';
  shell: ShellType;
  version: number;
  config: ShellConfigMap[ShellType];
  dependencies: {
    wasm: string[];      // npm package names
    worker: boolean;
  };
}

export interface TextShellConfig {
  placeholder?: string;
  language?: string;           // for syntax highlighting
  options: OptionDef[];
}

export interface FileShellConfig {
  accept: string[];            // MIME types
  maxFileSize: number;         // bytes
  maxFiles: number;
  outputFormat: 'original' | 'webp' | 'jpeg' | 'png' | 'pdf' | 'zip' | string;
  options: OptionDef[];
}

export interface BatchShellConfig extends FileShellConfig {
  allowReorder: boolean;
  outputNameTemplate: string;  // e.g., 'merged-{date}.pdf'
}

export interface GeneratorShellConfig {
  preview: 'canvas' | 'svg' | 'image' | 'text';
  options: OptionDef[];
}

export type ShellConfigMap = {
  text: TextShellConfig;
  file: FileShellConfig;
  batch: BatchShellConfig;
  generator: GeneratorShellConfig;
};

export type OptionDef =
  | { key: string; label: string; type: 'range'; min: number; max: number; step?: number; default: number }
  | { key: string; label: string; type: 'select'; options: { label: string; value: string }[]; default: string }
  | { key: string; label: string; type: 'boolean'; default: boolean }
  | { key: string; label: string; type: 'color'; default: string }
  | { key: string; label: string; type: 'text'; placeholder?: string; default: string }
  | { key: string; label: string; type: 'file'; accept?: string[] };
```

---

## 3. Privacy & Security (Non-Negotiable)

### 3.1 Content Security Policy
- **Every page** served with strict CSP via `public/_headers` (Cloudflare Pages) and meta tag fallback:
  ```
  Content-Security-Policy:
    default-src 'self';
    script-src 'self' 'wasm-unsafe-eval';   /* WASM needs this */
    style-src 'self' 'unsafe-inline';       /* Astro inlines critical CSS */
    img-src 'self' data: blob:;             /* Generated previews */
    font-src 'self' data:;
    connect-src 'self';                     /* BLOCKS all external requests */
    worker-src 'self' blob:;                /* Web Workers */
    frame-ancestors 'none';
    base-uri 'self';
    form-action 'none';
  ```
- **No exceptions.** If a tool needs external resources, it's redesigned or dropped.

### 3.2 Privacy Test (Playwright)
```ts
// tests/e2e/privacy.spec.ts
import { test, expect } from '@playwright/test';

test('no external network requests on any tool page', async ({ page }) => {
  const externalRequests: string[] = [];
  page.on('request', req => {
    const url = req.url();
    if (!url.startsWith('http://localhost') && !url.startsWith('https://local-toolbox.pages.dev')) {
      externalRequests.push(url);
    }
  });

  // Test a representative sample of live tools
  const tools = [
    '/images/compress',
    '/pdfs/merge',
    '/developer/format-json',
    '/media/extract-audio',
  ];

  for (const tool of tools) {
    await page.goto(tool);
    await page.waitForLoadState('networkidle');
  }

  expect(externalRequests).toEqual([]);
});
```
- **Runs in CI.** Any external request = failed build.

### 3.3 No Third-Party Scripts
- No analytics at launch (server-side log analysis later if needed)
- No ads, no tracking pixels, no CDN for JS/CSS (all self-hosted)
- Static sponsor banner allowed: self-hosted image + link, no scripts

### 3.4 Search: Pagefind (Build-Time)
- `pagefind` runs in `astro:build:done` hook
- Generates static index in `dist/pagefind/`
- Client loads ~8 KB gzipped; zero server dependency

### 3.5 Data Persistence
- **Primary:** IndexedDB (via `idb` wrapper) — tool state, recent files, preferences
- **Large files:** Origin Private File System (OPFS) — `navigator.storage.getDirectory()`
- **Export/Import:** File System Access API (`showSaveFilePicker`, `showOpenFilePicker`) with fallback to download/input

---

## 4. Technical Stack Details

### 4.1 WASM Codecs (Pinned npm Packages)
| Package | Use Case | License | Notes |
|---------|----------|---------|-------|
| `@jsquash/mozjpeg` | JPEG encode/decode | BSD-3 | |
| `@jsquash/oxipng` | PNG optimize | MPL-2.0 | |
| `@jsquash/webp` | WebP encode/decode | BSD-3 | |
| `@jsquash/avif` | AVIF encode | BSD-3 | |
| `wasm-vips` | Image processing (resize, crop, etc.) | MIT | Replaces sharp |
| `ffmpeg.wasm` | Media (trim, extract audio, convert) | MIT* | *Check build config for GPL components |
| `pdf-lib` | PDF create/modify | MIT | Plain JS (no WASM) |
| `sql.js` | SQLite in browser | MIT | WASM |
| `duckdb-wasm` | Analytical SQL | MIT | WASM |
| `zstd-js` / `brotli-wasm` | Compression | BSD/MIT | |

**License Audit:** `scripts/licenses.ts` generates `LICENSES.md` at build. **AGPL/GPL builds blocked** (e.g., Ghostscript, ffmpeg with `--enable-gpl`).

### 4.2 File Processing Patterns
```ts
// lib/core/file-stream.ts — Streaming large files to worker
export async function processInWorker<T>(
  file: File,
  workerUrl: URL,
  options: unknown,
  onProgress: (p: number) => void
): Promise<T> {
  const worker = new Worker(workerUrl, { type: 'module' });
  const stream = file.stream();
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];

  // For very large files, pipe directly to worker via MessageChannel
  // For moderate files, collect chunks (with size guard)
  const maxSize = 100 * 1024 * 1024; // 100 MB guard
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxSize) throw new Error('File too large for memory path; use OPFS streaming');
    chunks.push(value);
  }

  return new Promise((resolve, reject) => {
    worker.onmessage = e => {
      if (e.data.type === 'progress') onProgress(e.data.value);
      if (e.data.type === 'result') resolve(e.data.value);
      if (e.data.type === 'error') reject(new Error(e.data.message));
    };
    worker.postMessage({ chunks: new Blob(chunks), options });
  });
}
```

```ts
// lib/core/opfs.ts — OPFS for large outputs
export async function writeToOPFS(name: string, stream: ReadableStream): Promise<FileSystemFileHandle> {
  const root = await navigator.storage.getDirectory();
  const handle = await root.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  await stream.pipeTo(writable);
  return handle;
}
```

### 4.3 Service Worker: `@vite-pwa/astro` (Workbox)
```ts
// astro.config.mjs
import { defineConfig } from 'astro/config';
import vitePWA from '@vite-pwa/astro';

export default defineConfig({
  integrations: [
    vitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{html,js,css,wasm,woff2,png,svg,ico,json}'],
        runtimeCaching: [
          { urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/, handler: 'CacheFirst' }, // if used
        ],
      },
      manifest: {
        name: 'Local Toolbox',
        short_name: 'Toolbox',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#0066cc',
      },
    }),
  ],
});
```

### 4.4 Cloudflare Pages Headers (`public/_headers`)
```
/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'none';
```

---

## 5. Phase 1 Scope (25–30 Tools)

### 5.1 Tool Selection Criteria
- Stress-test each shell archetype
- Cover registry, workers, WASM, file I/O, OPFS, CSP
- High search demand (validated via Ahrefs/SEMrush/GSC)

### 5.2 Phase 1 Tool List

| # | Category | Tool | Shell | Key Stress Test |
|---|----------|------|-------|-----------------|
| 1 | text | Format JSON | text | Large input (10 MB), streaming parse |
| 2 | text | Minify JS/CSS/HTML | text | Worker + WASM (swc/esbuild-wasm) |
| 3 | text | Base64 Encode/Decode | text | Binary → text, large files |
| 4 | text | Hash Generator (MD5, SHA-1, SHA-256) | text | Web Crypto API, streaming |
| 5 | text | UUID Generator | generator | No input, bulk generate |
| 6 | text | Lorem Ipsum Generator | generator | Options → text |
| 7 | text | Regex Tester | text | Live highlight, flags |
| 8 | text | Diff Tool | text | Two panes, unified/side-by-side |
| 9 | images | Compress (JPEG/PNG/WebP) | file | mozjpeg/oxipng WASM, worker, OPFS |
| 10 | images | Resize | file | wasm-vips, OffscreenCanvas |
| 11 | images | Convert Format | file | Batch, multiple output formats |
| 12 | images | Crop/Rotate | file | Canvas/OffscreenCanvas, EXIF handling |
| 13 | images | Extract Frames (GIF/Video) | batch | ffmpeg.wasm, multiple outputs → ZIP |
| 14 | pdfs | Merge PDFs | batch | pdf-lib, multiple files → single |
| 15 | pdfs | Split PDF | file | pdf-lib, page ranges |
| 16 | pdfs | Compress PDF | file | pdf-lib + image recompression |
| 17 | pdfs | Images → PDF | batch | Multiple images → single PDF |
| 18 | developer | Format Code (Prettier) | text | WASM prettier, large files |
| 19 | developer | Lint JS/TS (ESLint) | text | WASM ESLint, config handling |
| 20 | developer | TypeScript → JS | text | WASM TypeScript compiler |
| 21 | developer | JSON ↔ CSV | text | Streaming parse, large files |
| 22 | data | CSV → SQL (sqlite) | file | sql.js WASM, stream CSV → DB |
| 23 | data | Query CSV (SQL) | text | sql.js, live results |
| 24 | design | Color Converter | generator | Color space math, palette export |
| 25 | design | Gradient Generator | generator | Canvas preview, CSS output |
| 26 | design | Placeholder Image | generator | Canvas, text overlay, size presets |
| 27 | security | Password Generator | generator | Entropy, passphrase, options |
| 28 | security | Hash/Verify File | file | Web Crypto, streaming large files |
| 29 | media | Extract Audio (ffmpeg.wasm) | file | **COOP/COEP test**, WASM, worker, OPFS output |
| 30 | media | Trim Video (ffmpeg.wasm) | file | Seeking, progress, large output |

### 5.3 Definition of Done (Per Tool)
- [ ] `meta.ts` with complete config, `status: 'live'`
- [ ] `process.ts` pure function, typed, handles errors
- [ ] `process.test.ts` — unit tests (happy path, edge cases, size limits)
- [ ] File-size limit enforced (configurable, default 50 MB)
- [ ] Error handling: corrupt input, OOM, cancellation (`AbortSignal`)
- [ ] Mobile layout tested (375px, 768px, 1024px)
- [ ] Unique `<title>` and `<meta description>` (from `meta.ts`)
- [ ] Playwright E2E flow for file tools (upload → process → download)
- [ ] No external network requests (verified by privacy test)
- [ ] Lighthouse ≥90 (performance, accessibility, best practices, SEO)
- [ ] JS bundle ≤100 KB (tool page, gzipped)

### 5.4 Phase 1 Exit Criteria
- [ ] All 25–30 tools live, passing DoD
- [ ] Dynamic route + registry + 4 shells working
- [ ] CSP enforced, privacy test passing in CI
- [ ] Pagefind search index built, client search functional
- [ ] Service worker (Workbox) caching all assets
- [ ] Cloudflare Pages deployment with `_headers` (COOP/COEP/CSP)
- [ ] Works fully offline (PWA installable)
- [ ] Lighthouse ≥90 on all tool pages
- [ ] ≤100 KB JS/page (gzipped)
- [ ] Deploy previews on every PR
- [ ] Zero external network requests (verified by Playwright test)

---

## 6. Work Order

### Step 1: Contracts & Core Infrastructure (Week 1)
**Deliverables for review before building tools:**
1. `ToolMeta` type + `meta.ts` schema (Zod validation optional)
2. `src/lib/registry.ts` — `import.meta.glob` loader, `getStaticPaths` helper
3. Four shell interfaces (`TextShell`, `FileShell`, `BatchShell`, `GeneratorShell`) with TypeScript types
4. `src/lib/core/` — FileStream, OPFS, Download, WASM loader
5. `src/lib/workers/` — Worker pool, message protocol
6. `src/lib/csp.ts` — CSP header builder
7. `public/_headers` — Cloudflare headers
8. `astro.config.mjs` — with `@vite-pwa/astro`, Pagefind integration
9. `vitest.config.ts` + `playwright.config.ts`
10. `scripts/licenses.ts` — license audit script

### Step 2: Dynamic Route + CSP + 3 Sample Tools (Week 2)
**Build and demo:**
1. `src/pages/[category]/[tool].astro` with `getStaticPaths`
2. Category pages + homepage + search (Pagefind)
3. **Tool 1 (TextShell):** Format JSON — text in/out, live preview
4. **Tool 2 (FileShell):** Compress Image — mozjpeg/oxipng, worker, OPFS
5. **Tool 3 (BatchShell):** Merge PDFs — pdf-lib, multiple files → single
6. Privacy test passing for all three
7. Lighthouse ≥90, bundle size check

### Step 3: Sign-Off → Remaining Phase 1 Tools (Weeks 3–5)
- Build remaining 22–27 tools in parallel (one per shell archetype)
- Each tool: meta → process → test → E2E → mobile → Lighthouse
- Weekly batch reviews

### Step 4: Phase 1 Hardening (Week 6)
- Full regression suite
- Performance audit (bundle analysis, WASM load times)
- Accessibility audit (axe-core in CI)
- License audit (`npm run licenses` → `LICENSES.md`)
- Documentation: README, CONTRIBUTING, tool authoring guide

---

## 7. Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| WASM bundle size >100 KB/page | Lazy-load per tool; `modulepreload` only for active tool; code-split workers |
| ffmpeg.wasm COOP/COEP failure | Test early (Tool 29); if headers fail, fallback to non-threaded build |
| OPFS not supported (Safari <15.2) | IndexedDB fallback for large blobs; feature detection in `lib/core/opfs.ts` |
| 546 pages = slow dev server | Astro's Vite dev server handles dynamic routes efficiently; no generation at dev time |
| License compliance (GPL in ffmpeg) | `scripts/licenses.ts` flags non-MIT/BSD/Apache; use `--disable-gpl` ffmpeg build |
| Mobile memory on large files | Hard limit 100 MB in `meta.config.maxFileSize`; stream to OPFS, not memory |

---

## 8. Next Actions

1. **Review this plan** — confirm scope, tool list, shell interfaces
2. **Approve contracts** — `ToolMeta`, shell types, registry loader
3. **Initialize repo** — Astro + TypeScript + Svelte + Vitest + Playwright + `@vite-pwa/astro`
4. **Build Step 1 deliverables** — send for review before any tool implementation

---

*Plan version: 2.0 (incorporating all privacy, architecture, and technical revisions)*  
*Target Phase 1 completion: 6 weeks from repo init*