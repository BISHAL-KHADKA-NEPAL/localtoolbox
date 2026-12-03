/**
 * Client-side process registry — LAZY.
 *
 * Non-programmer summary: the build creates a small table of "where each tool's
 * code lives" but does NOT bundle the code into every page. When you open a tool,
 * only that tool's process.ts is downloaded. This keeps every page's JS small.
 */

import type { AnyProcessFn } from '@/lib/registry';

interface ProcessModule {
  process: AnyProcessFn;
}

// Lazy glob: path -> () => import(). Vite code-splits each process.ts into its own chunk.
const processLoaders = import.meta.glob<ProcessModule>('../tools/*/*/process.ts');

/**
 * Load the process function for a tool on demand.
 * @returns the process function, or undefined if the tool has no process.ts
 */
export async function loadProcessFn(category: string, slug: string): Promise<AnyProcessFn | undefined> {
  const loader = processLoaders[`../tools/${category}/${slug}/process.ts`];
  if (!loader) return undefined;
  const mod = await loader();
  return mod.process;
}

/**
 * Check if a tool has a registered process module (without loading it).
 */
export function hasProcessFn(category: string, slug: string): boolean {
  return `../tools/${category}/${slug}/process.ts` in processLoaders;
}