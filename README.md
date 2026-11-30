# Cutline

A personal, offline, GPU-accelerated video editor for Windows. CapCut's core moves — trim, split, transitions, filters, text, mixed audio — on one timeline, exported by ffmpeg on your own graphics card.

Everything runs on your machine. There is no account, no cloud, no upload and no telemetry: the editor is served by a local Node process bound to `127.0.0.1`, and your footage never leaves the disk it is on.

![stack](https://img.shields.io/badge/stack-React%2018%20%2B%20TypeScript%20%2B%20Vite-blue) ![runtime](https://img.shields.io/badge/runtime-Node%2020%2B%20%C2%B7%20zero--dep%20API-green)

## What it does

- **Timeline** — one main video track (drag to reorder, trim either edge, split at the playhead) plus independent audio and text layers.
- **Transitions** — 8: fade, fade to black, slide left/right, wipe left/right, zoom, circle, dissolve. They overlap the tail of one clip with the head of the next and preview exactly as they export.
- **Filters** — 8 looks: warm, cool, monochrome, noir, vivid, film, dream, faded.
- **Text** — multi-line titles, boxed or plain, position and drag on the canvas, per-layer style, plus animations: fade in/out, slides and fly-ins from any edge, slides out, typewriter, bounce/drop in, opacity pulse and wave, each with a per-layer length.
- **Menus** — File (new project, import, export), Edit (undo/redo, split, delete, add text, preferences), View (timeline zoom), Playback, and Help → keyboard shortcuts (**F1**).
- **Clip animations** — fade in, fade out, both, slow zoom in/out, punch, Ken Burns, shake and sway. They compose with keyframes and keep rendering in the export, not just the preview.
- **Auto-captions** — one click transcribes the timeline's speech with a local Whisper model and adds timed, boxed caption layers. Offline, no account, no upload.
- **Keyframes** — a clip can zoom and pan over its own duration; a text layer can move and fade. Add a point at the playhead in the Inspector and edit it in place; values interpolate linearly and the last point holds to the end.
- **Auto-save with persistent history** — every edit is written to the browser ~0.4 s later, together with the undo and redo stacks, so closing the window and reopening it restores the timeline *and* keeps `Ctrl+Z` / `Ctrl+Shift+Z` working. The top bar shows "Saving…" / "Saved 14:32".
- **Export** — H.264 MP4 through `h264_amf` (AMD GPU) with automatic `libx264` fallback, progress in the app, download when it finishes. Target resolution is independent of the canvas: Full, **4K**, QHD, 1080p or 720p (sized by the short side, so portrait projects get 2160×3840 at 4K).

## Requirements

| Piece | Version | Notes |
|---|---|---|
| Windows | 10 or 11 | Developed on Windows 11 |
| Node.js | 20 or newer | `node -v` to check |
| ffmpeg | 6 or newer | **Must be on `PATH`** — `ffmpeg -version` to check |

A GPU with a hardware H.264 encoder is optional but is the whole point: on this machine (Radeon RX 560X) export runs on `h264_amf`.

## Install

1. **Install the prerequisites** (skip what you already have).

   ```powershell
   winget install OpenJS.NodeJS.LTS
   winget install Gyan.FFmpeg
   ```

   Close and reopen your terminal afterwards so `node` and `ffmpeg` are found.

2. **Get the code.**

   ```powershell
   git clone https://github.com/mosh-d/cutline.git
   cd cutline
   ```

3. **Install the JavaScript dependencies.**

   ```powershell
   npm install
   ```

4. **Build the editor once.**

   ```powershell
   npm run build
   ```

5. **Start it.**

   ```powershell
   npm start
   ```

   Open <http://127.0.0.1:5174>. That is the whole app; nothing else is contacted.

### Then: a desktop shortcut

After step 4, either double-click **`start.cmd`** in the project folder, or create a shortcut on your Desktop:

```powershell
npm run shortcut
```

`start.cmd` / the shortcut will: check Node and ffmpeg, build the app if `dist/` is missing, start the local server, and open the editor in its own window (Edge or Chrome app mode — no tabs, no address bar). Keep the console window open while you edit; close it to stop the server.

### Pin it to the taskbar

Cutline installs as a desktop app, so it gets its own taskbar button and icon instead of a browser tab.

1. Start Cutline once (double-click the shortcut).
2. In the editor's top bar, click **Install app**.
   No button? In Edge: **⋯ → Apps → Install this site as an app**. In Chrome: **⋮ → Cast, save and
   share → Install page as app**. (Either way the site must be open, and Edge/Chrome only offers
   install for `localhost`/`127.0.0.1` pages it trusts.)
3. The installed **Cutline** app appears in the Start menu. Right-click it → **Pin to taskbar**.

From then on the pinned icon opens Cutline in its own window. The app is still served by the local
Node process, so it needs the server running: if the window says **Cutline isn't running**, start it
with the Desktop shortcut (or `start.cmd`) and reload.

To remove it: right-click the pinned icon → unpin, and uninstall it from Edge/Chrome's Apps page.

## Menus and shortcuts

The top bar has a normal menu bar. Everything in it also has a key:

| Key | Action |
|---|---|
| `Space` | Play / pause |
| `S` / `T` | Split at playhead / add text |
| `Del` | Delete selection |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / redo |
| `Ctrl+N` / `Ctrl+O` / `Ctrl+E` | New project / import media / export |
| `Ctrl+,` | Preferences |
| `F1` | The shortcut list |

**Preferences** (`Ctrl+,`) sets the canvas size and frame rate used by new projects, and the preview
quality cap (1280 / 960 / 720 px). The cap only affects the editing preview — exports always render
at full project resolution — so it is the knob for a smoother preview on a weaker GPU.

## Auto-captions (optional, offline)

Speech-to-text needs a model; nothing in the browser can transcribe a file on its own. Cutline uses
[whisper.cpp](https://github.com/ggml-org/whisper.cpp), which runs entirely on this machine:

1. Download `whisper-bin-x64.zip` from whisper.cpp's latest release and extract it to
   `tools/whisper/bin/` (the executables end up in `tools/whisper/bin/Release/`).
2. Download the English model `ggml-base.en.bin` (148 MB) from
   `huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin` into `tools/whisper/models/`.
3. Restart the server. **Captions** in the timeline toolbar transcribes every clip that has audio and
   places the phrases on the timeline.

`tools/whisper/` is gitignored, so the binaries and model never enter the repository. Point at another
install with `CUTLINE_WHISPER_BIN` and `CUTLINE_WHISPER_MODEL`. CPU speed is roughly real-time to 2×
real-time for a 20 s clip on this machine; whisper.cpp splits long audio into phrases itself, and
non-speech annotations like `(laughing)` are dropped.

## Everyday commands

| Command | What it does |
|---|---|
| `npm run dev` | Development: API on 5174 + Vite with hot reload on <http://127.0.0.1:5173> |
| `npm run build` | Typecheck, then build `dist/` |
| `npm start` | Serve the built app on <http://127.0.0.1:5174> |
| `npm run launch` | Same as `start.cmd`: build if needed, start, open the browser |
| `npm run check` | The single green/red gate: secret scan, typecheck, build |
| `npm run typecheck` | TypeScript only |
| `npm run shortcut` | Create/refresh the Desktop shortcut |
| `npm run icons` | Regenerate the app/taskbar icons in `public/icons/` |

Full detail, including how to change the port, is in [`docs/commands.md`](docs/commands.md).

## Using it

1. **Import** — drop video, audio or images into the media panel. Files are copied into `media/` on disk (not into a database), which is what lets ffmpeg read them directly.
2. **Build the cut** — add clips to the main track in order; drag a clip's edges to trim; put the playhead where you want a cut and split.
3. **Add a transition** — select a clip and pick a transition; it bends the join between it and the next clip.
4. **Style it** — a filter and gain per clip; text layers with font, size, colour and background.
5. **Export** — choose a resolution and press export. Progress is in the app; the finished MP4 downloads when it is done.

## How it works

```
browser (React + canvas)                 Node (no dependencies)            ffmpeg
─────────────────────────                ──────────────────────            ──────
timeline + inspector  ── POST /api/export ──▶ build filtergraph  ──▶  h264_amf / libx264
canvas preview        ◀── /media (Range) ── files on disk
```

- The preview draws on a canvas capped at 1280 px wide, pulling frames from hidden `<video>` elements, with Web Audio handling gain. It is deliberately an approximation of the export, not a second renderer. When a clip has no decoded frame yet it keeps the last good picture and shows a "Rendering preview…" badge instead of going black, and holds the playback clock until the picture is ready. **Pre-render** in the transport warms every clip at its in-point so the first play does not stall on a seek.
- The export is a single ffmpeg filtergraph: normalize every input, apply each clip's filter, blend transitions, crossfade or concatenate, draw text, mix audio.
- `shared/presets.json`, `shared/transitions.json` and `shared/fonts.json` are the contract between the two. Adding a filter or transition means adding it there and implementing it once in each side — the reason preview and export match.

## Project layout

```
src/            React editor: timeline, canvas preview, inspector, media panel, export dialog
server/         Local API (Node http, no dependencies) and the ffmpeg filtergraph builder
shared/         Filter, transition and font catalogs used by both renderers
public/         App-shell files: PWA manifest, service worker, generated icons
scripts/        dev, build, check, launcher and shortcut helpers
docs/           Engineering notes, decisions, commands, tasks
media/          Imported footage and thumbnails (git-ignored)
temp/           Per-export scratch folders and rendered MP4s (git-ignored)
```

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `ffmpeg was not found on PATH` | Install ffmpeg (§Install, step 1) and reopen the terminal. |
| Export fails immediately | Run `ffmpeg -version` in the same terminal. If it works there, check the ffmpeg error shown in the export dialog; the last lines are the real reason. |
| `EADDRINUSE` on 5174 | Something else owns the port. Start on another one: `set PORT=5199` then `npm start`. |
| Blank page after `npm start` | `dist/` is missing or stale: `npm run build`, then reload. |
| GPU encoder not used | The server probes `h264_amf` at startup and silently uses `libx264` when the GPU refuses. `GET /api/health` reports which one is active. |
| Preview stutters with several clips | The preview is CPU-composited and capped at 1280 px by design; the export is unaffected. See `docs/decisions.md` (D-05). |
| Pinned app window says "Cutline isn't running" | The window is open but the local server is stopped. Run the Desktop shortcut (or `start.cmd`), then reload the window. |
| No **Install app** button | The browser did not offer installation. Use the browser menu route in §Pin it to the taskbar; the editor still opens in an app window from the launcher. |

## Limits, stated plainly

- One video track; transitions only between adjacent clips on it.
- One style per text layer; no keyframes, no PiP, no speed ramps.
- Images default to 5 seconds.
- Keyframes interpolate linearly (no easing curves yet). Text keyframes cover position and opacity, not scale or rotation: this ffmpeg build's `drawtext` segfaults on a dynamic font size (confirmed again for every expression form tried) and cannot rotate. Video keyframes clamp to 1–4× zoom, so panning only shows once zoomed in — that is exactly what `zoompan` can crop.
- Text "pulse" pulses opacity rather than size, for the same `drawtext` reason. Text animations never change size, so what you preview is what the file contains.
- Auto-captions are only as good as the model: `base.en` is English-only and makes occasional word errors; a bigger model can be dropped in and pointed at with `CUTLINE_WHISPER_MODEL`. They are not word-level karaoke captions.
- The preview still reads frames from the browser's decoders: Pre-render warms each clip's in-point, it does not cache every frame, so seeking deep into a long clip can still take a moment.
- 4K is a real export target, not a canvas fiction: if the clips are 1080p the picture is upscaled, so export 4K when the sources are 4K. On this machine a 2-second 4K export took 4.8 s on `h264_amf` (≈23 Mbps, 5.7 MB).
- Finished exports are re-registered from `temp/<job>/done.json` when the server starts, so their download link keeps working across restarts. An export that was still rendering when the server stopped is lost and has to be run again.
- The project and its undo history live in this browser profile (`localStorage`, 50 steps). Another browser or profile starts empty, and clearing site data deletes both. If the ~5 MB quota fills, the project is kept and the history is trimmed first.
- The preview is not frame-accurate at the cut; the render is.

## Docs

- [`docs/decisions.md`](docs/decisions.md) — why the stack is what it is.
- [`docs/commands.md`](docs/commands.md) — every command and setting.
- [`docs/tasks/phase-1.md`](docs/tasks/phase-1.md) — what is planned next.
- [`docs/audit-2026-11.md`](docs/audit-2026-11.md) — known findings.
- [`CLAUDE.md`](CLAUDE.md) — the rules any AI agent follows in this repo.

Shared publicly as-is. No licence is granted — all rights reserved — so please don't redistribute or
sell it without asking; open an issue or fork it for personal use.
