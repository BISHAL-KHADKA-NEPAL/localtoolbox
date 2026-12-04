import type { TwoPaneToolMeta } from '@/lib/registry';

export const meta: TwoPaneToolMeta = {
  slug: 'diff',
  category: 'text',
  title: 'Text Diff',
  description:
    'Compare two texts line by line and get a unified diff with context lines. Options to ignore whitespace or letter case. Runs entirely in your browser.',
  keywords: ['diff', 'compare', 'text', 'unified', 'changes', 'difference', 'patch'],
  status: 'live',
  shell: 'twopane',
  version: 1,
  config: {
    mode: 'diff',
    left: { label: 'Original', placeholder: 'Paste the original text…' },
    right: { label: 'Modified', placeholder: 'Paste the modified text…' },
    options: [
      { key: 'context', label: 'Context lines', type: 'range', min: 0, max: 10, step: 1, default: 3 },
      { key: 'ignoreWhitespace', label: 'Ignore whitespace changes', type: 'boolean', default: false },
      { key: 'ignoreCase', label: 'Ignore letter case', type: 'boolean', default: false },
    ],
  },
  dependencies: { wasm: [], worker: false },
};