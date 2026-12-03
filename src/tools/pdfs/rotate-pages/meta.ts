import type { FileToolMeta } from '@/lib/registry';

export const meta: FileToolMeta = {
  slug: 'rotate-pages',
  category: 'pdfs',
  title: 'Rotate Pages',
  description:
    'Turn PDF pages 90°, 180°, or 270° — all pages or just a range you enter. Rotation adds to any rotation the page already has. Runs in your browser with pdf-lib.',
  keywords: ['rotate', 'turn', 'pages', 'pdf', 'landscape', 'portrait', 'orientation'],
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
        key: 'angle',
        label: 'Rotation',
        type: 'select',
        default: '90',
        options: [
          { label: '90° clockwise', value: '90' },
          { label: '180°', value: '180' },
          { label: '270° (90° counter-clockwise)', value: '270' },
        ],
      },
      {
        key: 'pages',
        label: 'Pages',
        type: 'text',
        default: '',
        placeholder: 'Leave empty for all pages, e.g. 1-3, 7',
        help: 'Rotation adds to any existing page rotation',
      },
    ],
  },
  dependencies: { wasm: [], worker: true, estimatedMemoryMB: 150 },
};