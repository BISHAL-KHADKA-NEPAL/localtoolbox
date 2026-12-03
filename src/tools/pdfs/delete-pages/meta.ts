import type { FileToolMeta } from '@/lib/registry';

export const meta: FileToolMeta = {
  slug: 'delete-pages',
  category: 'pdfs',
  title: 'Delete Pages',
  description:
    'Remove pages from a PDF and download the rest. Enter ranges like 2, 5-7. Refuses to delete every page. Runs in your browser with pdf-lib.',
  keywords: ['delete', 'remove', 'pages', 'pdf', 'ranges'],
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
        label: 'Pages to delete',
        type: 'text',
        default: '',
        placeholder: 'e.g. 2, 5-7',
        help: 'Leave empty to keep every page',
      },
    ],
  },
  dependencies: { wasm: [], worker: true, estimatedMemoryMB: 150 },
};