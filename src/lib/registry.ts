/**
 * Core type definitions for the tool registry — SINGLE SOURCE OF TRUTH.
 *
 * Non-programmer summary: This file defines the "shape" of a tool —
 * what metadata it needs (title, description, category), which UI shell it uses,
 * which options it accepts, and which dependencies (WASM, workers) it requires.
 * The build system reads these files automatically to generate all 546 pages.
 *
 * Shell configs and ToolMeta are defined ONLY here. src/components/shells/types.ts
 * re-exports them — it must never redefine.
 */

import type { CategorySlug } from '@/content/categories';
import { z } from 'zod';

/** The seven shell archetypes — every tool picks exactly one. */
export type ShellType = 'text' | 'file' | 'batch' | 'generator' | 'pages' | 'twopane' | 'viewer';

/** Tool status — only 'live' tools are published. 'draft' tools exist in source but are hidden. */
export type ToolStatus = 'draft' | 'live';

/* ------------------------------------------------------------------ */
/* Option definitions                                                  */
/* ------------------------------------------------------------------ */

export interface BaseOptionDef {
  key: string;
  label: string;
  type: 'range' | 'select' | 'boolean' | 'color' | 'text' | 'file';
  default: unknown;
  help?: string;
}

export interface RangeOptionDef extends BaseOptionDef {
  type: 'range';
  min: number;
  max: number;
  step?: number;
  default: number;
}

export interface SelectOptionDef extends BaseOptionDef {
  type: 'select';
  options: readonly { label: string; value: string }[];
  default: string;
}

export interface BooleanOptionDef extends BaseOptionDef {
  type: 'boolean';
  default: boolean;
}

export interface ColorOptionDef extends BaseOptionDef {
  type: 'color';
  default: string;
}

export interface TextOptionDef extends BaseOptionDef {
  type: 'text';
  placeholder?: string;
  default: string;
}

export interface FileOptionDef extends BaseOptionDef {
  type: 'file';
  accept?: string[];
  default: null;
}

export type OptionDef =
  | RangeOptionDef
  | SelectOptionDef
  | BooleanOptionDef
  | ColorOptionDef
  | TextOptionDef
  | FileOptionDef;

/* ------------------------------------------------------------------ */
/* Shell configurations (single definition)                            */
/* ------------------------------------------------------------------ */

export interface TextShellConfig {
  placeholder?: string;
  language?: string;
  lineNumbers?: boolean;
  options: readonly OptionDef[];
}

export interface FileShellConfig {
  accept: readonly string[];
  maxFileSize: number;
  maxFiles: number;
  outputFormat: 'original' | 'webp' | 'jpeg' | 'png' | 'pdf' | 'zip' | string;
  options: readonly OptionDef[];
}

export interface BatchShellConfig extends FileShellConfig {
  allowReorder: boolean;
  outputNameTemplate: string;
  perFileOptions?: boolean;
  outputMode: 'single' | 'many';
  manyOutputFormat?: 'original' | 'webp' | 'jpeg' | 'png' | 'pdf' | string;
}

export interface GeneratorShellConfig {
  preview: 'canvas' | 'svg' | 'image' | 'text' | 'none';
  canvasWidth?: number;
  canvasHeight?: number;
  options: readonly OptionDef[];
}

/** PageShell — page-thumbnail grid with drag-and-drop reordering */
export interface PageShellConfig {
  accept: readonly string[];
  maxFileSize: number;
  maxFiles: number;
  /** Thumbnail width in px (default 120) */
  thumbnailWidth?: number;
  /** Max pages that get a rendered thumbnail (default 100); beyond → numbered placeholder */
  thumbCap?: number;
  options: readonly OptionDef[];
}

/** TwoPaneShell — two text inputs → one output (diff, compare, converters) */
export interface TwoPaneSideConfig {
  label: string;
  placeholder?: string;
  language?: string;
}

export interface TwoPaneShellConfig {
  mode: 'diff';
  left: TwoPaneSideConfig;
  right: TwoPaneSideConfig;
  options: readonly OptionDef[];
}

/** ViewerShell — open a PDF and read it: zoom, page nav, in-document search */
export interface ViewerShellConfig {
  accept: readonly string[];
  maxFileSize: number;
  maxFiles: number;
}

