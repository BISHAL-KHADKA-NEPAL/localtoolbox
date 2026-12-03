import type { FileToolMeta } from '@/lib/registry';

export const meta: FileToolMeta = {
  slug: 'compress',
  category: 'images',
  title: 'Compress Image',
  description:
    'Reduce JPEG/PNG file size locally with MozJPEG and OxiPNG (WASM, in a Web Worker). No uploads.',
  keywords: ['compress', 'jpeg', 'jpg', 'png', 'optimize', 'mozjpeg', 'oxipng', 'wasm'],
  status: 'live',
  shell: 'file',
  version: 1,
  config: {
    accept: ['image/jpeg', 'image/png'],
    maxFileSize: 50 * 1024 * 1024, // 50 MB
    maxFiles: 1,
    outputFormat: 'original',
    options: [
      { key: 'quality', label: 'Quality', type: 'range', min: 10, max: 95, step: 1, default: 60, help: 'JPEG encode quality; for PNG it maps to OxiPNG effort' },
      { key: 'progressive', label: 'Progressive JPEG', type: 'boolean', default: true },
    ],
  },
  dependencies: { wasm: ['@jsquash/jpeg', '@jsquash/oxipng'], worker: true, estimatedMemoryMB: 150 },
};