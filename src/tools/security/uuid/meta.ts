import type { GeneratorToolMeta } from '@/lib/registry';

export const meta: GeneratorToolMeta = {
  slug: 'uuid',
  category: 'security',
  title: 'UUID Generator',
  description:
    'Generate RFC 9562 UUIDs in your browser — v4 (fully random) or v7 (time-ordered, great for database keys). Crypto-random, one per line, bulk copy and download.',
  keywords: ['uuid', 'guid', 'generator', 'v4', 'v7', 'random', 'rfc9562'],
  status: 'live',
  shell: 'generator',
  version: 1,
  config: {
    preview: 'text',
    options: [
      {
        key: 'version',
        label: 'Version',
        type: 'select',
        default: 'v4',
        options: [
          { label: 'v4 — fully random', value: 'v4' },
          { label: 'v7 — time-ordered ( sortable keys)', value: 'v7' },
        ],
      },
      { key: 'count', label: 'How many', type: 'range', min: 1, max: 100, step: 1, default: 5 },
      { key: 'uppercase', label: 'Uppercase', type: 'boolean', default: false },
      { key: 'braces', label: 'Wrap in braces {…}', type: 'boolean', default: false },
    ],
  },
  dependencies: { wasm: [], worker: false },
};