/**
 * JWT Decoder tests — fixtures built with real base64url encoding.
 */
import { describe, it, expect } from 'vitest';
import { process, decodeBase64Url } from './process';

const abort = new AbortController().signal;
const noopProgress = () => {};

function b64url(obj: unknown): string {
  // UTF-8 safe: btoa is Latin-1 only, so encode via TextEncoder first
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const HEADER = { alg: 'HS256', typ: 'JWT' };
const PAYLOAD = { sub: 'user-123', name: 'Ada', iat: 1767139200, exp: 1798675200 };

function makeJwt(payload: Record<string, unknown> = PAYLOAD): string {
  return `${b64url(HEADER)}.${b64url(payload)}.${'c2ln' /* 'sig' */}`;
}

const defaults = { sortKeys: false };

describe('jwt decoder', () => {
  it('decodes header and payload as pretty JSON', async () => {
    const r = await process({ text: makeJwt(), options: defaults, signal: abort, onProgress: noopProgress });
    expect(r.text).toContain('"alg": "HS256"');
    expect(r.text).toContain('"sub": "user-123"');
    expect(r.text).toContain('--- signature (not verified) ---');
    expect(r.meta?.algorithm).toBe('HS256');
  });

  it('shows exp/iat as ISO dates', async () => {
    const r = await process({ text: makeJwt(), options: defaults, signal: abort, onProgress: noopProgress });
    const iatIso = new Date(1767139200 * 1000).toISOString();
    const expIso = new Date(1798675200 * 1000).toISOString();
    expect(r.text).toContain(`Issued at (iat): ${iatIso}`);
    expect(r.text).toContain(`Expires (exp): ${expIso}`);
  });

  it('sortKeys sorts JSON keys alphabetically', async () => {
    const r = await process({ text: makeJwt(), options: { sortKeys: true }, signal: abort, onProgress: noopProgress });
    const headerJson = r.text.slice(0, r.text.indexOf('}'));
    expect(headerJson.indexOf('"alg"')).toBeLessThan(headerJson.indexOf('"typ"'));
  });

  it('rejects wrong part counts', async () => {
    await expect(process({ text: 'onlytwo.parts', options: defaults, signal: abort, onProgress: noopProgress }))
      .rejects.toThrow(/expected 3 dot-separated parts.*got 2/);
    await expect(process({ text: 'a.b.c.d', options: defaults, signal: abort, onProgress: noopProgress }))
      .rejects.toThrow(/got 4/);
  });

  it('rejects empty input', async () => {
    await expect(process({ text: '', options: defaults, signal: abort, onProgress: noopProgress }))
      .rejects.toThrow(/Paste a JWT first/);
  });

  it('rejects invalid base64url parts', async () => {
    await expect(process({ text: '!!not-base64!!.${b64url(PAYLOAD)}.${sig}', options: defaults, signal: abort, onProgress: noopProgress }))
      .rejects.toThrow(/header is not valid base64url/);
  });

  it('rejects parts that are not JSON objects', async () => {
    const payloadB64 = btoa('"just a string"').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await expect(process({ text: `${b64url(HEADER)}.${payloadB64}.sig`, options: defaults, signal: abort, onProgress: noopProgress }))
      .rejects.toThrow(/payload does not contain valid JSON/);
  });

  it('handles unicode payloads', async () => {
    const r = await process({ text: makeJwt({ name: 'Ádám 🎉' }), options: defaults, signal: abort, onProgress: noopProgress });
    expect(r.text).toContain('Ádám 🎉');
  });

  it('decodeBase64Url tolerates padding-less input', () => {
    expect(decodeBase64Url('aGVsbG8')).toBe('hello');
  });

  it('respects the AbortSignal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(process({ text: makeJwt(), options: defaults, signal: controller.signal, onProgress: noopProgress }))
      .rejects.toMatchObject({ name: 'AbortError' });
  });
});