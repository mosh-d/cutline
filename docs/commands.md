# Commands and settings

Every command works from the project folder, in `cmd.exe`, PowerShell or Git Bash.

## Everyday

| Command | What it does |
|---|---|
| `npm install` | Install dependencies (once, and after `package.json` changes) |
| `npm run dev` | API on 5174 + Vite dev server with hot reload on 5173 |
| `npm run build` | Typecheck, then build to `dist/` |
| `npm start` | Serve the built app on <http://127.0.0.1:5174> |
| `npm run launch` | Build if `dist/` is missing, start, open the browser |
| `npm run check` | The gate: secret scan, typecheck, build. Must be green |
| `npm run typecheck` | TypeScript only |
| `npm run shortcut` | Create/refresh `Cutline.lnk` on the Desktop (with the app icon) |
| `npm run icons` | Regenerate `public/icons/*.png` and `cutline.ico` from `scripts/make-icons.mjs` |

## Layout on disk

```
media/                 imported footage, thumbnails, index.json
temp/<job-id>/         one folder per export: filters.txt, command.json, output.mp4
dist/                  production build (git-ignored, rebuilt by npm run build)
public/                PWA manifest, service worker and icons (copied into dist/ on build)
```

`scripts/launch.mjs` opens the editor with `msedge.exe --app=…` (or Chrome) so it gets its own
window; set `CUTLINE_BROWSER` to a different Chromium executable to override the search. Install the
editor from the page once (top bar → **Install app**) to pin it to the taskbar.

`media/` and `temp/` are runtime state, not source. Deleting them is safe; it loses imported media
and finished exports, and the project's clips will show as missing until re-imported.

## Ports

| Port | Who |
|---|---|
| 5174 | the API and the production UI (`npm start`, `start.cmd`) |
| 5173 | Vite dev server (`npm run dev` only) |

Change the API port with an environment variable:

```powershell
$env:PORT = "5199"; npm start
```

```bat
set PORT=5199
npm start
```

The dev server proxies `/api` and `/media` to `127.0.0.1:5174` (`vite.config.ts`); if you move the
API port, move the proxy with it.

## Environment variables

| Name | Default | Meaning |
|---|---|---|
| `PORT` | `5174` | API port |
| `PATH` | — | must contain `ffmpeg` and `ffprobe` |

No other configuration exists. There is no `.env` in this project, and none is needed: nothing is
secret because nothing talks to a service.

## Checking a running server

```bash
curl http://127.0.0.1:5174/api/health
# {"ok":true,"encoder":"h264_amf","ffmpeg":true,"version":1}
```

`encoder` tells you which hardware path the export will take. `libx264` means the GPU refused and
the CPU will do the work (slower, same result).

## Dependency policy

Two runtime dependencies (`react`, `react-dom`). Anything else is dev-only. A new runtime dependency
needs a decision entry (D-nn) first.
