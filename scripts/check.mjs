// The one definition of "green" for this project: typecheck, then a production build.
// Tests are not wired up yet (see docs/audit-2026-11.md, AUD-05); add them here when they exist.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function step(label, script, args) {
  process.stdout.write(`\n[check] ${label}\n`);
  const result = spawnSync(process.execPath, [path.join(ROOT, script), ...args], {
    stdio: 'inherit',
    cwd: ROOT,
  });
  if (result.status !== 0) {
    process.stdout.write(`[check] FAILED at ${label}\n`);
    process.exit(result.status ?? 1);
  }
}

function secretScan() {
  // Cheap guard: no .env-style files may be tracked. Values are never printed.
  const result = spawnSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' });
  if (result.status !== 0) return;
  const bad = result.stdout
    .split('\n')
    .filter(Boolean)
    .filter((file) => /(^|\/)\.env(\.|$)/.test(file) || /\.dev\.vars$/.test(file));
  if (bad.length) {
    process.stdout.write(`[check] FAILED: secret-like files are tracked: ${bad.join(', ')}\n`);
    process.exit(1);
  }
}

if (!fs.existsSync(path.join(ROOT, 'node_modules'))) {
  process.stdout.write('[check] node_modules is missing; run npm install first.\n');
  process.exit(1);
}

secretScan();
step('typecheck', 'node_modules/typescript/bin/tsc', ['--noEmit']);
step('build', 'node_modules/vite/bin/vite.js', ['build']);
process.stdout.write('\n[check] green\n');
