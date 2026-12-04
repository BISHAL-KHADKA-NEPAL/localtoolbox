/**
 * Minimal JSON syntax highlighter for TextShell output.
 *
 * Design constraints:
 *  - CSP `style-src 'self'`: no inline styles — tokens get CSS classes and
 *    the colours live in tokens.css (`--syntax-*`), so both themes work.
 *  - The result is inserted with Svelte's {@html}, so EVERYTHING must be
 *    HTML-escaped. We escape `& < >` up front, then wrap tokens in spans;
 *    quotes and backslashes are left intact so the token regex still sees
 *    real JSON structure.
 *  - Never throws: any input either returns highlighted HTML or, above the
 *    size cap, `null` (caller falls back to plain text).
 */

/** Above this size highlighting is skipped — plain text renders instead. */
export const JSON_HIGHLIGHT_MAX_LENGTH = 512 * 1024; // 512 KB

/**
 * Tokens, in priority order: strings (with an optional trailing `:`, which
 * makes them object keys), then numbers, then the three literals. Because
 * the string alternative is tried first, literals like `true` inside a
 * string are correctly coloured as strings.
 */
const TOKEN_RE =
  /("(?:\\.|[^"\\])*")(\s*:)?|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b/g;

function escapeHtml(src: string): string {
  return src.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function highlightJson(source: string): string | null {
  if (source.length > JSON_HIGHLIGHT_MAX_LENGTH) return null;

  const escaped = escapeHtml(source);

  return escaped.replace(
    TOKEN_RE,
    (match: string, str: string | undefined, colon: string | undefined) => {
      if (str !== undefined) {
        const cls = colon !== undefined ? 'tok-key' : 'tok-str';
        return `<span class="${cls}">${str}</span>${colon ?? ''}`;
      }
      if (match === 'true' || match === 'false' || match === 'null') {
        return `<span class="tok-lit">${match}</span>`;
      }
      return `<span class="tok-num">${match}</span>`;
    },
  );
}
