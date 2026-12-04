import type { TextToolMeta } from '@/lib/registry';

export const meta: TextToolMeta = {
  slug: 'url-encode',
  category: 'text',
  title: 'URL Encode / Decode',
  description:
    'Escape text for URLs (percent-encoding) and decode it back — as a full URI or a query-string component, with optional + for spaces.',
  keywords: ['url', 'encode', 'decode', 'percent', 'uri', 'query', 'escape'],
  status: 'live',
  shell: 'text',
  version: 1,
  config: {
    placeholder: 'Type or paste text / a URL…',
    options: [
      {
        key: 'mode',
        label: 'Mode',
        type: 'select',
        default: 'encode',
        options: [
          { label: 'Encode', value: 'encode' },
          { label: 'Decode', value: 'decode' },
        ],
      },
      {
        key: 'scope',
        label: 'Scope',
        type: 'select',
        default: 'component',
        options: [
          { label: 'Component (escape &, =, / …)', value: 'component' },
          { label: 'Full URI (keep &, =, / …)', value: 'uri' },
        ],
        help: 'Component is right for query-string values; URI keeps URL structure characters',
      },
      { key: 'plusForSpace', label: 'Use + for spaces (form style)', type: 'boolean', default: false },
    ],
  },
  dependencies: { wasm: [], worker: false },
};