export interface ShellConfigMap {
  text: TextShellConfig;
  file: FileShellConfig;
  batch: BatchShellConfig;
  generator: GeneratorShellConfig;
  pages: PageShellConfig;
  twopane: TwoPaneShellConfig;
  viewer: ViewerShellConfig;
}

/* ------------------------------------------------------------------ */
/* ToolMeta — discriminated union on `shell`                           */
/* ------------------------------------------------------------------ */

export interface ToolDependencies {
  wasm: readonly string[];
  worker: boolean;
  estimatedMemoryMB?: number;
}

interface ToolMetaBase {
  slug: string;
  category: CategorySlug;
  title: string;
  description: string;
  keywords: readonly string[];
  status: ToolStatus;
  version: number;
  dependencies: ToolDependencies;
  author?: string;
  related?: readonly string[];
}

export interface TextToolMeta extends ToolMetaBase {
  shell: 'text';
  config: TextShellConfig;
}

export interface FileToolMeta extends ToolMetaBase {
  shell: 'file';
  config: FileShellConfig;
}

export interface BatchToolMeta extends ToolMetaBase {
  shell: 'batch';
  config: BatchShellConfig;
}

export interface GeneratorToolMeta extends ToolMetaBase {
  shell: 'generator';
  config: GeneratorShellConfig;
}

export interface PagesToolMeta extends ToolMetaBase {
  shell: 'pages';
  config: PageShellConfig;
}

export interface TwoPaneToolMeta extends ToolMetaBase {
  shell: 'twopane';
  config: TwoPaneShellConfig;
}

export interface ViewerToolMeta extends ToolMetaBase {
  shell: 'viewer';
  config: ViewerShellConfig;
}

/** Discriminated union: `shell` literal determines the `config` type. */
export type ToolMeta = TextToolMeta | FileToolMeta | BatchToolMeta | GeneratorToolMeta | PagesToolMeta | TwoPaneToolMeta | ViewerToolMeta;

/** Extract the meta variant for a shell: ToolMetaFor<'file'> = FileToolMeta */
export type ToolMetaFor<T extends ShellType> = Extract<ToolMeta, { shell: T }>;

/** Extract the config for a shell */
export type ShellConfig<T extends ShellType> = ToolMetaFor<T>['config'];

export function isLiveTool(meta: ToolMeta): boolean {
  return meta.status === 'live';
}

/* ------------------------------------------------------------------ */
/* Process function contract — File/Blob + options, onProgress, Abort  */
/* ------------------------------------------------------------------ */

export type TextProcessFn = (input: {
  readonly text: string;
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number) => void;
}) => Promise<{ readonly text: string; readonly meta?: Readonly<Record<string, unknown>> }>;

export type FileProcessFn = (input: {
  readonly file: File;
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number) => void;
}) => Promise<{ readonly blob: Blob; readonly mime: string; readonly meta?: Readonly<Record<string, unknown>> }>;

export type BatchProcessFn = (input: {
  readonly files: readonly File[];
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number, currentFile?: number, totalFiles?: number) => void;
}) => Promise<
  | { readonly mode: 'single'; readonly blob: Blob; readonly mime: string; readonly meta?: Readonly<Record<string, unknown>> }
  | { readonly mode: 'many'; readonly results: readonly { readonly file: File; readonly blob: Blob; readonly mime: string }[]; readonly meta?: Readonly<Record<string, unknown>> }
>;

export type GeneratorProcessFn = (input: {
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number) => void;
}) => Promise<{ readonly blob: Blob; readonly mime: string; readonly meta?: Readonly<Record<string, unknown>> }>;

/** TwoPane: two text inputs → one text output (diff, compare, converters) */
export type TwoPaneProcessFn = (input: {
  readonly left: string;
  readonly right: string;
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number) => void;
}) => Promise<{ readonly output: string; readonly meta?: Readonly<Record<string, unknown>> }>;

/** Union of all process function types */
export type AnyProcessFn = TextProcessFn | FileProcessFn | BatchProcessFn | GeneratorProcessFn | TwoPaneProcessFn;

