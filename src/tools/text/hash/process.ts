/**
 * Hash Text — main-thread process (Web Crypto subtle.digest).
 * Web Crypto supports SHA-1, SHA-256, SHA-384, SHA-512. MD5 is not available
 * by design (insecure) — the description notes these are one-way hashes.
 */

import type { TextProcessFn } from '@/lib/registry';

export const SUPPORTED = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'] as const;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export const process: TextProcessFn = async ({ text, options, signal, onProgress }) => {
  const algorithm = SUPPORTED.includes(options.algorithm as (typeof SUPPORTED)[number])
    ? (options.algorithm as (typeof SUPPORTED)[number])
    : 'SHA-256';
  const format = options.format === 'base64' ? 'base64' : 'hex';
  const uppercase = options.uppercase === true;

  onProgress(0.3);
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest(algorithm, bytes);
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  const digestBytes = new Uint8Array(digest);
  let output = format === 'base64' ? bytesToBase64(digestBytes) : bytesToHex(digestBytes);
  if (uppercase) output = output.toUpperCase();

  onProgress(1);
  return {
    text: output,
    meta: {
      algorithm,
      format,
      digestLengthBytes: digestBytes.length,
    },
  };
};