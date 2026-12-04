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
  status: 'live',
  shell: 'file',
  version: 1,
  config: {
    // .docx converts; legacy .doc is ACCEPTED by the shell so users get the
    // precise "Save As → .docx" error from process.ts (magic bytes are sniffed
    // in the worker, so a renamed file is caught too).
    accept: ['.docx', '.doc'],
    maxFileSize: 100 * 1024 * 1024,
    maxFiles: 1,
    outputFormat: 'pdf',
    options: [],
  },
  dependencies: { wasm: [], worker: true, estimatedMemoryMB: 300 },
};
