/** @type {import('astro').AstroUserConfig} */
import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
import vitePWA from '@vite-pwa/astro';

export default defineConfig({
  site: 'https://local-toolbox.pages.dev',
  output: 'static',
  adapter: undefined, // Static build for Cloudflare Pages
  integrations: [
    svelte(),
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
      rollupOptions: {
        output: {
          manualChunks: {
            'wasm-loaders': ['@jsquash/mozjpeg', '@jsquash/oxipng', '@jsquash/webp', 'wasm-vips'],
            'pdf-lib': ['pdf-lib'],
            'sql-js': ['sql.js'],
            'ffmpeg': ['@ffmpeg/ffmpeg', '@ffmpeg/util'],
          },
        },
      },
    },
    optimizeDeps: {
      exclude: ['@jsquash/mozjpeg', '@jsquash/oxipng', '@jsquash/webp', 'wasm-vips', 'pdf-lib', 'sql.js'],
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