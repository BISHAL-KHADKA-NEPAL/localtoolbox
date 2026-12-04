/**
 * Subset the Word→PDF font families to Latin + punctuation + symbols.
 *
 * Full TTFs (Latin+Cyrillic+Greek) are 400–800 KB per face; the subsets we
 * actually need for typical documents are ~30–60 KB. Output goes to
 * public/fonts/word/ and is committed, so this only needs re-running when
 * the font packages or the kept ranges change: `npm run fonts:word`.
 *
 * Families (all SIL OFL 1.1, metric-compatible with the Word fonts people
 * actually use — same character widths, so line breaks land the same):
 *   Carlito  ↔ Calibri (Word's default body font)
 *   Arimo    ↔ Arial
 *   Tinos    ↔ Times New Roman
 *   Cousine  ↔ Courier New
 */

import { readFile, writeFile, mkdir } from 'fs/promises';
import { join, resolve } from 'path';
import subsetFont from 'subset-font';

const ROOT = resolve(import.meta.dirname, '..');
const OUT_DIR = join(ROOT, 'public', 'fonts', 'word');

/** Codepoint ranges kept in every face. */
const RANGES: Array<[number, number]> = [
  [0x20, 0x7e], // Basic Latin
  [0xa0, 0xff], // Latin-1 Supplement (©, ®, °, accented letters)
  [0x100, 0x17f], // Latin Extended-A (Polish, Czech, Turkish…)
  [0x2010, 0x203a], // dashes, quotes, bullets, prime, ellipsis
  [0x20ac, 0x20ac], // €
  [0x2122, 0x2122], // ™
];

const KEEP_TEXT = RANGES.map(([a, b]) => {
  let s = '';
  for (let cp = a; cp <= b; cp++) s += String.fromCodePoint(cp);
  return s;
}).join('');

/** family → the four styles we ship, with source path + output name. */
const FAMILIES = {
  carlito: {
    '400Regular': 'regular',
    '400Regular_Italic': 'italic',
    '700Bold': 'bold',
    '700Bold_Italic': 'bolditalic',
  },
  arimo: {
    '400Regular': 'regular',
    '400Regular_Italic': 'italic',
    '700Bold': 'bold',
    '700Bold_Italic': 'bolditalic',
  },
  tinos: {
    '400Regular': 'regular',
    '400Regular_Italic': 'italic',
    '700Bold': 'bold',
    '700Bold_Italic': 'bolditalic',
  },
  cousine: {
    '400Regular': 'regular',
    '400Regular_Italic': 'italic',
    '700Bold': 'bold',
    '700Bold_Italic': 'bolditalic',
  },
} as const;

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  let totalIn = 0;
  let totalOut = 0;

  for (const [family, styles] of Object.entries(FAMILIES)) {
    for (const [dir, style] of Object.entries(styles)) {
      const src = join(ROOT, 'node_modules', '@expo-google-fonts', family, dir, `${cap(family)}_${dir}.ttf`);
      const input = await readFile(src);
      const output = await subsetFont(input, KEEP_TEXT, { targetFormat: 'truetype' });
      const dest = join(OUT_DIR, `${family}-${style}.ttf`);
      await writeFile(dest, output);
      totalIn += input.length;
      totalOut += output.length;
      console.log(
        `${family}-${style}.ttf  ${(input.length / 1024).toFixed(0)} KB → ${(output.length / 1024).toFixed(0)} KB`,
      );
    }
  }
  console.log(
    `\n${Object.keys(FAMILIES).length * 4} faces: ${(totalIn / 1024 / 1024).toFixed(1)} MB → ${(totalOut / 1024 / 1024).toFixed(2)} MB, written to public/fonts/word/`,
  );
}

function cap(s: string): string {
  return s[0].toUpperCase() + s.slice(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
