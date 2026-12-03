import type { GeneratorToolMeta } from '@/lib/registry';

export const meta: GeneratorToolMeta = {
  slug: 'password',
  category: 'security',
  title: 'Password Generator',
  description:
    'Generate strong random passwords in your browser using the Web Crypto API — choose length and character sets, exclude look-alike characters, and copy or download the list.',
  keywords: ['password', 'generator', 'random', 'secure', 'crypto', 'entropy', 'strong'],
  status: 'live',
  shell: 'generator',
  version: 1,
  config: {
    preview: 'text',
    options: [
      { key: 'length', label: 'Length', type: 'range', min: 8, max: 128, step: 1, default: 20 },
      { key: 'count', label: 'How many', type: 'range', min: 1, max: 50, step: 1, default: 5 },
      { key: 'lower', label: 'Lowercase (a-z)', type: 'boolean', default: true },
      { key: 'upper', label: 'Uppercase (A-Z)', type: 'boolean', default: true },
      { key: 'digits', label: 'Digits (0-9)', type: 'boolean', default: true },
      { key: 'symbols', label: 'Symbols (!@#$…)', type: 'boolean', default: true },
      {
        key: 'excludeAmbiguous',
        label: 'Exclude look-alikes (0 O 1 l I |)',
        type: 'boolean',
        default: false,
        help: 'Avoids characters that are easy to misread',
      },
      { key: 'requireEach', label: 'Require at least one of each set', type: 'boolean', default: true },
    ],
  },
  dependencies: { wasm: [], worker: false },
};