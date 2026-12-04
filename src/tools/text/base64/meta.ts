import type { TextToolMeta } from '@/lib/registry';

export const meta: TextToolMeta = {
  slug: 'base64',
  category: 'text',
  title: 'Base64 Encode / Decode',
  description:
    'Convert text to and from Base64, with a URL-safe mode for query strings and tokens. Unicode-safe, no uploads.',
  keywords: ['base64', 'encode', 'decode', 'btoa', 'atob', 'url-safe'],
  status: 'live',
  shell: 'text',
  version: 1,
  config: {
    placeholder: 'Type or paste text…',
    options: [
      {
        key: 'mode',
        label: 'Mode',
        type: 'select',
        default: 'encode',
        options: [
          { label: 'Encode (text → Base64)', value: 'encode' },
          { label: 'Decode (Base64 → text)', value: 'decode' },
        ],
      },
      { key: 'urlSafe', label: 'URL-safe alphabet (- and _ instead of + and /)', type: 'boolean', default: false },
    ],
  },
  dependencies: { wasm: [], worker: false },
};