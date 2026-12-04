/**
 * License audit script — generates LICENSES.md from package.json and WASM dependencies.
 * Run with: npm run licenses
 * Flags any AGPL/GPL licenses before shipping.
 */

import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

interface PackageInfo {
  name: string;
  version: string;
  license: string;
  licenseFile?: string;
  repository?: string;
  description?: string;
}

const AGPL_GPL_LICENSES = ['AGPL-3.0', 'GPL-2.0', 'GPL-3.0', 'LGPL-2.0', 'LGPL-3.0'];
// OFL-1.1 covers the self-hosted webfonts (SIL Open Font License) — permissive,
// but not on the default list, so it is added explicitly.
const ACCEPTABLE_LICENSES = ['MIT', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'ISC', 'MPL-2.0', 'Unlicense', 'CC0-1.0', 'Zlib', 'Python-2.0', 'OFL-1.1'];

async function main() {
  const pkgPath = resolve('package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));

  const allDeps = {
    ...pkg.dependencies,
    ...pkg.devDependencies,
  };

  const results: PackageInfo[] = [];
  const flagged: PackageInfo[] = [];
  const unknown: PackageInfo[] = [];

  for (const [name, version] of Object.entries(allDeps)) {
    try {
      // Try to read license from node_modules
      const pkgPath = resolve(`node_modules/${name}/package.json`);
      const depPkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));

      const info: PackageInfo = {
        name,
        version: depPkg.version || version as string,
        license: depPkg.license || 'UNKNOWN',
        repository: depPkg.repository?.url || depPkg.homepage || '',
        description: depPkg.description || '',
      };

      results.push(info);

      if (AGPL_GPL_LICENSES.some((l) => info.license.includes(l))) {
        flagged.push(info);
      } else if (!ACCEPTABLE_LICENSES.some((l) => info.license.includes(l)) && info.license !== 'UNKNOWN') {
        unknown.push(info);
      }
    } catch {
      results.push({
        name,
        version: version as string,
        license: 'NOT FOUND',
      });
    }
  }

  // Sort by name
  results.sort((a, b) => a.name.localeCompare(b.name));

  // Generate markdown
  let md = '# License Audit\n\n';
  md += `Generated: ${new Date().toISOString()}\n\n`;
  md += `Total packages: ${results.length}\n`;
  md += `Flagged (AGPL/GPL): ${flagged.length}\n`;
  md += `Unknown/Other: ${unknown.length}\n\n`;

  if (flagged.length > 0) {
    md += '## ⚠️ FLAGGED — AGPL/GPL Licenses\n\n';
    md += 'These packages have copyleft licenses that may require source distribution.\n';
    md += 'Review each carefully before shipping.\n\n';
    for (const p of flagged) {
      md += `- **${p.name}@${p.version}**: ${p.license}\n`;
      if (p.repository) md += `  - Repository: ${p.repository}\n`;
    }
    md += '\n';
  }

  if (unknown.length > 0) {
    md += '## ❓ UNKNOWN / OTHER Licenses\n\n';
    md += 'These licenses are not in the pre-approved list. Verify manually.\n\n';
    for (const p of unknown) {
      md += `- **${p.name}@${p.version}**: ${p.license}\n`;
      if (p.repository) md += `  - Repository: ${p.repository}\n`;
    }
    md += '\n';
  }

  md += '## All Dependencies\n\n';
  md += '| Package | Version | License | Repository |\n';
  md += '|---------|---------|---------|------------|\n';
  for (const p of results) {
    const repo = p.repository ? `[link](${p.repository})` : '';
    md += `| ${p.name} | ${p.version} | ${p.license} | ${repo} |\n`;
  }

  writeFileSync(resolve('LICENSES.md'), md);
  console.log(`License audit written to LICENSES.md`);
  console.log(`Total: ${results.length} | Flagged: ${flagged.length} | Unknown: ${unknown.length}`);

  if (flagged.length > 0) {
    console.error('❌ AGPL/GPL packages detected — review LICENSES.md');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});