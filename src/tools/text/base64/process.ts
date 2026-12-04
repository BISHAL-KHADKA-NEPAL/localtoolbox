/**
 * Base64 Encode / Decode — main-thread process (TextEncoder/TextDecoder,
 * btoa/atob). Unicode-safe: encode uses UTF-8 bytes, decode validates UTF-8.
 */

import type { TextProcessFn } from '@/lib/registry';

const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export const process: TextProcessFn = async ({ text, options, signal, onProgress }) => {
  const mode = options.mode === 'decode' ? 'decode' : 'encode';
  const urlSafe = options.urlSafe === true;
  onProgress(0.2);
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  let output: string;
  if (mode === 'encode') {
    let b64 = bytesToBase64(new TextEncoder().encode(text));
    if (urlSafe) b64 = b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    output = b64;
  } else {
    // strip whitespace the user may have pasted with line breaks
    let normalized = text.replace(/\s+/g, '');
    if (urlSafe || /[-_]/.test(normalized)) {
      normalized = normalized.replace(/-/g, '+').replace(/_/g, '/');
    }
    while (normalized.length % 4 !== 0) normalized += '=';
    if (normalized.length === 0) {
      output = '';
    } else if (!BASE64_RE.test(normalized)) {
      throw new Error('Not valid Base64 — expected characters A-Z, a-z, 0-9, +, /, and = padding');
    } else {
      const binary = atob(normalized);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      try {
        output = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        throw new Error('Decoded bytes are not valid UTF-8 text');
      }
    }
  }

  onProgress(1);
  return {
    text: output,
    meta: {
      mode,
      inputLength: text.length,
      outputLength: output.length,
    },
  };
};