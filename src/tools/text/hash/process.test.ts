/**
 * Hash Text tests — known NIST/RFC vectors via Web Crypto (Node 20+ provides it).
 */
import { describe, it, expect } from 'vitest';
import { process } from './process';

const abort = new AbortController().signal;
const noopProgress = () => {};

const run = (text: string, opts: Record<string, unknown>) =>
  process({ text, options: opts, signal: abort, onProgress: noopProgress });

describe('hash text', () => {
  it('SHA-256 of "abc" matches the known vector', async () => {
    const r = await run('abc', { algorithm: 'SHA-256', format: 'hex' });
    expect(r.text).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('SHA-1 of "abc" matches the known vector', async () => {
    const r = await run('abc', { algorithm: 'SHA-1', format: 'hex' });
    expect(r.text).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
  });

  it('SHA-512 of "abc" matches the known vector', async () => {
    const r = await run('abc', { algorithm: 'SHA-512', format: 'hex' });
    expect(r.text).toBe(
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    );
  });

  it('SHA-384 of "abc" matches the known vector', async () => {
    const r = await run('abc', { algorithm: 'SHA-384', format: 'hex' });
    expect(r.text).toBe(
      'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7',
    );
  });

  it('base64 output matches hex converted to base64', async () => {
    const hex = (await run('abc', { algorithm: 'SHA-256', format: 'hex' })).text;
    const b64 = (await run('abc', { algorithm: 'SHA-256', format: 'base64' })).text;
    // convert hex → base64 independently
    const bytes = new Uint8Array(hex.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    expect(b64).toBe(btoa(bin));
  });

  it('uppercase option uppercases the digest', async () => {
    const r = await run('abc', { algorithm: 'SHA-256', format: 'hex', uppercase: true });
    expect(r.text).toBe(r.text.toUpperCase());
    expect(r.text).toContain('BA7816BF');
  });

  it('digests differ for different inputs', async () => {
    const a = (await run('abc', {})).text;
    const b = (await run('abd', {})).text;
    expect(a).not.toBe(b);
  });

  it('unicode text hashes via UTF-8 bytes', async () => {
    const r = await run('é', { algorithm: 'SHA-256', format: 'hex' });
    // sha256 of UTF-8 bytes 0xC3 0xA9
    expect(r.text).not.toBe((await run('e', {})).text);
    expect(r.meta?.digestLengthBytes).toBe(32);
  });

  it('empty input produces a valid digest (SHA-256 of empty string)', async () => {
    const r = await run('', { algorithm: 'SHA-256', format: 'hex' });
    expect(r.text).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('respects the AbortSignal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      process({ text: 'abc', options: {}, signal: controller.signal, onProgress: noopProgress }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});