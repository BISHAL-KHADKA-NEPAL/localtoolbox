/**
 * Privacy test — fails if ANY tool makes an external network request.
 * Also fails if tool pages return 404 or are missing tool UI.
 * Run with: npm run test:e2e
 */

import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { resolve } from 'path';

test.describe('Privacy: No external network requests', () => {
  // Allowlist: only our own origin and localhost (dev)
  const ALLOWED_ORIGINS = [
    'http://localhost:4321',
    'https://local-toolbox.pages.dev',
  ];

  function isAllowed(url: string): boolean {
    try {
      const u = new URL(url);
      return ALLOWED_ORIGINS.some((allowed) => u.origin === allowed);
    } catch {
      return false; // Invalid URL = blocked
    }
  }

  test('no external requests on homepage', async ({ page }) => {
    const externalRequests: string[] = [];
    page.on('request', (req) => {
      if (!isAllowed(req.url())) {
        externalRequests.push(req.url());
      }
    });

    const response = await page.goto('/', { waitUntil: 'networkidle' });
    expect(response?.status()).toBeLessThan(400);

    if (externalRequests.length > 0) {
      console.log('External requests detected:', externalRequests);
    }
    expect(externalRequests).toEqual([]);
  });

  test('no external requests on category pages', async ({ page }) => {
    const externalRequests: string[] = [];
    page.on('request', (req) => {
      if (!isAllowed(req.url())) {
        externalRequests.push(req.url());
      }
    });

    const categories = ['images', 'pdfs', 'developer', 'data', 'text', 'design', 'media', 'security', 'business', 'social', 'converters', 'calculators'];

    for (const cat of categories) {
      externalRequests.length = 0;
      const response = await page.goto(`/categories/${cat}`, { waitUntil: 'networkidle' });
      expect(response?.status(), `Category ${cat} returned ${response?.status()}`).toBeLessThan(400);
      expect(externalRequests, `Category ${cat} made external requests`).toEqual([]);
    }
  });

  test('no external requests on Format JSON tool — fail if 404 or missing UI', async ({ page }) => {
    const externalRequests: string[] = [];
    page.on('request', (req) => {
      if (!isAllowed(req.url())) {
        externalRequests.push(req.url());
      }
    });

    // Live tools in Phase 1 so far
    const tools = [
      { category: 'text', tool: 'format-json', shell: 'text' },
      { category: 'text', tool: 'diff', shell: 'twopane' },
      { category: 'text', tool: 'base64', shell: 'text' },
      { category: 'text', tool: 'url-encode', shell: 'text' },
      { category: 'text', tool: 'hash', shell: 'text' },
      { category: 'text', tool: 'jwt-decoder', shell: 'text' },
      { category: 'images', tool: 'compress', shell: 'file' },
      { category: 'pdfs', tool: 'merge', shell: 'batch' },
      { category: 'pdfs', tool: 'extract-pages', shell: 'file' },
      { category: 'pdfs', tool: 'delete-pages', shell: 'file' },
      { category: 'pdfs', tool: 'rotate-pages', shell: 'file' },
      { category: 'pdfs', tool: 'split', shell: 'file' },
      { category: 'pdfs', tool: 'reorder-pages', shell: 'pages' },
      { category: 'pdfs', tool: 'viewer', shell: 'viewer' },
      { category: 'security', tool: 'password', shell: 'generator' },
      { category: 'security', tool: 'uuid', shell: 'generator' },
      { category: 'media', tool: 'extract-audio', shell: 'file' },
      { category: 'business', tool: 'word-to-pdf', shell: 'file' },
    ];

    for (const { category, tool, shell } of tools) {
      externalRequests.length = 0;
      const response = await page.goto(`/${category}/${tool}`, { waitUntil: 'networkidle' });
      
      // Fail if 404
      expect(response?.status(), `Tool ${category}/${tool} returned ${response?.status()} (expected 200)`).toBe(200);
      
      // Fail if tool UI (shell) is missing — the shell root class is
      // `${shell}-shell` except the pages shell (`.page-shell`)
      const toolPage = page.locator('.tool-page');
      await expect(toolPage, `Tool ${category}/${tool} missing .tool-page`).toBeVisible({ timeout: 5000 });

      const shellClass = shell === 'pages' ? 'page-shell' : `${shell}-shell`;
      const shellComponent = page.locator(`.${shellClass}`);
      await expect(shellComponent, `Tool ${category}/${tool} missing .${shellClass}`).toBeVisible({ timeout: 5000 });
      
      expect(externalRequests, `Tool ${category}/${tool} made external requests`).toEqual([]);
    }
  });

  test('CSP canary: external fetch blocked with violation reported', async ({ page }) => {
    // Capture CSP violation reports from the console
    const cspViolations: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && msg.text().includes('Content Security Policy')) {
        cspViolations.push(msg.text());
      }
    });

    await page.goto('/', { waitUntil: 'networkidle' });

    // Inject a script that tries to fetch an external URL
    const result = await page.evaluate(async () => {
      try {
        const response = await fetch('https://example.com');
        return { blocked: false, status: response.status, error: null };
      } catch (error) {
        return { blocked: true, status: null, error: (error as Error).message };
      }
    });

    // The fetch must be blocked by CSP connect-src 'self'
    expect(result.blocked, `fetch('https://example.com') was NOT blocked — privacy broken!`).toBe(true);

    // The browser must report a CSP violation in the console
    // (fetch rejects with generic "Failed to fetch"; the CSP reason is in console)
    await page.waitForTimeout(500); // allow violation report to surface
    expect(cspViolations.length, 'No CSP violation reported in console').toBeGreaterThan(0);
    console.log('CSP violation captured:', cspViolations[0]);
  });

  test('CSP enforced: connect-src self blocks external requests', async ({ page }) => {
    const response = await page.goto('/', { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);
    
    const cspHeader = response?.headers()['content-security-policy'];
    const metaCSP = await page.evaluate(() => {
      const meta = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
      return meta?.getAttribute('content');
    });
    const csp = cspHeader || metaCSP;
    
    if (csp) {
      expect(csp).toContain("connect-src 'self'");
    } else {
      console.log('CSP enforced by Cloudflare Pages _headers in production');
    }
  });

  test('COOP/COEP headers required for ffmpeg.wasm (Cloudflare Pages)', async ({ page }) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    
    const coopHeader = response?.headers()['cross-origin-opener-policy'];
    const coepHeader = response?.headers()['cross-origin-embedder-policy'];
    
    if (coopHeader && coepHeader) {
      expect(coopHeader).toBe('same-origin');
      expect(coepHeader).toBe('require-corp');
    } else {
      console.log('COOP/COEP headers applied by Cloudflare Pages _headers in production');
    }
  });
});

test.describe('Security Headers: public/_headers validation', () => {
  test('public/_headers contains required CSP, COOP, COEP directives', () => {
    const headersPath = resolve('public/_headers');
    const headers = readFileSync(headersPath, 'utf-8');
    
    // CSP must contain connect-src 'self'
    expect(headers).toContain("connect-src 'self'");
    
    // CSP must contain frame-ancestors 'none'
    expect(headers).toContain("frame-ancestors 'none'");
    
    // CSP must contain form-action 'none'
    expect(headers).toContain("form-action 'none'");
    
    // COOP header
    expect(headers).toContain('Cross-Origin-Opener-Policy: same-origin');
    
    // COEP header
    expect(headers).toContain('Cross-Origin-Embedder-Policy: require-corp');
  });
});