/** Map shell type to its process function type */
export type ProcessFnFor<T extends ShellType> = T extends 'text'
  ? TextProcessFn
  : T extends 'file'
    ? FileProcessFn
    : T extends 'batch'
      ? BatchProcessFn
      : T extends 'twopane'
        ? TwoPaneProcessFn
        : T extends 'pages'
          ? FileProcessFn // PageShell uses the single-file contract (order via options)
          : GeneratorProcessFn;

/** Props passed to every shell component (single definition, re-exported by shells/types.ts) */
export interface ShellProps<T extends ShellType> {
  meta: ToolMetaFor<T>;
  process: ProcessFnFor<T>;
}

/* ------------------------------------------------------------------ */
/* Zod validation                                                      */
/* ------------------------------------------------------------------ */

const baseShape = {
  slug: z.string().min(1).max(64).regex(/^[a-z0-9-]+$/),
  category: z.string(),
  title: z.string().min(1).max(100),
  description: z.string().min(1).max(300),
  keywords: z.array(z.string().max(30)).max(10),
  status: z.enum(['draft', 'live']),
  version: z.number().int().positive(),
  dependencies: z.object({
    wasm: z.array(z.string()),
    worker: z.boolean(),
    estimatedMemoryMB: z.number().optional(),
  }),
  author: z.string().optional(),
  related: z.array(z.string()).optional(),
};

const optionSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(['range', 'select', 'boolean', 'color', 'text', 'file']),
  default: z.unknown(),
  help: z.string().optional(),
});

const textConfigSchema = z.object({
  placeholder: z.string().optional(),
  language: z.string().optional(),
  lineNumbers: z.boolean().optional(),
  options: z.array(optionSchema),
});

const fileConfigSchema = z.object({
  accept: z.array(z.string()).min(1),
  maxFileSize: z.number().int().positive(),
  maxFiles: z.number().int().positive(),
  outputFormat: z.string(),
  options: z.array(optionSchema),
});

const batchConfigSchema = fileConfigSchema.and(
  z.object({
    allowReorder: z.boolean(),
    outputNameTemplate: z.string(),
    perFileOptions: z.boolean().optional(),
    outputMode: z.enum(['single', 'many']),
    manyOutputFormat: z.string().optional(),
  }),
);

const generatorConfigSchema = z.object({
  preview: z.enum(['canvas', 'svg', 'image', 'text', 'none']),
  canvasWidth: z.number().optional(),
  canvasHeight: z.number().optional(),
  options: z.array(optionSchema),
});

const pagesConfigSchema = z.object({
  accept: z.array(z.string()).min(1),
  maxFileSize: z.number().int().positive(),
  maxFiles: z.number().int().positive(),
  thumbnailWidth: z.number().optional(),
  thumbCap: z.number().optional(),
  options: z.array(optionSchema),
});

const twoPaneSideSchema = z.object({
  label: z.string().min(1),
  placeholder: z.string().optional(),
  language: z.string().optional(),
});

const twoPaneConfigSchema = z.object({
  mode: z.literal('diff'),
  left: twoPaneSideSchema,
  right: twoPaneSideSchema,
  options: z.array(optionSchema),
});

const viewerConfigSchema = z.object({
  accept: z.array(z.string()).min(1),
  maxFileSize: z.number().int().positive(),
  maxFiles: z.number().int().positive(),
});

export const ToolMetaSchema = z.discriminatedUnion('shell', [
  z.object({ ...baseShape, shell: z.literal('text'), config: textConfigSchema }),
  z.object({ ...baseShape, shell: z.literal('file'), config: fileConfigSchema }),
  z.object({ ...baseShape, shell: z.literal('batch'), config: batchConfigSchema }),
  z.object({ ...baseShape, shell: z.literal('generator'), config: generatorConfigSchema }),
  z.object({ ...baseShape, shell: z.literal('pages'), config: pagesConfigSchema }),
  z.object({ ...baseShape, shell: z.literal('twopane'), config: twoPaneConfigSchema }),
  z.object({ ...baseShape, shell: z.literal('viewer'), config: viewerConfigSchema }),
]);

/* ------------------------------------------------------------------ */
/* Registry loading                                                    */
/* ------------------------------------------------------------------ */

interface ToolMetaModule {
  meta: ToolMeta;
}

