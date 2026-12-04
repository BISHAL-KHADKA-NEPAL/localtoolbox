import type { FileToolMeta } from '@/lib/registry';

export const meta: FileToolMeta = {
  slug: 'word-to-pdf',
  category: 'business',
  title: 'Word to PDF',
  description:
    'Convert Word .docx documents to PDF right in your browser — paragraphs, headings, lists, tables and images included, with metric-compatible fonts so line breaks land where Word puts them. Runs on your device; nothing is uploaded.',
  keywords: [
    'word',
    'docx',
    'pdf',
    'convert',
    'converter',
    'document',
    'office',
    'offline',
  ],
  status: 'draft', // flipped to 'live' once E2E passes
  shell: 'file',
  version: 1,
  config: {
    // .docx only — the legacy binary .doc format has no practical browser
    // parser; we detect it and show a "Save As → .docx" hint instead.
    accept: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.docx',
    ],
    maxFileSize: 100 * 1024 * 1024,
    maxFiles: 1,
    outputFormat: 'pdf',
    options: [],
  },
  dependencies: { wasm: [], worker: true, estimatedMemoryMB: 300 },
};
