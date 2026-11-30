// Starts the local ffmpeg API and the Vite dev server together.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const api = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], {
  stdio: 'inherit',
  cwd: ROOT,
});

const vite = spawn(
  process.execPath,
  [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '5173', '--strictPort'],
  { stdio: 'inherit', cwd: ROOT }
);

fs.writeFileSync(path.join(ROOT, '.dev-pids.json'), JSON.stringify({ api: api.pid, vite: vite.pid }));

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  try { api.kill(); } catch {}
  try { vite.kill(); } catch {}
  process.exit(code);
}

api.on('exit', (code) => stop(code ?? 0));
vite.on('exit', (code) => stop(code ?? 0));
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
