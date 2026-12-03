/**
 * Shell interfaces — the four UI archetypes every tool uses.
 * Non-programmer summary: Instead of building 546 different pages,
 * we build 4 reusable "shells" (templates). Each tool just provides
 * its configuration and a process function. The shell handles all the UI:
 * file upload, progress bars, download buttons, live previews, etc.
 */

import type { ShellType, ShellConfigMap, ToolMeta, OptionDef } from '@/lib/registry';

/** Props passed to every shell component */
export interface ShellProps<T extends ShellType> {
  /** The tool's metadata (title, description, config, etc.) */
  meta: ToolMeta & { shell: T; config: ShellConfigMap[T] };
  /** The tool's pure process function */
  process: T extends 'text'
    ? import('@/lib/registry').TextProcessFn
    : T extends 'file'
    ? import('@/lib/registry').FileProcessFn
    : T extends 'batch'
    ? import('@/lib/registry').BatchProcessFn
    : import('@/lib/registry').GeneratorProcessFn;
}

/** ============================================
 *  SHELL 1: TextShell — Text in → Text out
 *  ============================================
 *  Use for: Formatters, minifiers, converters, encoders, generators that output text.
 *  Example: "Format JSON" — paste JSON, get formatted JSON.
 *  UI: Two panes (input/output), copy/download buttons, options sidebar, live preview.
 *  Island: Svelte component for debounced live processing + syntax highlighting.
 */

export interface TextShellConfig {
  /** Placeholder text for the input area */
  placeholder?: string;
  /** Language ID for syntax highlighting (e.g., "json", "javascript", "css") */
  language?: string;
  /** Whether to show line numbers */
  lineNumbers?: boolean;
  /** Tool-specific options */
  options: readonly OptionDef[];
}

/** ============================================
 *  SHELL 2: FileShell — File in → File out
 *  ============================================
 *  Use for: Single-file transformations (compress, resize, convert, extract).
 *  Example: "Compress Image" — drop JPEG/PNG/WebP, get compressed version.
 *  UI: Dropzone → options → progress ring → download/zip.
 *  Island: FileDropzone (Svelte), ProgressRing, batch queue for multiple files.
 *  Streaming: file.stream() → Web Worker → OPFS for large outputs.
 */

export interface FileShellConfig {
  /** Accepted MIME types (e.g., ["image/jpeg", "image/png", "image/webp"]) */
  accept: readonly string[];
  /** Maximum file size in bytes (default: 50MB) */
  maxFileSize: number;
  /** Maximum number of files (default: 1) */
  maxFiles: number;
  /** Output format: 'original' keeps input format, or force specific format */
  outputFormat: 'original' | 'webp' | 'jpeg' | 'png' | 'pdf' | 'zip' | string;
  /** Tool-specific options */
  options: readonly OptionDef[];
}

/** ============================================
 *  SHELL 3: BatchShell — Multiple files → Single output OR Many-to-many
 *  ============================================
 *  Use for: Combining multiple files into one (merge PDFs, create ZIP, sprite sheet)
 *           OR batch converting each file independently (20 images in → 20 WebP out).
 *  Example: "Merge PDFs" — drop 5 PDFs, reorder, get single merged PDF.
 *           "Batch Convert" — drop 20 images, get 20 WebP files as ZIP.
 *  UI: Multi-file dropzone, drag-to-reorder, combined progress, single/multi download.
 *  Island: Sortable list (Svelte), batch options, combined progress.
 */

export interface BatchShellConfig extends FileShellConfig {
  /** Allow user to reorder files before processing */
  allowReorder: boolean;
  /** Output filename template (e.g., "merged-{date}.pdf") */
  outputNameTemplate: string;
  /** Whether to show per-file options (advanced) */
  perFileOptions?: boolean;
  /** Output mode: 'single' (merge) or 'many' (batch convert each file) */
  outputMode: 'single' | 'many';
  /** For 'many' mode: output format for each file */
  manyOutputFormat?: 'original' | 'webp' | 'jpeg' | 'png' | 'pdf' | string;
}

/** ============================================
 *  SHELL 4: GeneratorShell — Options → Generated asset
 *  ============================================
 *  Use for: Tools that create something from nothing (no input file).
 *  Example: "Placeholder Image" — choose size/text/colors, get generated image.
 *  UI: Form controls → live preview → download.
 *  Island: Canvas/OffscreenCanvas preview (Svelte), color picker, font loader.
 */

export interface GeneratorShellConfig {
  /** Preview type for live preview */
  preview: 'canvas' | 'svg' | 'image' | 'text' | 'none';
  /** Canvas dimensions if preview is canvas */
  canvasWidth?: number;
  canvasHeight?: number;
  /** Tool-specific options */
  options: readonly OptionDef[];
}

/** Type-safe config map */
export const ShellConfigSchema = {
  text: {} as TextShellConfig,
  file: {} as FileShellConfig,
  batch: {} as BatchShellConfig,
  generator: {} as GeneratorShellConfig,
} as const;

