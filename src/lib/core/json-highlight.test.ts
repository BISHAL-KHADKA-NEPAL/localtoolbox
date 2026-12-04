import { describe, it, expect } from 'vitest';
import { highlightJson, JSON_HIGHLIGHT_MAX_LENGTH } from './json-highlight';

describe('highlightJson', () => {
  it('marks keys, string values, numbers and literals with token classes', () => {
    const html = highlightJson('{"name":"Ada","n":42,"ok":true,"none":null,"pi":3.5}')!;
    expect(html).toContain('<span class="tok-key">"name"</span>');
    expect(html).toContain('<span class="tok-str">"Ada"</span>');
    expect(html).toContain('<span class="tok-num">42</span>');
    expect(html).toContain('<span class="tok-num">3.5</span>');
    expect(html).toContain('<span class="tok-lit">true</span>');
    expect(html).toContain('<span class="tok-lit">null</span>');
  });

  it('escapes HTML everywhere — no raw markup can survive {@html}', () => {
    const html = highlightJson('{"x":"<script>alert(1)</script>","y":"a & b"}')!;
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('a &amp; b');
  });

  it('keeps the colon after a key outside the span', () => {
    const html = highlightJson('{"a":1}')!;
    expect(html).toBe(
      '{<span class="tok-key">"a"</span>:<span class="tok-num">1</span>}',
    );
  });

  it('passes punctuation and whitespace through unchanged', () => {
    const html = highlightJson('{\n  "a": [\n    1,\n    2\n  ]\n}')!;
    expect(html).toContain('{\n  ');
    expect(html).toContain('[\n    ');
    expect(html).toContain('\n}');
  });

  it('never throws on non-JSON text and still escapes it', () => {
    expect(highlightJson('not json <>&')!).toBe('not json &lt;&gt;&amp;');
  });

  it('does not colour literals or numbers inside strings', () => {
    const html = highlightJson('{"a":"true null 42"}')!;
    expect(html).toBe('{<span class="tok-key">"a"</span>:<span class="tok-str">"true null 42"</span>}');
  });

  it('handles escaped quotes inside strings', () => {
    const html = highlightJson('{"say":"he said \\"hi\\""}')!;
    expect(html).toContain('<span class="tok-key">"say"</span>');
    expect(html).toContain('<span class="tok-str">"he said \\"hi\\""</span>');
  });

  it('returns null above the size cap and handles empty input', () => {
    expect(highlightJson('')).toBe('');
    const big = '"' + 'x'.repeat(JSON_HIGHLIGHT_MAX_LENGTH) + '"';
    expect(highlightJson(big)).toBeNull();
  });
});
