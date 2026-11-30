// Double-click launcher: builds the editor if needed, starts the local server and opens it.
// Nothing leaves this machine; the server binds to 127.0.0.1 only.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 5174;
const APP_URL = `http://127.0.0.1:${PORT}`;

const say = (message) => console.log(`[cutline] ${message}`);
const fail = (message) => {
  console.error(`[cutline] ${message}`);
  process.exit(1);
};

function commandExists(command, args) {
  const result = spawnSync(command, args, { stdio: 'ignore', windowsHide: true });
  return result.status === 0;
}

async function healthIsUp() {
  try {
    const response = await fetch(`${APP_URL}/api/health`, { signal: AbortSignal.timeout(1200) });
    if (!response.ok) return false;
    const body = await response.json();
    return body?.ok === true;
  } catch {
    return false;
  }
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    // url.dll's handler is the most reliable "open in the default browser" on Windows.
    spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

// Chromium's --app mode gives a chromeless window with its own taskbar button,
// which is what makes the editor feel like an app instead of a browser tab.
const WINDOWS_BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
];

function openAppWindow(url) {
  if (process.platform !== 'win32') {
    openBrowser(url);
    return;
  }
  const candidates = [process.env.CUTLINE_BROWSER, ...WINDOWS_BROWSERS].filter(Boolean);
  const browser = candidates.find((candidate) => fs.existsSync(candidate));
  if (!browser) {
    say('No Edge or Chrome found; opening your default browser instead.');
    openBrowser(url);
    return;
  }
  spawn(browser, [`--app=${url}`], { detached: true, stdio: 'ignore' }).unref();
}

async function waitForHealth(attempts = 80) {
  for (let i = 0; i < attempts; i += 1) {
    if (await healthIsUp()) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

if (!fs.existsSync(path.join(ROOT, 'node_modules'))) {
  fail('Dependencies are missing. Open a terminal here and run: npm install');
}

if (!commandExists('ffmpeg', ['-version'])) {
  say('WARNING: ffmpeg was not found on PATH. Import and preview work, but export will fail.');
  say('Install it with: winget install Gyan.FFmpeg   (then reopen this window)');
}

if (await healthIsUp()) {
  say(`Cutline is already running. Opening ${APP_URL}`);
  openAppWindow(APP_URL);
  process.exit(0);
}

if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) {
  say('No build found. Building once (this takes a few seconds)...');
  const build = spawnSync(process.execPath, [path.join(ROOT, 'scripts/build.mjs')], {
    stdio: 'inherit',
    cwd: ROOT,
  });
  if (build.status !== 0) fail('The build failed. Fix the error above, then start again.');
}

say(`Starting on ${APP_URL}`);
const server = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], {
  cwd: ROOT,
  stdio: 'inherit',
  env: { ...process.env, PORT: String(PORT) },
});

server.on('error', (error) => fail(`Could not start the server: ${error.message}`));

const ready = await waitForHealth();
if (!ready) {
  say('The server did not answer. If another program is using port 5174, close it and try again.');
  say('To use a different port, run: set PORT=5199 && npm run launch');
  server.kill();
  process.exit(1);
}

say('Ready. Opening the editor window.');
say('Keep this window open while you edit. Close it (or press Ctrl+C) to stop Cutline.');
openAppWindow(APP_URL);
