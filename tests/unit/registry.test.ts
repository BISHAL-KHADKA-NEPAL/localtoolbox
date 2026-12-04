/**
 * Registry validation tests — duplicates, folder/category mismatch,
 * folder/slug mismatch, draft filtering. Feed fixture modules directly to
 * buildRegistry (pure) without touching the filesystem.
 */
import { describe, it, expect } from 'vitest';
import { buildRegistry, type ToolRegistry } from '../../src/lib/registry';
import type { ToolMeta, TextToolMeta } from '../../src/lib/registry';

const CATEGORY_ORDER = [
  { slug: 'text' },
  { slug: 'images' },
  { slug: 'pdfs' },
];

function textMeta(overrides: Partial<TextToolMeta> = {}): TextToolMeta {
  const slug = overrides.slug ?? 'format-json';
  return {
    slug,
    category: 'text',
    title: overrides.title ?? `Tool ${slug}`,
    description: overrides.description ?? `Tool ${slug} description.`,
    keywords: ['json'],
    status: 'live',
    shell: 'text',
    version: 1,
    config: { options: [] },
    dependencies: { wasm: [], worker: false },
    ...overrides,
  } as TextToolMeta;
}

function fixture(path: string, meta: ToolMeta) {
  return { [path]: { meta } };
}

describe('buildRegistry', () => {
  it('builds a valid registry', () => {
    const reg = buildRegistry(fixture('../tools/text/format-json/meta.ts', textMeta()), CATEGORY_ORDER);
    expect(reg.tools.size).toBe(1);
    expect(reg.liveTools).toHaveLength(1);
    expect(reg.liveTools[0].slug).toBe('format-json');
    expect(reg.categoryStats.get('text')).toBe(1);
  });

  it('throws on duplicate category/slug', () => {
    const modules = {
      '../tools/text/format-json/meta.ts': { meta: textMeta() },
      './tools/text/format-json/meta.ts': { meta: textMeta() }, // distinct path string, same category/slug
    };
    expect(() => buildRegistry(modules, CATEGORY_ORDER)).toThrow(/duplicate tool "text\/format-json"/);
  });

  it('reports slug-folder mismatch before considering duplicates', () => {
    const modules = {
      '../tools/text/format-json/meta.ts': { meta: textMeta() },
      '../tools/text/format-json-copy/meta.ts': { meta: textMeta() }, // slug doesn't match its folder
    };
    expect(() => buildRegistry(modules, CATEGORY_ORDER)).toThrow(/slug mismatch .* "format-json-copy"/);
  });

  it('throws when meta.category does not match the folder', () => {
    const modules = fixture('../tools/text/format-json/meta.ts', textMeta({ category: 'pdfs' }));
    expect(() => buildRegistry(modules, CATEGORY_ORDER)).toThrow(
      /category mismatch .* meta\.category is "pdfs" but folder is "text"/,
    );
  });

  it('throws when meta.slug does not match the folder', () => {
    const modules = fixture('../tools/text/format-json/meta.ts', textMeta({ slug: 'something-else' }));
    expect(() => buildRegistry(modules, CATEGORY_ORDER)).toThrow(
      /slug mismatch .* meta\.slug is "something-else" but folder is "format-json"/,
    );
  });

  it('throws when meta is missing entirely', () => {
    expect(() => buildRegistry({ '../tools/text/x/meta.ts': {} as never }, CATEGORY_ORDER)).toThrow(
      /no default `meta` export/,
    );
  });

  it('excludes draft tools from liveTools and categoryStats', () => {
    const reg = buildRegistry(
      {
        '../tools/text/format-json/meta.ts': { meta: textMeta({ status: 'draft' }) },
        '../tools/text/base64/meta.ts': { meta: textMeta({ slug: 'base64', title: 'Base64' }) },
      },
      CATEGORY_ORDER,
    );
    expect(reg.tools.size).toBe(2);
    expect(reg.liveTools).toHaveLength(1);
    expect(reg.liveTools[0].slug).toBe('base64');
    expect(reg.categoryStats.get('text')).toBe(1);
  });

  it('sorts live tools by category order then title', () => {
    const reg = buildRegistry(
      {
        '../tools/images/compress/meta.ts': {
          meta: {
            ...textMeta({ slug: 'compress', category: 'images', title: 'Compress Image' }),
            shell: 'file',
            config: { accept: ['image/png'], maxFileSize: 1, maxFiles: 1, outputFormat: 'original', options: [] },
          } as ToolMeta,
        },
        '../tools/text/base64/meta.ts': { meta: textMeta({ slug: 'base64', title: 'Zebra Base64' }) },
        '../tools/text/format-json/meta.ts': { meta: textMeta({ title: 'Alpha Format JSON' }) },
      },
      CATEGORY_ORDER,
    );
    expect(reg.liveTools.map((t) => `${t.category}/${t.slug}`)).toEqual([
      'text/format-json', // 'Alpha...' sorts before 'Zebra...' within text
      'text/base64',
      'images/compress',  // images comes after text in CATEGORY_ORDER
    ]);
  });

  it('sorts tools within a category by title', () => {
    const reg = buildRegistry(
      {
        '../tools/text/b/meta.ts': { meta: textMeta({ slug: 'b', title: 'B Tool' }) },
        '../tools/text/a/meta.ts': { meta: textMeta({ slug: 'a', title: 'A Tool' }) },
      },
      CATEGORY_ORDER,
    );
    expect(reg.liveByCategory.get('text')!.map((t) => t.slug)).toEqual(['a', 'b']);
  });

  it('validates meta shape via zod (bad shell value rejected)', () => {
    const modules = fixture('../tools/text/x/meta.ts', {
      ...textMeta({ slug: 'x' }),
      shell: 'nonsense' as unknown as ToolMeta['shell'],
    });
    expect(() => buildRegistry(modules, CATEGORY_ORDER)).toThrow(/invalid meta for "text\/x"/);
  });

  it('throws on duplicate titles (across live and draft)', () => {
    const modules = {
      '../tools/text/a/meta.ts': { meta: textMeta({ slug: 'a', title: 'Same Title', description: 'Alpha description.' }) },
      '../tools/text/b/meta.ts': { meta: textMeta({ slug: 'b', title: 'Same Title', description: 'Beta description.' }) },
    };
    expect(() => buildRegistry(modules, CATEGORY_ORDER)).toThrow(/duplicate title "Same Title" \(also used by text\/a\)/);
  });

  it('throws on duplicate descriptions', () => {
    const modules = {
      '../tools/text/a/meta.ts': { meta: textMeta({ slug: 'a', title: 'Alpha Title', description: 'Same words here.' }) },
      '../tools/text/b/meta.ts': { meta: textMeta({ slug: 'b', title: 'Beta Title', description: 'Same words here.' }) },
    };
    expect(() => buildRegistry(modules, CATEGORY_ORDER)).toThrow(/duplicate description \(also used by text\/a\)/);
  });
});