import type { ViewerToolMeta } from '@/lib/registry';

export const meta: ViewerToolMeta = {
  slug: 'viewer',
  category: 'pdfs',
  title: 'PDF Viewer',
  description:
    'Read PDFs right in your browser — zoom, page navigation and full-document text search with highlighted matches. Files never leave your device: pages render locally with pdf.js.',
  keywords: [
    'pdf',
    'viewer',
    'read',
    'reader',
    'zoom',
    'search',
    'view',
    'open',
  ],
  status: 'live',
  shell: 'viewer',
  version: 1,
  config: {
    accept: ['application/pdf'],
    maxFileSize: 100 * 1024 * 1024,
    maxFiles: 1,
  },
  dependencies: { wasm: [], worker: false, estimatedMemoryMB: 200 },
  related: ['reorder-pages', 'split', 'extract-pages'],
};
