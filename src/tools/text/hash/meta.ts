import type { TextToolMeta } from '@/lib/registry';

export const meta: TextToolMeta = {
  slug: 'hash',
  category: 'text',
  title: 'Hash Text',
  description:
    'Compute SHA-256, SHA-384, SHA-512, or SHA-1 hashes of text using the browser’s Web Crypto API — hex or Base64 output. Note: these are one-way hashes, not encryption.',
  keywords: ['hash', 'sha256', 'sha512', 'sha1', 'checksum', 'digest', 'crypto'],
  status: 'live',
  shell: 'text',
  version: 1,
  config: {
    placeholder: 'Type or paste text to hash…',
    options: [
      {
        key: 'algorithm',
        label: 'Algorithm',
        type: 'select',
        default: 'SHA-256',
        options: [
          { label: 'SHA-256', value: 'SHA-256' },
          { label: 'SHA-384', value: 'SHA-384' },
          { label: 'SHA-512', value: 'SHA-512' },
          { label: 'SHA-1 (legacy)', value: 'SHA-1' },
        ],
      },
      {
        key: 'format',
        label: 'Output format',
        type: 'select',
        default: 'hex',
        options: [
          { label: 'Hexadecimal', value: 'hex' },
          { label: 'Base64', value: 'base64' },
        ],
      },
      { key: 'uppercase', label: 'Uppercase output', type: 'boolean', default: false },
    ],
  },
  dependencies: { wasm: [], worker: false },
};