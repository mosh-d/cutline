# Cutline — project rules

Local, offline, GPU-accelerated video editor for one person on Windows. React + TypeScript in the
browser, a dependency-free Node API, and the system ffmpeg for decode, probe and export.

Read `docs/ai/AI-README.md` every session; this file holds only this project's facts and rules.

## Stack

| Layer | Choice |
|---|---|
| UI | React 18, TypeScript 5.6, Vite 5, plain CSS |
| Preview | canvas 2D (capped 1280 px) + hidden `<video>` + Web Audio |
| API | Node 20+, `node:http`, zero npm dependencies, bound to `127.0.0.1` |
| Render | system ffmpeg 8; `h264_amf` when the GPU accepts it, `libx264` otherwise |
| Store | `media/` on disk plus `localStorage` for the project (no database) |

## Hard rules

- **Local only.** The server binds `127.0.0.1`. No cloud calls, telemetry, CDNs or remote fonts; the app must work with the network unplugged.
- **No new runtime dependencies** without a decision entry (D-nn) saying why the platform or 20 lines of our code will not do.
- **Preview and export stay in parity.** A filter or transition is added to `shared/*.json` first, then implemented in `server/ffmpeg.mjs` and mirrored in `src/components/Preview.tsx`.
- **`blend` weights the first input.** In `server/ffmpeg.mjs` the opacity is inverted on purpose (`all_opacity = 1 - intensity`). Changing it back breaks every filter.
- **Windows first.** Scripts run in `cmd.exe` and PowerShell: no `rm -rf`, `export`, bare `VAR=value`, or `&&`-only flows in npm scripts. Use `scripts/*.mjs` (see D-04).
- **Never commit** `node_modules/`, `dist/`, `media/`, `temp/`, or anything from a `.env`-style file.
- **Do not touch production data.** There is none: this app owns only the folders above.
- **Files stay under ~800 lines.** `Preview.tsx` is the one to watch.
- **Claims match checks.** Say what was built, what was run, and what was not clicked through.

## Commands

`npm run dev` · `npm run build` · `npm start` · `npm run launch` · `npm run check` ·
`npm run typecheck` · `npm run shortcut`. Details in `docs/commands.md`.

## Where things live

| What | File |
|---|---|
| Rules for AI agents | `CLAUDE.md` (this file); `AGENTS.md` points here |
| Settled decisions | `docs/decisions.md` |
| Commands and settings | `docs/commands.md` |
| Tasks and next work | `docs/tasks/phase-1.md` |
| Open items and handoff | `docs/ai-todos.md` |
| Findings | `docs/audit-2026-11.md` |
| Background and glossary | `docs/ai/CONTEXT.md` |
| Timeline maths | `src/lib/model.ts` |
| Editor state, undo/redo | `src/lib/editor.tsx` |
| Canvas preview loop | `src/components/Preview.tsx` |
| Filtergraph builder | `server/ffmpeg.mjs` |
| HTTP API | `server/index.mjs` |
| Launcher | `start.cmd` → `scripts/launch.mjs` |

## Git

Conventional Commits with IDs (`feat(export): … (P1-02)`). `main` is always runnable.
No AI co-author trailers. Push after each finished task.
