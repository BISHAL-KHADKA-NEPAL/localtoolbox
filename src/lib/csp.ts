/**
 * CSP header builder — generates the strict Content-Security-Policy header.
 * Used in public/_headers and can be injected via meta tag as fallback.
 * Non-programmer summary: This tells the browser "only load resources from our own domain."
 * It blocks any tool from making external network requests (uploading files, phoning home).
 */

export const CSP_DIRECTIVES = {
  'default-src': ["'self'"],
  'script-src': ["'self'", "'wasm-unsafe-eval'"], // WASM needs wasm-unsafe-eval for compilation
  'style-src': ["'self'"], // No unsafe-inline; critical CSS extracted to file
  'img-src': ["'self'", 'data:', 'blob:'], // Generated previews, data URLs
  'font-src': ["'self'", 'data:'],
  // blob: covers locally-generated media only (Extract Audio's <video> probe) —
  // same precedent as img-src blob:. No remote origins. Header AND meta must match:
  // browsers enforce the intersection of both.
  'media-src': ["'self'", 'blob:'],
  'connect-src': ["'self'"], // BLOCKS all external requests (API calls, uploads, analytics)
  'worker-src': ["'self'", 'blob:'], // Web Workers
  'frame-ancestors': ["'none'"], // Prevent clickjacking
  'base-uri': ["'self'"],
  'form-action': ["'none'"], // No form submissions
} as const;

export function buildCSPHeader(): string {
  return Object.entries(CSP_DIRECTIVES)
    .map(([directive, values]) => `${directive} ${values.join(' ')}`)
    .join('; ');
}

/**
 * Directives that browsers ignore when the policy is delivered through a
 * <meta> element (they only work as an HTTP response header). Chrome logs a
 * console error for each one it sees, which would trip the zero-CSP-violation
 * tests, so they are stripped from the meta variant and kept in the header.
 */
const META_IGNORED_DIRECTIVES: readonly string[] = ['frame-ancestors', 'report-uri', 'sandbox'];

export function buildCSPMetaTag(): string {
  const directives = Object.entries(CSP_DIRECTIVES)
    .filter(([directive]) => !META_IGNORED_DIRECTIVES.includes(directive))
    .map(([directive, values]) => `${directive} ${values.join(' ')}`)
    .join('; ');
  return `<meta http-equiv="Content-Security-Policy" content="${directives}">`;
}

// Export for use in Astro components
export const CSP_HEADER = buildCSPHeader();
export const CSP_META_TAG = buildCSPMetaTag();