/** Helper to get config type for a shell */
export type ShellConfig<T extends ShellType> = T extends keyof typeof ShellConfigSchema
  ? typeof ShellConfigSchema[T]
  : never;

/** ============================================
 *  EXAMPLE TOOLS (one per shell)
 *  ============================================
 *  These show how a tool author fills in the config.
 *  The shell handles ALL UI — the tool only provides config + process().
 */

// --- Example 1: TextShell — Format JSON ---
// src/tools/text/format-json/meta.ts
/*
export const meta = {
  slug: 'format-json',
  category: 'text',
  title: 'Format JSON',
  description: 'Pretty-print, minify, or validate JSON with syntax highlighting.',
  keywords: ['json', 'format', 'pretty', 'minify', 'validate', 'syntax'],
  status: 'live' as const,
  shell: 'text' as const,
  version: 1,
  config: {
    placeholder: 'Paste JSON here...',
    language: 'json',
    lineNumbers: true,
    options: [
      { key: 'indent', label: 'Indent', type: 'range', min: 1, max: 8, step: 1, default: 2 },
      { key: 'minify', label: 'Minify instead', type: 'boolean', default: false },
      { key: 'sortKeys', label: 'Sort keys alphabetically', type: 'boolean', default: false },
    ],
  },
  dependencies: { wasm: [], worker: false },
} satisfies ToolMeta;
*/

// --- Example 2: FileShell — Compress Image ---
// src/tools/images/compress/meta.ts
/*
export const meta = {
  slug: 'compress',
  category: 'images',
  title: 'Compress Image',
  description: 'Reduce JPEG/PNG/WebP file size with adjustable quality. Runs locally with mozjpeg/oxipng.',
  keywords: ['compress', 'jpeg', 'png', 'webp', 'optimize', 'mozjpeg', 'oxipng'],
  status: 'live' as const,
  shell: 'file' as const,
  version: 1,
  config: {
    accept: ['image/jpeg', 'image/png', 'image/webp'],
    maxFileSize: 50 * 1024 * 1024, // 50 MB
    maxFiles: 10,
    outputFormat: 'original',
    options: [
      { key: 'quality', label: 'Quality', type: 'range', min: 10, max: 95, default: 75 },
      { key: 'progressive', label: 'Progressive JPEG', type: 'boolean', default: true },
      { key: 'stripMetadata', label: 'Strip metadata (EXIF, ICC)', type: 'boolean', default: true },
    ],
  },
  dependencies: { wasm: ['@jsquash/mozjpeg', '@jsquash/oxipng'], worker: true, estimatedMemoryMB: 100 },
} satisfies ToolMeta;
*/

// --- Example 3: BatchShell — Merge PDFs ---
// src/tools/pdfs/merge/meta.ts
/*
export const meta = {
  slug: 'merge',
  category: 'pdfs',
  title: 'Merge PDFs',
  description: 'Combine multiple PDF files into one, with drag-to-reorder.',
  keywords: ['merge', 'combine', 'join', 'pdf', 'pages'],
  status: 'live' as const,
  shell: 'batch' as const,
  version: 1,
  config: {
    accept: ['application/pdf'],
    maxFileSize: 100 * 1024 * 1024, // 100 MB
    maxFiles: 50,
    outputFormat: 'pdf',
    allowReorder: true,
    outputNameTemplate: 'merged-{date}.pdf',
    options: [
      { key: 'bookmarks', label: 'Create bookmarks from filenames', type: 'boolean', default: true },
      { key: 'compress', label: 'Compress output', type: 'boolean', default: false },
    ],
  },
  dependencies: { wasm: [], worker: true, estimatedMemoryMB: 200 },
} satisfies ToolMeta;
*/

// --- Example 4: GeneratorShell — Placeholder Image ---
// src/tools/design/placeholder/meta.ts
/*
export const meta = {
  slug: 'placeholder',
  category: 'design',
  title: 'Placeholder Image',
  description: 'Generate placeholder images with custom dimensions, colors, and text.',
  keywords: ['placeholder', 'image', 'dummy', 'mock', 'design', 'layout'],
  status: 'live' as const,
  shell: 'generator' as const,
  version: 1,
  config: {
    preview: 'canvas',
    canvasWidth: 800,
    canvasHeight: 600,
    options: [
      { key: 'width', label: 'Width', type: 'range', min: 10, max: 4000, default: 800 },
      { key: 'height', label: 'Height', type: 'range', min: 10, max: 4000, default: 600 },
      { key: 'bgColor', label: 'Background', type: 'color', default: '#e0e0e0' },
      { key: 'textColor', label: 'Text color', type: 'color', default: '#666666' },
      { key: 'text', label: 'Custom text', type: 'text', placeholder: 'Auto: "800 × 600"', default: '' },
      { key: 'fontSize', label: 'Font size', type: 'range', min: 8, max: 120, default: 24 },
    ],
  },
  dependencies: { wasm: [], worker: false },
} satisfies ToolMeta;
*/