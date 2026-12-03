/**
 * Password Generator — main-thread process (Web Crypto, no worker needed).
 *
 * CSP note: crypto.getRandomValues is not affected by script-src — no eval,
 * no WASM. Zero network. Nothing leaves the page.
 */

import type { GeneratorProcessFn } from '@/lib/registry';

export const LOWER = 'abcdefghijklmnopqrstuvwxyz';
export const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const DIGITS = '0123456789';
export const SYMBOLS = '!@#$%^&*()-_=+[]{};:,.<>?/~';
export const AMBIGUOUS = new Set('0O1lI|'.split(''));

export interface PasswordOptions {
  length: number;
  count: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
  requireEach: boolean;
}

export function resolveCharsets(options: PasswordOptions): string[] {
  const sets: string[] = [];
  const filter = (set: string) =>
    options.excludeAmbiguous ? set.split('').filter((c) => !AMBIGUOUS.has(c)).join('') : set;
  if (options.lower) sets.push(filter(LOWER));
  if (options.upper) sets.push(filter(UPPER));
  if (options.digits) sets.push(filter(DIGITS));
  if (options.symbols) sets.push(filter(SYMBOLS));
  return sets.filter((s) => s.length > 0);
}

/** Shannon-style entropy in bits for a uniformly random string */
export function entropyBits(charsetSize: number, length: number): number {
  if (charsetSize <= 1 || length <= 0) return 0;
  return Math.round(length * Math.log2(charsetSize) * 10) / 10;
}

function randomIndex(maxExclusive: number): number {
  // Rejection sampling: avoid modulo bias
  const limit = Math.floor(0xffffffff / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  let value: number;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return value % maxExclusive;
}

export function generatePassword(sets: string[], length: number, requireEach: boolean): string {
  const all = sets.join('');
  const chars: string[] = [];

  if (requireEach && length >= sets.length) {
    // One guaranteed character from each set, at random positions
    for (const set of sets) chars.push(set[randomIndex(set.length)]);
  }
  while (chars.length < length) chars.push(all[randomIndex(all.length)]);

  // Fisher–Yates with crypto randomness
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.slice(0, length).join('');
}

export const process: GeneratorProcessFn = async ({ options, signal }) => {
  const rawLength = typeof options.length === 'number' ? Math.round(options.length) : parseInt(String(options.length ?? ''), 10);
  const opts: PasswordOptions = {
    length: clampInt(rawLength, 8, 128, 20),
    count: clampInt(options.count, 1, 50, 5),
    lower: options.lower !== false,
    upper: options.upper !== false,
    digits: options.digits !== false,
    symbols: options.symbols !== false,
    excludeAmbiguous: options.excludeAmbiguous === true,
    requireEach: options.requireEach !== false,
  };

  const sets = resolveCharsets(opts);
  if (sets.length === 0) {
    throw new Error('Select at least one character set (lowercase, uppercase, digits, or symbols)');
  }
  // Validate the RAW length so callers can't sneak past requireEach via clamping
  if (Number.isFinite(rawLength) && opts.requireEach && rawLength < sets.length) {
    throw new Error(`Length ${rawLength} is too short to include all ${sets.length} selected character sets`);
  }
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  const passwords: string[] = [];
  for (let i = 0; i < opts.count; i++) {
    if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');
    passwords.push(generatePassword(sets, opts.length, opts.requireEach));
  }

  const charsetSize = sets.join('').length;
  const text = passwords.join('\n');
  const strength = entropyBits(charsetSize, opts.length) >= 100 ? 'Excellent' : entropyBits(charsetSize, opts.length) >= 75 ? 'Strong' : entropyBits(charsetSize, opts.length) >= 50 ? 'Fair' : 'Weak';

  return {
    blob: new Blob([text], { type: 'text/plain' }),
    mime: 'text/plain',
    meta: {
      count: passwords.length,
      length: opts.length,
      charsetSize,
      entropyBits: entropyBits(charsetSize, opts.length),
      strength,
      outputName: 'passwords.txt',
    },
  };
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? Math.round(value) : parseInt(String(value), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}