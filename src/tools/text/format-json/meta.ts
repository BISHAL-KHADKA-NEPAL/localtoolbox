import type { ToolMeta } from '@/lib/registry';

export const meta: ToolMeta = {
  slug: 'format-json',
  category: 'text',
  title: 'Format JSON',
  description: 'Pretty-print, minify, or validate JSON with syntax highlighting.',
  keywords: ['json', 'format', 'pretty', 'minify', 'validate', 'syntax'],
  status: 'live',
  shell: 'text',
  version: 1,
  config: {
    placeholder: 'Paste JSON here...',
    language: 'json',
    lineNumbers: true,
    options: [
      { key: 'indent', label: 'Indent', type: 'range', min: 1, max: 8, step: 1, default: 2 },
      { key: 'minify', label: 'Minify instead', type: 'boolean', default: false },
      { key: 'sortKeys', label: 'Sort keys alphabetically', type: 'boolean', default: false },
    ],
  },
  dependencies: { wasm: [], worker: false },
};