export interface ToolRegistry {
  readonly tools: ReadonlyMap<string, ToolMeta>;
  readonly liveByCategory: ReadonlyMap<CategorySlug, readonly ToolMeta[]>;
  readonly liveTools: readonly ToolMeta[];
  readonly categoryStats: ReadonlyMap<CategorySlug, number>;
}

/**
 * Build + validate the registry from { path -> module } pairs.
 * Throws (build fails) on:
 *  - folder/category mismatch  (src/tools/text/x/meta.ts declaring category 'pdfs')
 *  - folder/slug mismatch      (folder 'x' declaring slug 'y')
 *  - duplicate category/slug
 * Pure — unit tests inject fixture modules without touching the filesystem.
 */
export function buildRegistry(
  modules: Record<string, ToolMetaModule>,
  categoryOrder: readonly { slug: string }[] = categories,
): ToolRegistry {
  const tools = new Map<string, ToolMeta>();
  const liveByCategory = new Map<CategorySlug, ToolMeta[]>();
  const liveTools: ToolMeta[] = [];
  const seenTitles = new Map<string, string>();
  const seenDescriptions = new Map<string, string>();

  for (const [path, mod] of Object.entries(modules)) {
    const meta = mod?.meta;
    if (!meta) throw new Error(`Registry: module at ${path} has no default \`meta\` export`);

    // Path form: ../tools/<category>/<slug>/meta.ts (any deeper prefix allowed before tools/)
    const match = path.match(/tools\/([^/]+)\/([^/]+)\/meta\.ts$/);
    if (!match) throw new Error(`Registry: cannot derive category/slug from path "${path}"`);
    const folderCategory = match[1];
    const folderSlug = match[2];

    if (meta.category !== folderCategory) {
      throw new Error(
        `Registry: category mismatch for "${path}" — meta.category is "${meta.category}" but folder is "${folderCategory}"`,
      );
    }
    if (meta.slug !== folderSlug) {
      throw new Error(
        `Registry: slug mismatch for "${path}" — meta.slug is "${meta.slug}" but folder is "${folderSlug}"`,
      );
    }

    const key = `${meta.category}/${meta.slug}`;
    if (tools.has(key)) {
      throw new Error(`Registry: duplicate tool "${key}" (second definition at ${path})`);
    }

    // Titles and descriptions must be unique across ALL tools (drafts included)
    const titleKey = meta.title.trim().toLowerCase();
    if (seenTitles.has(titleKey)) {
      throw new Error(`Registry: duplicate title "${meta.title}" (also used by ${seenTitles.get(titleKey)})`);
    }
    seenTitles.set(titleKey, key);

    const descKey = meta.description.trim().toLowerCase();
    if (seenDescriptions.has(descKey)) {
      throw new Error(`Registry: duplicate description (also used by ${seenDescriptions.get(descKey)})`);
    }
    seenDescriptions.set(descKey, key);

    const parsed = ToolMetaSchema.safeParse(meta);
    if (!parsed.success) {
      throw new Error(`Registry: invalid meta for "${key}": ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
    }

    tools.set(key, meta);

    if (meta.status === 'live') {
      liveTools.push(meta);
      const catTools = liveByCategory.get(meta.category) || [];
      catTools.push(meta);
      liveByCategory.set(meta.category, catTools);
    }
  }

  for (const [, arr] of liveByCategory) {
    arr.sort((a, b) => a.title.localeCompare(b.title));
  }

  liveTools.sort((a, b) => {
    const catOrder =
      categoryOrder.findIndex((c) => c.slug === a.category) -
      categoryOrder.findIndex((c) => c.slug === b.category);
    if (catOrder !== 0) return catOrder;
    return a.title.localeCompare(b.title);
  });

  const categoryStats = new Map<CategorySlug, number>();
  for (const cat of categoryOrder) {
    categoryStats.set(cat.slug as CategorySlug, liveByCategory.get(cat.slug as CategorySlug)?.length || 0);
  }

  return { tools, liveByCategory, liveTools, categoryStats };
}

/** Load the registry from the filesystem (build-time only). */
export async function loadRegistry(): Promise<ToolRegistry> {
  const modules = import.meta.glob<ToolMetaModule>('../tools/*/*/meta.ts', { eager: true });
  return buildRegistry(modules, categories);
}

// Import categories for sorting (bottom of file to avoid circular import at module init)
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
