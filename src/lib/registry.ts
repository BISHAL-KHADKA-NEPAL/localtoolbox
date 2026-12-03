/**
 * Core type definitions for the tool registry.
 * This is the contract every tool must follow.
 * Non-programmer summary: This file defines the "shape" of a tool —
 * what metadata it needs (title, description, category), what kind of UI shell it uses,
 * what options it accepts, and what dependencies (WASM, workers) it requires.
 * The build system reads these files automatically to generate all 546 pages.
 */

import type { CategorySlug } from '@/content/categories';
import { z } from 'zod';

/**
 * The four shell archetypes — every tool picks exactly one.
 * - text:    Text in → Text out (formatters, converters, generators)
 * - file:    File in → File out (compress, resize, convert single files)
 * - batch:   Multiple files → Single output (merge PDFs, create ZIP, sprite sheets)
 * - generator: Options → Generated asset (no input file needed)
 */
export type ShellType = 'text' | 'file' | 'batch' | 'generator';

/** Tool status — only 'live' tools are published. 'draft' tools exist in source but are hidden. */
export type ToolStatus = 'draft' | 'live';

/** Base option definition shared by all shells */
export interface BaseOptionDef {
  key: string;           // Machine-readable key (e.g., "quality")
  label: string;         // Human-readable label (e.g., "Quality")
  type: 'range' | 'select' | 'boolean' | 'color' | 'text' | 'file';
  default: unknown;      // Default value
  help?: string;         // Optional tooltip/help text
}

/** Range option (slider) */
export interface RangeOptionDef extends BaseOptionDef {
  type: 'range';
  min: number;
  max: number;
  step?: number;
  default: number;
}

/** Select/dropdown option */
export interface SelectOptionDef extends BaseOptionDef {
  type: 'select';
  options: readonly { label: string; value: string }[];
  default: string;
}

/** Boolean option (checkbox/toggle) */
export interface BooleanOptionDef extends BaseOptionDef {
  type: 'boolean';
  default: boolean;
}

/** Color picker option */
export interface ColorOptionDef extends BaseOptionDef {
  type: 'color';
  default: string; // Hex color like "#ff0000"
}

/** Text input option */
export interface TextOptionDef extends BaseOptionDef {
  type: 'text';
  placeholder?: string;
  default: string;
}

/** File input option (for generator shell) */
export interface FileOptionDef extends BaseOptionDef {
  type: 'file';
  accept?: string[]; // MIME types
  default: null;
}

/** Union of all option types */
export type OptionDef =
  | RangeOptionDef
  | SelectOptionDef
  | BooleanOptionDef
  | ColorOptionDef
  | TextOptionDef
  | FileOptionDef;

/** Helper to extract the value type from an option def */
export type OptionValue<T extends OptionDef> = T extends { default: infer D } ? D : never;

/** Configuration for TextShell — text in, text out */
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

/** Configuration for FileShell — file in, file out */
export interface FileShellConfig {
  /** Accepted MIME types (e.g., ["image/jpeg", "image/png"]) */
  accept: readonly string[];
  /** Maximum file size in bytes (default 50MB) */
  maxFileSize: number;
  /** Maximum number of files (default 1) */
  maxFiles: number;
  /** Output format: 'original' keeps input format, or force a specific format */
  outputFormat: 'original' | 'webp' | 'jpeg' | 'png' | 'pdf' | 'zip' | string;
  /** Tool-specific options */
  options: readonly OptionDef[];
}

/** Configuration for BatchShell — multiple files in, single output OR many-to-many */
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

/** Configuration for GeneratorShell — options in, generated asset out */
export interface GeneratorShellConfig {
  /** Preview type for live preview */
  preview: 'canvas' | 'svg' | 'image' | 'text' | 'none';
  /** Canvas dimensions if preview is canvas */
  canvasWidth?: number;
  canvasHeight?: number;
  /** Tool-specific options */
  options: readonly OptionDef[];
}

/** Map shell type to its config type */
export type ShellConfigMap = {
  text: TextShellConfig;
  file: FileShellConfig;
  batch: BatchShellConfig;
  generator: GeneratorShellConfig;
};

/** Extract config type for a given shell */
export type ShellConfig<T extends ShellType> = ShellConfigMap[T];

