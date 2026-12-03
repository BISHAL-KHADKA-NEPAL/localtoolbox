// Verify built HTML has no inline scripts/styles that would violate strict CSP
import { readFileSync } from 'fs';

const html = readFileSync('dist/text/format-json/index.html', 'utf-8');
const inlineScripts = html.match(/<script(?![^>]*\bsrc=)[^>]*>/gi) || [];
const inlineStyles = html.match(/style="display:\s*contents"/gi) || [];
const externalScripts = html.match(/<script[^>]*\bsrc=/gi) || [];
const externalStyles = html.match(/<link[^>]*rel="stylesheet"[^>]*>/gi) || [];

console.log('=== CSP Readiness Check: dist/text/format-json/index.html ===');
console.log('Inline script tags:      ', inlineScripts.length);
console.log('Inline display:contents: ', inlineStyles.length);
console.log('External script tags:    ', externalScripts.length);
console.log('External stylesheets:    ', externalStyles.length);
console.log('astro-island present:    ', html.includes('<astro-island'));

if (inlineScripts.length > 0) {
  console.log('\nREMAINING INLINE SCRIPTS:');
  inlineScripts.forEach((s) => console.log(' ', s.slice(0, 120)));
}
if (inlineStyles.length > 0) console.log('\nREMAINING display:contents attrs!');