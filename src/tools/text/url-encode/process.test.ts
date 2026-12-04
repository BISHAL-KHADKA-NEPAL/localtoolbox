/**
 * URL Encode / Decode tests.
 */
import { describe, it, expect } from 'vitest';
import { process } from './process';

const abort = new AbortController().signal;
const noopProgress = () => {};

const run = (text: string, opts: Record<string, unknown>) =>
  process({ text, options: opts, signal: abort, onProgress: noopProgress });
const encode = (text: string, opts: Record<string, unknown> = {}) => run(text, { mode: 'encode', ...opts });
const decode = (text: string, opts: Record<string, unknown> = {}) => run(text, { mode: 'decode', ...opts });

describe('url encode', () => {
  it('component mode escapes reserved characters', async () => {
    expect((await encode('a&b=c/d e')).text).toBe('a%26b%3Dc%2Fd%20e');
  });

  it('uri mode keeps URL structure characters', async () => {
    expect((await encode('https://example.com/a b?q=1', { scope: 'uri' })).text).toBe(
      'https://example.com/a%20b?q=1',
    );
  });

  it('plusForSpace converts %20 to +', async () => {
    expect((await encode('a b', { plusForSpace: true })).text).toBe('a+b');
  });

  it('unicode is percent-encoded as UTF-8', async () => {
    expect((await encode('é')).text).toBe('%C3%A9');
  });
});

describe('url decode', () => {
  it('component decode restores characters', async () => {
    expect((await decode('a%26b%3Dc%2Fd%20e')).text).toBe('a&b=c/d e');
  });

  it('plusForSpace turns + into space', async () => {
    expect((await decode('a+b', { plusForSpace: true })).text).toBe('a b');
  });

  it('without plusForSpace, + is preserved', async () => {
    expect((await decode('a+b')).text).toBe('a+b');
  });

  it('rejects malformed percent-encoding', async () => {
    await expect(decode('100%')).rejects.toThrow(/Malformed percent-encoding/);
    await expect(decode('%ZZ')).rejects.toThrow(/Malformed percent-encoding/);
  });
});

describe('round-trip', () => {
  it('encode → decode returns the original', async () => {
    const original = 'hello world & friends? q=json#top é🎉';
    const encoded = (await encode(original)).text;
    expect((await decode(encoded)).text).toBe(original);
  });
});