/** Dependencies a tool needs (for preload hints and license audit) */
export interface ToolDependencies {
  /** npm package names of WASM modules (e.g., ["@jsquash/mozjpeg", "@jsquash/oxipng"]) */
  wasm: readonly string[];
  /** Whether this tool uses a Web Worker for heavy processing */
  worker: boolean;
  /** Estimated memory usage in MB (for OPFS vs memory decision) */
  estimatedMemoryMB?: number;
}

/** Complete tool metadata — stored in each tool's meta.ts */
export interface ToolMeta {
  /** URL-safe unique identifier within category (e.g., "compress") */
  slug: string;
  /** Category slug (must match one from categories.ts) */
  category: CategorySlug;
  /** Human-readable title (e.g., "Compress Image") */
  title: string;
  /** One-sentence description for search results and category pages */
  description: string;
  /** Keywords for search indexing (max 10) */
  keywords: readonly string[];
  /** Publication status — only 'live' appears in nav, search, sitemap */
  status: ToolStatus;
  /** Which shell archetype this tool uses */
  shell: ShellType;
  /** Schema version for migration detection */
  version: number;
  /** Shell-specific configuration (validated by the shell) */
  config: ShellConfigMap[ShellType];
  /** External dependencies (WASM packages, worker flag) */
  dependencies: ToolDependencies;
  /** Optional: author attribution */
  author?: string;
  /** Optional: related tool slugs for "see also" */
  related?: readonly string[];
}

/** Type guard to check if a tool is live */
export function isLiveTool(meta: ToolMeta): boolean {
  return meta.status === 'live';
}

/** Zod schema for runtime validation of ToolMeta (used in tests) */
export const ToolMetaSchema = z.object({
  slug: z.string().min(1).max(64).regex(/^[a-z0-9-]+$/),
  category: z.string(),
  title: z.string().min(1).max(100),
  description: z.string().min(1).max(300),
  keywords: z.array(z.string().max(30)).max(10),
  status: z.enum(['draft', 'live']),
  shell: z.enum(['text', 'file', 'batch', 'generator']),
  version: z.number().int().positive(),
  config: z.unknown(), // Shell-specific, validated by shell
  dependencies: z.object({
    wasm: z.array(z.string()),
    worker: z.boolean(),
    estimatedMemoryMB: z.number().optional(),
  }),
  author: z.string().optional(),
  related: z.array(z.string()).optional(),
});

/**
 * Process function contract — takes File/Blob + options, returns Blobs.
 * 
 * Non-programmer summary: Every tool's process.ts exports a `process` function
 * that receives the input file(s) and user options, and returns the output file(s).
 * It runs in a Web Worker for heavy tools (images, video, large files).
 * 
 * Worker loading:
 * - Tool author sets `dependencies.worker: true` in meta.ts
 * - Shell creates a Worker from `../../../tools/${category}/${slug}/worker.ts`
 * - Worker loads WASM modules via dynamic import (e.g., `@jsquash/mozjpeg`)
 * - Shell streams File → Worker via MessageChannel, gets Blob back
 * - For very large files (>100MB), streams directly to OPFS
 */

/** Text in → Text out (formatters, converters, generators) */
export type TextProcessFn = (input: {
  readonly text: string;
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number) => void;
}) => Promise<{ readonly text: string; readonly meta?: Readonly<Record<string, unknown>> }>;

/** File in → File out (compress, resize, convert, hash) */
export type FileProcessFn = (input: {
  readonly file: File;
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number) => void;
}) => Promise<{ readonly blob: Blob; readonly mime: string; readonly meta?: Readonly<Record<string, unknown>> }>;

/** Multiple files in → Single output (merge) OR Many-to-many (batch convert each) */
export type BatchProcessFn = (input: {
  readonly files: readonly File[];
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number, currentFile?: number, totalFiles?: number) => void;
}) => Promise<
  | { readonly mode: 'single'; readonly blob: Blob; readonly mime: string; readonly meta?: Readonly<Record<string, unknown>> }
  | { readonly mode: 'many'; readonly results: readonly { readonly file: File; readonly blob: Blob; readonly mime: string }[]; readonly meta?: Readonly<Record<string, unknown>> }
