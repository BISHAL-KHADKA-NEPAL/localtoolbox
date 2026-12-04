/** @type {import('astro').AstroUserConfig} */
import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
import sitemap from '@astrojs/sitemap';
import vitePWA from '@vite-pwa/astro';
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

/**
 * Extract inline <script> tags from built HTML into external files so the
 * strict CSP (script-src 'self' — no 'unsafe-inline') can load them.
 * Astro's island hydration bootstrap is an inline script; without this,
 * Svelte islands never hydrate under a strict CSP.
 * Also strips the inline style="display: contents" attribute Astro puts on
 * <astro-island> (display is instead set in src/styles/global.css).
 */
function extractInlineForCSP() {
  function walk(dir, files = []) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p, files);
      else if (entry.name.endsWith('.html')) files.push(p);
    }
    return files;
  }
  return {
    name: 'extract-inline-for-csp',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const outRoot = fileURLToPath(dir);
        const htmlFiles = walk(outRoot);
        let scriptCount = 0;
        let totalStyles = 0;
        const outDir = join(outRoot, '_inline');
        mkdirSync(outDir, { recursive: true });
        for (const file of htmlFiles) {
          let html = readFileSync(file, 'utf-8');
          let changed = false;
          let styleCount = 0;
          html = html.replace(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi, (m, attrs, code) => {
            if (!code.trim()) return m;
            // Keep structured-data scripts inline (CSP does not apply to them)
            if (/type\s*=\s*["'](application\/ld\+json|application\/json|importmap)["']/i.test(attrs)) return m;
            const hash = createHash('sha256').update(code).digest('hex').slice(0, 16);
            const name = `inline-${hash}.js`;
            writeFileSync(join(outDir, name), code, 'utf-8');
            scriptCount++;
            changed = true;
            return `<script type="module" src="/_inline/${name}"></script>`;
          });
          // Externalize inline <style> tags (strict CSP: style-src 'self', no unsafe-inline)
          html = html.replace(/<style([^>]*)>([\s\S]*?)<\/style>/gi, (m, attrs, css) => {
            if (!css.trim()) return m;
            const hash = createHash('sha256').update(css).digest('hex').slice(0, 16);
            const name = `inline-${hash}.css`;
            writeFileSync(join(outDir, name), css, 'utf-8');
            styleCount++;
            changed = true;
            return `<link rel="stylesheet" href="/_inline/${name}">`;
          });
          // Strip Astro's inline display:contents attribute (now handled by global CSS)
          const stripped = html.replace(/(<astro-island[^>]*?)\s+style="display:\s*contents"/gi, '$1');
          if (stripped !== html) {
            html = stripped;
            changed = true;
          }
          if (changed) writeFileSync(file, html, 'utf-8');
          totalStyles += styleCount;
        }
        logger.info(`extract-inline-for-csp: externalized ${scriptCount} inline script(s), ${totalStyles} inline style tag(s) to /_inline/`);
      },
    },
  };
}

/**
 * Keep noindex pages out of the sitemap.
 *
 * A page opts out by declaring <meta name="robots" content="noindex, ...">
 * (category pages with no live tools yet). This runs after @astrojs/sitemap
 * — it must be registered later in the integrations array so its
 * `astro:build:done` hook fires after the sitemap has been written.
 */
function sitemapFilter() {
  function walk(dir, files = []) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p, files);
      else if (entry.name.endsWith('.html')) files.push(p);
    }
    return files;
  }

  return {
    name: 'sitemap-filter',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const outRoot = fileURLToPath(dir);
        const sitemapPath = join(outRoot, 'sitemap-0.xml');
        if (!existsSync(sitemapPath)) {
          logger.warn('sitemap-filter: sitemap-0.xml not found — nothing to filter');
          return;
        }

        // Collect the URL path of every page that declares noindex.
        const noindexPaths = new Set();
        for (const file of walk(outRoot)) {
          const html = readFileSync(file, 'utf-8');
          if (!/<meta\s+name="robots"[^>]*content="[^"]*noindex/i.test(html)) continue;
          let urlPath = relative(outRoot, file).split(sep).join('/');
          urlPath = urlPath.replace(/index\.html$/, '').replace(/\.html$/, '');
          urlPath = urlPath.replace(/\/$/, '');
          noindexPaths.add(`/${urlPath}`);
        }

        if (noindexPaths.size === 0) return;

        let xml = readFileSync(sitemapPath, 'utf-8');
        let removed = 0;
        // Match each <url> block on its own — a lazy cross-block match would
        // swallow every entry between the first <url> and the target one.
        xml = xml.replace(/<url>[\s\S]*?<\/url>/g, (block) => {
          const loc = block.match(/<loc>([^<]*)<\/loc>/);
          if (!loc) return block;
          let pathname;
          try {
            pathname = new URL(loc[1]).pathname.replace(/\/$/, '');
          } catch {
            return block;
          }
          if (noindexPaths.has(pathname)) {
            removed++;
            return '';
          }
          return block;
        });
        writeFileSync(sitemapPath, xml, 'utf-8');
        logger.info(
          `sitemap-filter: removed ${removed} noindex page(s) from sitemap-0.xml ` +
            `(${noindexPaths.size} page(s) marked noindex)`
        );
      },
    },
  };
}

export default defineConfig({
  site: 'https://local-toolbox.pages.dev',
  output: 'static',
  adapter: undefined, // Static build for Cloudflare Pages
  integrations: [
    svelte(),
    extractInlineForCSP(),
    sitemap(), // only includes generated (live) pages — drafts never build
    sitemapFilter(), // must come after sitemap() so the file exists
    vitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'robots.txt'],
      manifest: {
        name: 'Local Toolbox',
        short_name: 'Toolbox',
        description: '546 browser-based tools that process files locally with complete privacy.',
        theme_color: '#0066cc',
        background_color: '#ffffff',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        // Don't precache .wasm files (large ffmpeg.wasm ~20MB+); cache on first use
        globPatterns: ['**/*.{html,js,css,woff2,png,svg,ico,json,map}'],
        maximumFileSizeToCacheInBytes: 50 * 1024 * 1024, // 50 MB
        runtimeCaching: [
          {
            // Cache WASM modules on first use (ffmpeg.wasm, @jsquash/*, wasm-vips, sql.js)
            urlPattern: ({ url }) => url.pathname.endsWith('.wasm'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'wasm-modules',
              expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            // Pagefind index + pdf.js assets: cached on first use, NOT precached
            urlPattern: ({ url }) => url.pathname.startsWith('/pagefind/') || url.pathname.startsWith('/pdfjs/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'lazy-libraries',
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
      devOptions: {
        enabled: false, // Disable in dev to avoid SW interference
      },
    }),
  ],
  vite: {
    build: {
      target: 'es2022',
      cssCodeSplit: true,
    },
    worker: {
      format: 'es',
      plugins: () => [],
    },
  },
  compressHTML: true,
  prefetch: false,
  trailingSlash: 'never',
  build: {
    inlineStylesheets: 'never',
    assets: '_assets',
  },
});