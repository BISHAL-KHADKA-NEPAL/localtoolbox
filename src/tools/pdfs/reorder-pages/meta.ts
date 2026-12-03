import type { PagesToolMeta } from '@/lib/registry';

export const meta: PagesToolMeta = {
  slug: 'reorder-pages',
  category: 'pdfs',
  title: 'Reorder Pages',
  description:
    'Rearrange the pages of a PDF by dragging page thumbnails, then download the reordered file. Arrow buttons work too. Runs in your browser with pdf.js and pdf-lib.',
  keywords: ['reorder', 'rearrange', 'pages', 'pdf', 'thumbnails', 'drag', 'sort', 'organize'],
  status: 'live',
  shell: 'pages',
  version: 1,
  config: {
    accept: ['application/pdf'],
    maxFileSize: 100 * 1024 * 1024,
    maxFiles: 1,
    thumbnailWidth: 120,
    thumbCap: 100,
    options: [],
  },
  dependencies: { wasm: [], worker: true, estimatedMemoryMB: 200 },
};