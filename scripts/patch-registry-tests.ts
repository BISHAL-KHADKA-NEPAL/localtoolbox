// One-shot patch: registry test fixtures must have unique titles/descriptions
// (buildRegistry now enforces uniqueness), and the duplicate-title test must
// use distinct descriptions so the title check is the one that fires.
import { readFileSync, writeFileSync } from 'fs';

const path = 'tests/unit/registry.test.ts';
let s = readFileSync(path, 'utf-8');

// helper: auto-suffix title/description per slug so fixtures never collide
s = s.replace(
  `function textMeta(overrides: Partial<TextToolMeta> = {}): TextToolMeta {
  return {
    slug: 'format-json',
    category: 'text',
    title: 'Format JSON',
    description: 'Formats JSON.',`,
  `function textMeta(overrides: Partial<TextToolMeta> = {}): TextToolMeta {
  const slug = overrides.slug ?? 'format-json';
  return {
    slug,
    category: 'text',
    title: overrides.title ?? \`Tool \${slug}\`,
    description: overrides.description ?? \`Tool \${slug} description.\`,`,
);

// The explicit duplicate-title test needs identical TITLES but distinct
// descriptions (textMeta now auto-suffixes descriptions).
s = s.replace(
  `'../tools/text/a/meta.ts': { meta: textMeta({ slug: 'a', title: 'Same Title' }) },
      '../tools/text/b/meta.ts': { meta: textMeta({ slug: 'b', title: 'Same Title' }) },`,
  `'../tools/text/a/meta.ts': { meta: textMeta({ slug: 'a', title: 'Same Title', description: 'Alpha description.' }) },
      '../tools/text/b/meta.ts': { meta: textMeta({ slug: 'b', title: 'Same Title', description: 'Beta description.' }) },`,
);

// The duplicate-description test needs identical DESCRIPTIONS but distinct titles.
s = s.replace(
  `'../tools/text/a/meta.ts': { meta: textMeta({ slug: 'a', description: 'Same words here.' }) },
      '../tools/text/b/meta.ts': { meta: textMeta({ slug: 'b', description: 'Same words here.' }) },`,
  `'../tools/text/a/meta.ts': { meta: textMeta({ slug: 'a', title: 'Alpha Title', description: 'Same words here.' }) },
      '../tools/text/b/meta.ts': { meta: textMeta({ slug: 'b', title: 'Beta Title', description: 'Same words here.' }) },`,
);

writeFileSync(path, s);
console.log('registry test fixtures updated');