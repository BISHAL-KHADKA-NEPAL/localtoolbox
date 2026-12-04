/**
 * Text batch E2E — Base64, URL Encode/Decode, Hash, JWT Decoder, UUID.
 * Each page: loads, zero CSP violations, one functional spot-check.
 */
import { test, expect, type Page } from '@playwright/test';
import { collectCSPViolations } from './pdf-helpers';

const TOOLS = [
  { url: '/text/base64', title: 'Base64 Encode / Decode' },
  { url: '/text/url-encode', title: 'URL Encode / Decode' },
  { url: '/text/hash', title: 'Hash Text' },
  { url: '/text/jwt-decoder', title: 'JWT Decoder' },
  { url: '/security/uuid', title: 'UUID Generator' },
];

test.describe('Text tool batch — load + CSP', () => {
  for (const tool of TOOLS) {
    test(`${tool.url} loads with correct title — zero CSP violations`, async ({ page }) => {
      const violations = await collectCSPViolations(page);
      const response = await page.goto(tool.url, { waitUntil: 'networkidle' });
      await expect(page).toHaveTitle(`${tool.title} | Local Toolbox`);
      const csp = response?.headers()['content-security-policy'];
      expect(csp).toContain("connect-src 'self'");
      expect(csp).not.toContain("'unsafe-inline'");
      expect(violations).toEqual([]);
    });
  }
});

test.describe('Base64 Encode / Decode', () => {
  test('encodes and decodes via the mode option', async ({ page }) => {
    await page.goto('/text/base64', { waitUntil: 'networkidle' });
    await page.fill('#input', 'hello');
    await page.waitForTimeout(600);
    await expect(page.locator('.code-output code')).toContainText('aGVsbG8=');

    // switch to decode and paste base64
    await page.selectOption('#mode', 'decode');
    await page.fill('#input', 'aGVsbG8gd29ybGQ=');
    await page.waitForTimeout(600);
    await expect(page.locator('.code-output code')).toContainText('hello world');
  });

  test('invalid base64 shows a clear error', async ({ page }) => {
    await page.goto('/text/base64', { waitUntil: 'networkidle' });
    await page.selectOption('#mode', 'decode');
    await page.fill('#input', 'not**valid**');
    await page.waitForTimeout(600);
    await expect(page.locator('.error')).toContainText(/Not valid Base64/);
  });
});

test.describe('URL Encode / Decode', () => {
  test('encodes component-style and decodes back', async ({ page }) => {
    await page.goto('/text/url-encode', { waitUntil: 'networkidle' });
    await page.fill('#input', 'a&b=c d');
    await page.waitForTimeout(600);
    await expect(page.locator('.code-output code')).toContainText('a%26b%3Dc%20d');

    await page.selectOption('#mode', 'decode');
    await page.fill('#input', 'a%26b%3Dc%20d');
    await page.waitForTimeout(600);
    await expect(page.locator('.code-output code')).toContainText('a&b=c d');
  });
});

test.describe('Hash Text', () => {
  test('SHA-256 of known text produces the known hex digest', async ({ page }) => {
    await page.goto('/text/hash', { waitUntil: 'networkidle' });
    await page.fill('#input', 'abc');
    await page.waitForTimeout(600);
    await expect(page.locator('.code-output code')).toContainText(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

test.describe('JWT Decoder', () => {
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = { sub: 'user-1', exp: 1798675200 };
  const b64url = (obj: unknown) =>
    btoaInPage(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  function b64urlInNode(str: string): string {
    return Buffer.from(str, 'utf-8').toString('base64url');
  }
  function btoaInPage(s: string): string {
    void b64urlInNode;
    return Buffer.from(s, 'utf-8').toString('base64');
  }

  test('decodes header/payload and flags the signature as unverified', async ({ page }) => {
    const jwt = `${b64url(header)}.${b64url(payload)}.${Buffer.from('sig').toString('base64url')}`;
    await page.goto('/text/jwt-decoder', { waitUntil: 'networkidle' });
    await page.fill('#input', jwt);
    await page.waitForTimeout(600);
    const out = page.locator('.code-output code');
    await expect(out).toContainText('"alg": "HS256"');
    await expect(out).toContainText('"sub": "user-1"');
    await expect(out).toContainText('--- signature (not verified) ---');
  });

  test('wrong part count shows a clear error', async ({ page }) => {
    await page.goto('/text/jwt-decoder', { waitUntil: 'networkidle' });
    await page.fill('#input', 'two.parts');
    await page.waitForTimeout(600);
    await expect(page.locator('.error')).toContainText(/expected 3 dot-separated parts/);
  });
});

test.describe('UUID Generator', () => {
  test('generates 5 v4 UUIDs by default (GeneratorShell text preview)', async ({ page }) => {
    await page.goto('/security/uuid', { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    const preview = page.locator('.preview-text');
    await expect(preview).toBeVisible();
    const lines = (await preview.textContent())!.split('\n');
    expect(lines).toHaveLength(5);
    const v4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    for (const u of lines) expect(u).toMatch(v4);
  });

  test('v7 UUIDs carry an ordered unix-ms timestamp prefix', async ({ page }) => {
    await page.goto('/security/uuid', { waitUntil: 'networkidle' });
    await page.selectOption('#version', 'v7');
    await page.waitForTimeout(800);
    const lines = (await page.locator('.preview-text').textContent())!.split('\n');
    for (const u of lines) expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    // The 48-bit timestamp = first 12 hex chars; same-ms UUIDs tie on the
    // prefix (random bits after it), so assert the PREFIX is non-decreasing.
    const prefixes = lines.map((u) => u.replace(/-/g, '').slice(0, 12));
    const sorted = [...prefixes].sort();
    expect(prefixes).toEqual(sorted);
  });

  test('copy button copies the list (skip webkit clipboard)', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Clipboard API permissions unsupported in WebKit test env');
    await page.goto('/security/uuid', { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.click('.copy-btn');
    await expect(page.locator('.copy-btn')).toContainText('Copied ✓');
  });
});