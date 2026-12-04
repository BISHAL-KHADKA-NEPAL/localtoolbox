/**
 * URL Encode / Decode — main-thread process (encodeURIComponent/decodeURIComponent).
 */

import type { TextProcessFn } from '@/lib/registry';

export const process: TextProcessFn = async ({ text, options, signal, onProgress }) => {
  const mode = options.mode === 'decode' ? 'decode' : 'encode';
  const scope = options.scope === 'uri' ? 'uri' : 'component';
  const plusForSpace = options.plusForSpace === true;
  onProgress(0.2);
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  let output: string;
  if (mode === 'encode') {
    output = scope === 'uri' ? encodeURI(text) : encodeURIComponent(text);
    if (plusForSpace) output = output.replace(/%20/g, '+');
  } else {
    // Decode: treat + as a space when requested (form-encoded input)
    const prepared = plusForSpace ? text.replace(/\+/g, '%20') : text;
    const decodeFn = scope === 'uri' ? decodeURI : decodeURIComponent;
    try {
      output = decodeFn(prepared);
    } catch {
      throw new Error('Malformed percent-encoding — a % must be followed by two hex digits');
    }
  }

  onProgress(1);
  return {
    text: output,
    meta: { mode, scope, plusForSpace, inputLength: text.length, outputLength: output.length },
  };
};