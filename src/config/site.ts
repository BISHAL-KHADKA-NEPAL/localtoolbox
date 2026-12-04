/**
 * Site identity — the single source of truth for the site's name, tagline and
 * public metadata.
 *
 * `name` is a PLACEHOLDER. Swap it here and the page titles, the header
 * wordmark, the footer wordmark and the PWA manifest all follow.
 */

export const SITE = {
  /** Placeholder product name. */
  name: 'Local Toolbox',
  /** Short line used under the name and in meta descriptions. */
  tagline: 'Browser-based tools that process your files locally.',
  /** The promise the homepage leads with. */
  privacyPromise: 'Your files are processed in your browser and never uploaded',
  /** Meta description used by the homepage. */
  description:
    'Process images, PDFs, code and data entirely in your browser. No uploads, no server, no tracking.',
  /** Canonical origin. Must match `site` in astro.config.mjs. */
  url: 'https://local-toolbox.pages.dev',
  /** Public repository. */
  github: 'https://github.com/BISHAL-KHADKA-NEPAL/localtoolbox',
} as const;

/** Total number of tools the project is working towards. */
export const TOOL_COUNT_TARGET = 546;

/** Number of categories the project is organised into. */
export const CATEGORY_COUNT = 12;
