/**
 * UUID Generator — main-thread process (crypto.getRandomValues, RFC 9562).
 * GeneratorProcessFn: options in → one UUID per line out.
 */

import type { GeneratorProcessFn } from '@/lib/registry';

export const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const UUID_V7_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function randomBytes(n: number): Uint8Array {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return bytes;
}

/** RFC 9562 v4: 122 random bits, version 4, variant 10xx */
export function uuidV4(): string {
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant 10xx
  return formatUuid(b);
}

/** RFC 9562 v7: 48-bit unix-ms timestamp + 74 random bits (sortable keys) */
export function uuidV7(nowMs = Date.now()): string {
  const b = randomBytes(16);
  // 48-bit big-endian unix milliseconds
  const ts = BigInt(nowMs);
  b[0] = Number((ts >> 40n) & 0xffn);
  b[1] = Number((ts >> 32n) & 0xffn);
  b[2] = Number((ts >> 24n) & 0xffn);
  b[3] = Number((ts >> 16n) & 0xffn);
  b[4] = Number((ts >> 8n) & 0xffn);
  b[5] = Number(ts & 0xffn);
  b[6] = (b[6] & 0x0f) | 0x70; // version 7
  b[8] = (b[8] & 0x3f) | 0x80; // variant 10xx
  return formatUuid(b);
}

function formatUuid(b: Uint8Array): string {
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? Math.round(value) : parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export const process: GeneratorProcessFn = async ({ options, signal, onProgress }) => {
  const version = options.version === 'v7' ? 'v7' : 'v4';
  const count = clampInt(options.count, 1, 100, 5);
  const uppercase = options.uppercase === true;
  const braces = options.braces === true;

  onProgress(0.2);
  const uuids: string[] = [];
  for (let i = 0; i < count; i++) {
    if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');
    uuids.push(version === 'v7' ? uuidV7() : uuidV4());
    if (i % 20 === 0) onProgress(0.2 + (0.7 * (i + 1)) / count);
  }

  let lines = uppercase ? uuids.map((u) => u.toUpperCase()) : uuids;
  if (braces) lines = lines.map((u) => `{${u}}`);

  onProgress(1);
  return {
    blob: new Blob([lines.join('\n')], { type: 'text/plain' }),
    mime: 'text/plain',
    meta: {
      count,
      version,
      uppercase,
      braces,
      outputName: `uuids-${version}.txt`,
    },
  };
};