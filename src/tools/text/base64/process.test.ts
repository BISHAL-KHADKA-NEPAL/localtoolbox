/**
 * Base64 Encode / Decode tests.
 */
import { describe, it, expect } from 'vitest';
import { process } from './process';

const abort = new AbortController().signal;
const noopProgress = () => {};

const encode = (text: string, opts: Record<string, unknown> = {}) =>
  process({ text, options: { mode: 'encode', ...opts }, signal: abort, onProgress: noopProgress });
const decode = (text: string, opts: Record<string, unknown> = {}) =>
  process({ text, options: { mode: 'decode', ...opts }, signal: abort, onProgress: noopProgress });

describe('base64 encode', () => {
  it('encodes ASCII', async () => {
    expect((await encode('hello')).text).toBe('aGVsbG8=');
    expect((await encode('hello world')).text).toBe('aGVsbG8gd29ybGQ=');
  });

  it('encodes unicode (emoji) via UTF-8', async () => {
    const out = (await encode('héllo 🎉')).text;
    expect((await decode(out)).text).toBe('héllo 🎉');
  });

  it('url-safe alphabet swaps +/ for -_ and strips padding', async () => {
    // 'subjects?_/' produces + and / in standard base64
    const std = (await encode('subjects?~/')).text;
    expect(std).toMatch(/[+/]/);
    const safe = (await encode('subjects?~/', { urlSafe: true })).text;
    expect(safe).not.toMatch(/[+/=]/);
    expect(safe).toMatch(/[-_]/);
    // round-trips
    expect((await decode(safe, { urlSafe: true })).text).toBe('subjects?~/');
  });

  it('empty input → empty output', async () => {
    expect((await encode('')).text).toBe('');
  });
});

describe('base64 decode', () => {
  it('decodes ASCII', async () => {
    expect((await decode('aGVsbG8=')).text).toBe('hello');
  });

  it('tolerates missing padding and whitespace/line breaks', async () => {
    expect((await decode('aGVsbG8')).text).toBe('hello');
    expect((await decode('aGVs\nbG8=')).text).toBe('hello');
  });

  it('accepts url-safe input automatically (no option needed)', async () => {
    // encode a string whose base64 contains + or /, then strip padding
    // (url-safe form) — decode auto-detects the - and _ characters
    const safe = (await encode('subjects?~/', { urlSafe: true })).text;
    expect(safe).toMatch(/[-_]/);
    expect((await decode(safe)).text).toBe('subjects?~/');
  });

  it('rejects invalid characters with a clear message', async () => {
    await expect(decode('not**valid**base64!!')).rejects.toThrow(/Not valid Base64/);
  });

  it('rejects bytes that are not valid UTF-8', async () => {
    // 0xFF 0xFE is not valid UTF-8
    await expect(decode('//4=')).rejects.toThrow(/not valid UTF-8/);
  });

  it('empty input → empty output', async () => {
    expect((await decode('')).text).toBe('');
  });
});

describe('meta', () => {
  it('reports mode and lengths', async () => {
    const r = await encode('hello');
    expect(r.meta).toMatchObject({ mode: 'encode', inputLength: 5, outputLength: 8 });
  });
});