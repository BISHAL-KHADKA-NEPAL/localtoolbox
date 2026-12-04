/**
 * JWT Decoder — main-thread process.
 * Splits header.payload.signature, decodes base64url, pretty-prints the JSON.
 * The signature is shown verbatim — NEVER verified (no keys, by design).
 */

import type { TextProcessFn } from '@/lib/registry';

/** base64url → UTF-8 string (padding tolerated) */
export function decodeBase64Url(part: string): string {
  let normalized = part.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  while (normalized.length % 4 !== 0) normalized += '=';
  const binary = atob(normalized);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/** Render epoch-seconds claims as ISO dates in a compact summary */
export function summarizeClaims(payload: Record<string, unknown>): string[] {
  const lines: string[] = [];
  const asDate = (key: string, label: string) => {
    const v = payload[key];
    if (typeof v === 'number' && Number.isFinite(v)) {
      const iso = new Date(v * 1000).toISOString();
      lines.push(`${label} (${key}): ${iso}`);
    }
  };
  asDate('iat', 'Issued at');
  asDate('exp', 'Expires');
  asDate('nbf', 'Not before');
  return lines;
}

export const process: TextProcessFn = async ({ text, options, signal, onProgress }) => {
  const sortKeys = options.sortKeys === true;
  const input = text.trim();

  if (!input) throw new Error('Paste a JWT first — it looks like header.payload.signature');
  const parts = input.split('.');
  if (parts.length !== 3) {
    throw new Error(`Not a JWT — expected 3 dot-separated parts (header.payload.signature), got ${parts.length}`);
  }
  onProgress(0.2);
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  const parsePart = (part: string, name: string): Record<string, unknown> => {
    let json: string;
    try {
      json = decodeBase64Url(part);
    } catch {
      throw new Error(`The ${name} is not valid base64url`);
    }
    try {
      const parsed = JSON.parse(json);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('not an object');
      }
      return parsed as Record<string, unknown>;
    } catch {
      throw new Error(`The ${name} does not contain valid JSON`);
    }
  };

  const header = parsePart(parts[0], 'header');
  onProgress(0.5);
  const payload = parsePart(parts[1], 'payload');
  onProgress(0.8);
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  const sort = (obj: Record<string, unknown>): Record<string, unknown> =>
    Object.keys(obj).sort().reduce<Record<string, unknown>>((acc, k) => {
      acc[k] = obj[k];
      return acc;
    }, {});

  const shownHeader = sortKeys ? sort(header) : header;
  const shownPayload = sortKeys ? sort(payload) : payload;

  const sections: string[] = [
    JSON.stringify(shownHeader, null, 2),
    JSON.stringify(shownPayload, null, 2),
  ];

  const claims = summarizeClaims(payload);
  if (claims.length > 0) sections.push(claims.join('\n'));

  sections.push(`--- signature (not verified) ---\n${parts[2]}`);

  onProgress(1);
  return {
    text: sections.join('\n\n'),
    meta: {
      algorithm: typeof header.alg === 'string' ? header.alg : 'unknown',
      subject: typeof payload.sub === 'string' ? payload.sub : undefined,
    },
  };
};