>;

/** Options in → Generated asset out (placeholder, QR, gradient, password) */
export type GeneratorProcessFn = (input: {
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number) => void;
}) => Promise<{ readonly blob: Blob; readonly mime: string; readonly meta?: Readonly<Record<string, unknown>> }>;

/** Union of all process function types */
export type AnyProcessFn = TextProcessFn | FileProcessFn | BatchProcessFn | GeneratorProcessFn;

/**
 * Registry loader — uses import.meta.glob to find all meta.ts files at build time.
 * This runs in Astro's getStaticPaths to generate the 546 static pages.
 * Non-programmer summary: This automatically discovers every tool folder,
 * reads its meta.ts, and builds a registry. Only 'live' tools get pages.
 */

// Type for the glob result
interface ToolMetaModule {
  meta: ToolMeta;
}

// Registry built at build time
export interface ToolRegistry {
  /** All tools keyed by "category/slug" */
  readonly tools: ReadonlyMap<string, ToolMeta>;
  /** Live tools only, grouped by category */
  readonly liveByCategory: ReadonlyMap<CategorySlug, readonly ToolMeta[]>;
  /** Flat array of live tools for search/sitemap */
  readonly liveTools: readonly ToolMeta[];
  /** All categories with their live tool counts */
  readonly categoryStats: ReadonlyMap<CategorySlug, number>;
}

/** Load the registry from the filesystem (build-time only) */
export async function loadRegistry(): Promise<ToolRegistry> {
  // This uses import.meta.glob which runs at build time in Astro
  // The glob pattern finds every meta.ts in src/tools/*/*/
  // From src/lib/registry.ts, tools is at ../tools
  const modules = import.meta.glob<ToolMetaModule>('../tools/*/*/meta.ts', { eager: true });

  console.log('[Registry] Found modules:', Object.keys(modules));

  const tools = new Map<string, ToolMeta>();
  const liveByCategory = new Map<CategorySlug, ToolMeta[]>();
  const liveTools: ToolMeta[] = [];

  for (const [path, mod] of Object.entries(modules)) {
    console.log('[Registry] Processing:', path, mod);
    const meta = mod.meta;

    // Validate category
    if (!meta.category || typeof meta.category !== 'string') {
      console.warn(`Tool at ${path} missing valid category`);
      continue;
    }

    const key = `${meta.category}/${meta.slug}`;
    tools.set(key, meta);

    if (meta.status === 'live') {
      liveTools.push(meta);
      const catTools = liveByCategory.get(meta.category) || [];
      catTools.push(meta);
      liveByCategory.set(meta.category, catTools);
    }
  }

  // Sort live tools within each category by title
  for (const [cat, arr] of liveByCategory) {
    arr.sort((a, b) => a.title.localeCompare(b.title));
    liveByCategory.set(cat, arr);
  }

  // Sort all live tools by category order then title
  liveTools.sort((a, b) => {
    const catOrder = categories.findIndex((c) => c.slug === a.category) -
                     categories.findIndex((c) => c.slug === b.category);
    if (catOrder !== 0) return catOrder;
    return a.title.localeCompare(b.title);
  });

  // Category stats
  const categoryStats = new Map<CategorySlug, number>();
  for (const cat of categories) {
    categoryStats.set(cat.slug, liveByCategory.get(cat.slug)?.length || 0);
  }

  return {
    tools,
    liveByCategory,
    liveTools,
    categoryStats,
  };
}

// Import categories for sorting
import { categories } from '@/content/categories';

/** Get static paths for Astro's [category]/[tool].astro dynamic route */
export function getToolStaticPaths(registry: ToolRegistry) {
  return registry.liveTools.map((meta) => ({
    params: { category: meta.category, tool: meta.slug },
    props: { meta },
  }));
}

/** Find a tool by category and slug */
export function findTool(registry: ToolRegistry, category: string, slug: string): ToolMeta | undefined {
  return registry.tools.get(`${category}/${slug}`);
}

/** Get all live tools for a category */
export function getLiveToolsForCategory(registry: ToolRegistry, category: CategorySlug): readonly ToolMeta[] {
  return registry.liveByCategory.get(category) || [];
}