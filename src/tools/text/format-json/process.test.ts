import { describe, it, expect } from 'vitest';
import { process } from './process';

describe('format-json', () => {
  const defaultOptions = { indent: 2, minify: false, sortKeys: false };
  const signal = new AbortController().signal;
  const onProgress = () => {};

  it('formats valid JSON with default indent', async () => {
    const input = '{"b":2,"a":1}';
    const result = await process({ text: input, options: defaultOptions, signal, onProgress });
    expect(result.text).toBe('{\n  "b": 2,\n  "a": 1\n}');
    expect(result.meta?.valid).toBe(true);
  });

  it('formats with custom indent', async () => {
    const input = '{"a":1}';
    const result = await process({ text: input, options: { ...defaultOptions, indent: 4 }, signal, onProgress });
    expect(result.text).toBe('{\n    "a": 1\n}');
  });

  it('minifies JSON', async () => {
    const input = '{\n  "a": 1,\n  "b": 2\n}';
    const result = await process({ text: input, options: { ...defaultOptions, minify: true }, signal, onProgress });
    expect(result.text).toBe('{"a":1,"b":2}');
  });

  it('sorts keys alphabetically', async () => {
    const input = '{"b":2,"a":1}';
    const result = await process({ text: input, options: { ...defaultOptions, sortKeys: true }, signal, onProgress });
    expect(result.text).toBe('{\n  "a": 1,\n  "b": 2\n}');
  });

  it('handles empty input', async () => {
    const result = await process({ text: '', options: defaultOptions, signal, onProgress });
    expect(result.text).toBe('');
    expect(result.meta?.valid).toBe(true);
  });

  it('handles whitespace-only input', async () => {
    const result = await process({ text: '   \n\t  ', options: defaultOptions, signal, onProgress });
    expect(result.text).toBe('');
  });

  it('rejects invalid JSON', async () => {
    await expect(process({ text: '{invalid}', options: defaultOptions, signal, onProgress }))
      .rejects.toThrow('Invalid JSON');
  });

  it('rejects truncated JSON', async () => {
    await expect(process({ text: '{"a":1', options: defaultOptions, signal, onProgress }))
      .rejects.toThrow('Invalid JSON');
  });

  it('handles nested objects', async () => {
    const input = '{"a":{"b":{"c":1}}}';
    const result = await process({ text: input, options: defaultOptions, signal, onProgress });
    expect(result.text).toContain('"c": 1');
  });

  it('handles arrays', async () => {
    const input = '[3,1,2]';
    const result = await process({ text: input, options: defaultOptions, signal, onProgress });
    expect(result.text).toBe('[\n  3,\n  1,\n  2\n]');
  });

  it('reports progress', async () => {
    const progressCalls: number[] = [];
    const trackingProgress = (p: number) => progressCalls.push(p);
    await process({ text: '{"a":1}', options: defaultOptions, signal, onProgress: trackingProgress });
    expect(progressCalls.length).toBeGreaterThan(0);
    expect(progressCalls[progressCalls.length - 1]).toBe(1);
  });

  it('respects AbortSignal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(process({ text: '{"a":1}', options: defaultOptions, signal: controller.signal, onProgress }))
      .rejects.toThrow('Operation cancelled');
  });

  it('returns meta with length info', async () => {
    const input = '{"a":1}';
    const result = await process({ text: input, options: defaultOptions, signal, onProgress });
    expect(result.meta).toEqual(expect.objectContaining({
      valid: true,
      originalLength: input.length,
      formattedLength: expect.any(Number),
      compressionRatio: expect.any(Number),
    }));
  });
});