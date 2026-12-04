// One-shot patch: register TwoPaneShell in the types shim and ToolPage router.
import { readFileSync, writeFileSync } from 'fs';

const shim = 'src/components/shells/types.ts';
let s = readFileSync(shim, 'utf-8');
if (!s.includes('TwoPaneToolMeta')) {
  s = s.replace('  PagesToolMeta,', '  PagesToolMeta,\n  TwoPaneToolMeta,');
}
if (!s.includes('TwoPaneShellConfig')) {
  s = s.replace('  PageShellConfig,', '  PageShellConfig,\n  TwoPaneSideConfig,\n  TwoPaneShellConfig,');
}
if (!s.includes('TwoPaneProcessFn')) {
  s = s.replace('  AnyProcessFn,', '  TwoPaneProcessFn,\n  AnyProcessFn,');
}
writeFileSync(shim, s);

const router = 'src/components/ToolPage.astro';
let t = readFileSync(router, 'utf-8');
if (!t.includes('TwoPaneShell')) {
  t = t.replace(
    "import PageShell from '@/components/shells/PageShell.svelte';",
    "import PageShell from '@/components/shells/PageShell.svelte';\nimport TwoPaneShell from '@/components/shells/TwoPaneShell.svelte';",
  );
  t = t.replace(
    `    {shell === 'pages' && (
      <PageShell meta={meta} client:load />
    )}`,
    `    {shell === 'pages' && (
      <PageShell meta={meta} client:load />
    )}
    {shell === 'twopane' && (
      <TwoPaneShell meta={meta} client:load />
    )}`,
  );
}
writeFileSync(router, t);
console.log('shim + router patched');