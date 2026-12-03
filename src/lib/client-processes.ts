/**
 * Client-side process function registry.
 * Uses import.meta.glob to load all process functions at build time.
 * This runs in the browser, so the glob must be eager and the functions
 * must be exported as ES modules.
 */

import type { TextProcessFn, FileProcessFn, BatchProcessFn, GeneratorProcessFn, AnyProcessFn } from '@/lib/registry';

// Load all process functions at build time
const processModules = import.meta.glob<{ process: AnyProcessFn }>('../tools/*/*/process.ts', { eager: true });

// Build a lookup map: "category/slug" -> process function
const processRegistry = new Map<string, AnyProcessFn>();

for (const [path, mod] of Object.entries(processModules)) {
  // path format: ../tools/text/format-json/process.ts
  const match = path.match(/tools\/([^/]+)\/([^/]+)\/process\.ts/);
  if (match) {
    const [, category, slug] = match;
    const key = `${category}/${slug}`;
    processRegistry.set(key, mod.process);
  }
}

/**
 * Get the process function for a tool.
 * @param category Tool category (e.g., "text")
 * @param slug Tool slug (e.g., "format-json")
 * @returns The process function, or undefined if not found
 */
export function getProcessFn(category: string, slug: string): AnyProcessFn | undefined {
  return processRegistry.get(`${category}/${slug}`);
}

/**
 * Check if a tool has a process function registered.
 */
export function hasProcessFn(category: string, slug: string): boolean {
  return processRegistry.has(`${category}/${slug}`);
}