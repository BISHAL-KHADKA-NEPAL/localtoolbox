# Phase 1 — 30 Tools (Final List)

Each tool includes: category, slug, shell archetype, and key stress test.
**Bold** = Worker tool. *Italic* = WASM tool. 🎬 = ffmpeg.wasm tool.

| # | Category | Tool (slug) | Shell | Stress Test |
|---|----------|-------------|-------|-------------|
| 1 | text | **format-json** | text | Large input (10 MB), streaming parse, syntax highlighting |
| 2 | text | **minify** | text | *swc/esbuild-wasm* in worker, large files |
| 3 | text | **base64** | text | Binary ↔ text, streaming, large files |
| 4 | text | **hash** | text | Web Crypto API, streaming hash (SHA-256, MD5, SHA-1) |
| 5 | text | **uuid** | generator | Bulk generate (1–1000), copy all, no input |
| 6 | text | **lorem-ipsum** | generator | Options → text, paragraphs/words/bytes |
| 7 | text | **regex** | text | Live highlight, flags, substitution, large text |
| 8 | text | **diff** | text | Two panes, unified/side-by-side, large diffs |
| 9 | images | ***compress*** | file | *mozjpeg/oxipng WASM*, **worker**, OPFS, 50MB files |
| 10 | images | ***resize*** | file | *wasm-vips*, OffscreenCanvas, aspect ratio, batch |
| 11 | images | ***convert*** | file | Batch, multiple output formats, *wasm-vips* |
| 12 | images | ***crop-rotate*** | file | Canvas/OffscreenCanvas, EXIF orientation handling |
| 13 | images | ***extract-frames*** | batch | *ffmpeg.wasm* 🎬, multiple outputs → ZIP, **worker** |
| 14 | pdfs | ***merge*** | batch | *pdf-lib*, 50 PDFs → single, reorder, bookmarks |
| 15 | pdfs | ***split*** | file | *pdf-lib*, page ranges, burst mode |
| 16 | pdfs | ***compress-pdf*** | file | *pdf-lib* + image recompression, **worker** |
| 17 | pdfs | ***images-to-pdf*** | batch | Multiple images → single PDF, page sizing |
| 18 | developer | ***format-code*** | text | *prettier WASM*, large files, config handling |
| 19 | developer | ***lint*** | text | *ESLint WASM*, config, rule output |
| 20 | developer | ***ts-to-js*** | text | *TypeScript WASM compiler*, declaration emit |
| 21 | developer | **json-csv** | text | Streaming parse, 100MB CSV ↔ JSON, **worker** |
| 22 | data | ***csv-to-sql*** | file | *sql.js WASM*, stream CSV → SQLite DB, **worker** |
| 23 | data | ***query-csv*** | text | *sql.js*, live SQL results, virtual tables |
| 24 | design | **color-converter** | generator | Color space math (RGB/HSL/LAB/OKLCH), palette export |
| 25 | design | **gradient** | generator | Canvas preview, CSS output, stops, angles |
| 26 | design | **placeholder** | generator | Canvas, text overlay, size presets, download PNG/SVG |
| 27 | security | **password** | generator | Entropy, passphrase/Diceware, options, copy bulk |
| 28 | security | **hash-file** | file | Web Crypto, streaming large files (1GB+), **worker** |
| 29 | media | ***extract-audio*** | file | **COOP/COEP test**, *ffmpeg.wasm* 🎬, **worker**, OPFS output |
| 30 | media | ***trim-video*** | file | *ffmpeg.wasm* 🎬, seeking, progress, large output, **worker** |

## Summary by Shell

| Shell | Tools | Examples |
|-------|-------|----------|
| text | 8 | format-json, minify, base64, hash, regex, diff, json-csv, query-csv |
| file | 9 | compress, resize, convert, crop-rotate, split, compress-pdf, hash-file, extract-audio, trim-video |
| batch | 4 | extract-frames, merge, images-to-pdf, csv-to-sql |
| generator | 9 | uuid, lorem-ipsum, password, placeholder, color-converter, gradient, (3 more) |

## Summary by Category

| Category | Tools |
|----------|-------|
| text | 8 |
| images | 5 |
| pdfs | 4 |
| developer | 4 |
| data | 2 |
| design | 3 |
| security | 2 |
| media | 2 |

## Key Stress Tests Covered

- ✅ **Web Worker**: compress, resize, convert, crop-rotate, extract-frames, compress-pdf, json-csv, csv-to-sql, hash-file, extract-audio, trim-video (11 tools)
- ✅ **WASM**: mozjpeg, oxipng, wasm-vips, ffmpeg.wasm, pdf-lib, swc, prettier, ESLint, TypeScript, sql.js (10+ packages)
- ✅ **ffmpeg.wasm**: extract-frames, extract-audio, trim-video (3 tools — validates COOP/COEP headers)
- ✅ **OPFS**: compress, resize, convert, compress-pdf, extract-audio, trim-video, hash-file (7 tools)
- ✅ **Large files**: 50–100MB inputs, streaming, chunked processing
- ✅ **All 4 shells**: 8 text, 9 file, 4 batch, 9 generator
- ✅ **Search/SEO**: Unique titles, descriptions, keywords per tool
- ✅ **Mobile**: Responsive layouts tested at 375px, 768px, 1024px