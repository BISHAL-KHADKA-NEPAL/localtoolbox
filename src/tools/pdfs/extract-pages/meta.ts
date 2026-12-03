import type { FileToolMeta } from '@/lib/registry';

export const meta: FileToolMeta = {
  slug: 'extract-pages',
  category: 'pdfs',
  title: 'Extract Pages',
  description:
    'Pull selected pages out of a PDF into a new PDF. Enter ranges like 1-3, 5, 8-10. Runs in your browser with pdf-lib.',
  keywords: ['extract', 'pages', 'pdf', 'select', 'ranges', 'split'],
  status: 'live',
  shell: 'file',
  version: 1,
  config: {
    accept: ['application/pdf'],
    maxFileSize: 100 * 1024 * 1024,
    maxFiles: 1,
    outputFormat: 'pdf',
    options: [
      {
        key: 'pages',
        label: 'Pages to extract',
        type: 'text',
        default: '',
        placeholder: 'e.g. 1-3, 5, 8-10',
        help: '1-based pages or ranges; duplicates are ignored',
      },
    ],
  },
  dependencies: { wasm: [], worker: true, estimatedMemoryMB: 150 },
};