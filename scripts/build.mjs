// Builds the editor: typecheck, then the production bundle. Shell-agnostic on Windows.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function runStep(label, script, args) {
  process.stdout.write(`[cutline] ${label}...\n`);
  const result = spawnSync(process.execPath, [path.join(ROOT, script), ...args], {
    stdio: 'inherit',
    cwd: ROOT,
  });
  if (result.status !== 0) {
    process.stdout.write(`[cutline] ${label} failed (exit ${result.status ?? 'unknown'}).\n`);
    return false;
  }
  return true;
}

const typecheckOk = runStep('typecheck', 'node_modules/typescript/bin/tsc', ['--noEmit']);
if (!typecheckOk) process.exit(1);

const buildOk = runStep('build', 'node_modules/vite/bin/vite.js', ['build']);
process.exit(buildOk ? 0 : 1);
