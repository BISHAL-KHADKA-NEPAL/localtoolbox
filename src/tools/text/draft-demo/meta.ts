import type { ToolMeta } from '@/lib/registry';

/**
 * Registry fixture: a DRAFT tool. Drafts are never published — no page is
 * generated, the sitemap excludes it, search doesn't index it, and the live
 * count doesn't include it. This exists to prove that filtering works.
 */
export const meta: ToolMeta = {
  slug: 'draft-demo',
  category: 'text',
  title: 'Draft Demo (never published)',
  description: 'Internal fixture that proves draft tools stay out of the build. You should never see this page.',
  keywords: ['draft'],
  status: 'draft',
  shell: 'text',
  version: 1,
  config: { options: [] },
  dependencies: { wasm: [], worker: false },
};