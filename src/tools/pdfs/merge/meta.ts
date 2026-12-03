import type { BatchToolMeta } from '@/lib/registry';

export const meta: BatchToolMeta = {
  slug: 'merge',
  category: 'pdfs',
  title: 'Merge PDFs',
  description:
    'Combine multiple PDF files into one, in your browser (pdf-lib, in a Web Worker). Drag to reorder. Encrypted, corrupt, or non-PDF files are skipped with a clear message.',
  keywords: ['merge', 'combine', 'join', 'pdf', 'pages', 'concatenate'],
  status: 'live',
  shell: 'batch',
  version: 1,
  config: {
    accept: ['application/pdf'],
    maxFileSize: 100 * 1024 * 1024, // 100 MB per file
    maxFiles: 50,
    outputFormat: 'pdf',
    allowReorder: true,
    outputNameTemplate: 'merged-{date}.pdf',
    outputMode: 'single',
    options: [],
  },
  dependencies: { wasm: [], worker: true, estimatedMemoryMB: 200 },
};