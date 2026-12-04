import type { TextToolMeta } from '@/lib/registry';

export const meta: TextToolMeta = {
  slug: 'jwt-decoder',
  category: 'text',
  title: 'JWT Decoder',
  description:
    'Decode a JSON Web Token’s header and payload as readable JSON — signatures are shown but never verified (this tool has no keys). Exp/iat timestamps are shown as dates.',
  keywords: ['jwt', 'decode', 'token', 'header', 'payload', 'claims', 'base64url'],
  status: 'live',
  shell: 'text',
  version: 1,
  config: {
    placeholder: 'Paste a JWT (header.payload.signature)…',
    options: [
      { key: 'sortKeys', label: 'Sort JSON keys alphabetically', type: 'boolean', default: false },
    ],
  },
  dependencies: { wasm: [], worker: false },
};