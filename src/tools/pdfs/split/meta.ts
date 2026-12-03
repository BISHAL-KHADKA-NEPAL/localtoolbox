import type { FileToolMeta } from '@/lib/registry';

export const meta: FileToolMeta = {
  slug: 'split',
  category: 'pdfs',
  title: 'Split PDF',
  description:
    'Split a PDF into separate files — by page ranges you enter, one file per page, or one file every N pages — and download them as a ZIP. Runs in your browser with pdf-lib.',
  keywords: ['split', 'pdf', 'pages', 'ranges', 'zip', 'separate', 'divide'],
  status: 'live',
  shell: 'file',
  version: 1,
  config: {
    accept: ['application/pdf'],
    maxFileSize: 100 * 1024 * 1024,
    maxFiles: 1,
    outputFormat: 'zip',
    options: [
      {
        key: 'mode',
        label: 'Split mode',
        type: 'select',
        default: 'ranges',
        options: [
          { label: 'By page ranges (one file per range)', value: 'ranges' },
          { label: 'Every page (one file per page)', value: 'every-page' },
          { label: 'Every N pages (chunked)', value: 'every-n' },
        ],
      },
      {
        key: 'ranges',
        label: 'Page ranges',
        type: 'text',
        default: '',
        placeholder: 'e.g. 1-3, 4-6, 7',
        help: 'Used only in "By page ranges" mode — each range becomes one file',
      },
      {
        key: 'everyN',
        label: 'N (pages per file)',
        type: 'text',
        default: '2',
        placeholder: 'e.g. 3',
        help: 'Used only in "Every N pages" mode',
      },
    ],
  },
  dependencies: { wasm: [], worker: true, estimatedMemoryMB: 200 },
};