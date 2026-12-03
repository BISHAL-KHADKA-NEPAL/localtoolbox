import type { TextProcessFn } from '@/lib/registry';

function sortObjectKeys(obj: unknown): unknown {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sortObjectKeys);
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(obj as Record<string, unknown>).sort()) {
    sorted[key] = sortObjectKeys((obj as Record<string, unknown>)[key]);
  }
  return sorted;
}

export const process: TextProcessFn = async ({ text, options, signal, onProgress }) => {
  // Handle empty input
  if (!text.trim()) {
    return { text: '', meta: { valid: true, originalLength: 0 } };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    throw new Error(`Invalid JSON: ${e instanceof Error ? e.message : 'parse error'}`);
  }

  // Report initial progress
  onProgress(0.3);

  // Check for abort
  if (signal.aborted) {
    throw new Error('Operation cancelled');
  }

  const indent = typeof options.indent === 'number' ? options.indent : 2;
  const minify = options.minify === true;
  const sortKeys = options.sortKeys === true;

  let output: string;

  if (sortKeys) {
    parsed = sortObjectKeys(parsed);
  }

  if (minify) {
    output = JSON.stringify(parsed);
  } else {
    output = JSON.stringify(parsed, null, indent);
  }

  onProgress(0.8);

  if (signal.aborted) {
    throw new Error('Operation cancelled');
  }

  onProgress(1);

  return {
    text: output,
    meta: {
      valid: true,
      originalLength: text.length,
      formattedLength: output.length,
      compressionRatio: text.length > 0 ? output.length / text.length : 1,
    },
  };
};