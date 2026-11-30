# Decisions

Settled choices, why, and when to revisit. New entries are appended; old ones are marked
replaced rather than rewritten.

## D-01 — A local web app, not Electron

**Decision.** The editor is a browser page served from `127.0.0.1:5174` by a local Node process.
**Why.** One runtime, instant reload, no 150–200 MB shell, no native build chain; the browser
already provides the decode pipeline and canvas. `start.cmd` plus a Desktop shortcut covers the
"double-click to open" need without the weight.
**Revisit if** the app needs real filesystem drag-and-drop without the localhost hop, native menus,
or shipping to someone who should not see a terminal.

## D-02 — TypeScript, not Rust or C++

**Decision.** The app is TypeScript; performance-critical work is delegated to ffmpeg.
**Why.** Export time is ffmpeg's, not ours: the API only composes a filtergraph. A native rewrite
would multiply the code for the same output. The preview is the only place our own code costs
frames, and its ceiling is the rendering API (D-05), not the language.
**Revisit if** the preview must handle many 4K layers in real time — then change the renderer
(WebGL2/WebGPU + WebCodecs) first; a language rewrite is a last resort, not a first one.

## D-03 — A dependency-free Node HTTP API

**Decision.** `server/index.mjs` uses only `node:http`, `node:fs`, `node:child_process`,
`node:crypto`.
**Why.** It is ~380 lines of routing plus ffmpeg calls. Express/Fastify would add a dependency, an
upgrade path and a supply-chain surface for nothing. Fewer moving parts is the feature.
**Revisit if** the API grows middleware needs (auth, multi-user, sessions).

## D-04 — Scripts are Node, not shell

**Decision.** `build`, `check`, `typecheck` and `launch` are `.mjs` drivers under `scripts/`, invoked
by npm and by `start.cmd`.
**Why.** npm scripts run in `cmd.exe` on this machine; `&&`, `export` and POSIX globbing behave
differently from bash. Node scripts behave the same in cmd, PowerShell and CI, and can set exit
codes explicitly.
**Revisit if** a step genuinely needs a shell.

## D-05 — Preview on canvas 2D, capped at 1280 px

**Decision.** The preview composites with `CanvasRenderingContext2D` at most 1280 px wide, from
hidden `<video>` elements, with Web Audio for gain.
**Why.** It matches the export layout closely enough to judge a cut, runs anywhere, and needs no
shader work. CPU compositing is the cost, which the cap keeps tolerable on this GPU.
**Revisit when** more than ~3 simultaneous 1080p layers must preview smoothly, or 4K preview is
required: move compositing to WebGL2 and decode to WebCodecs. Tracked as P1-02.

## D-06 — Transitions overlap, they do not insert

**Decision.** A transition consumes the last N tenths of one clip and the first N of the next,
mirroring ffmpeg's `xfade`. Timeline maths lives in `src/lib/model.ts`; the graph uses the same
numbers.
**Why.** Inserting a transition would change the project duration and desynchronise audio and text.
Overlap keeps the timeline contiguous and the maths single-sourced.
**Revisit if** per-clip transition handles (independent in/out points) are needed.

## D-07 — Shared JSON catalogs are the parity contract

**Decision.** `shared/presets.json`, `shared/transitions.json` and `shared/fonts.json` are imported by
both the canvas preview and the ffmpeg builder.
**Why.** Two renderers drift silently. One catalog plus a rule that both sides implement every entry
makes drift a build-visible omission.
**Revisit if** presets ever need per-project parameters rather than ids.

## D-08 — Media on disk, uploaded over localhost

**Decision.** Imported files are streamed to `media/` via `PUT /api/media?name=…` and referenced by
a relative path in `media/index.json`.
**Why.** ffmpeg needs real paths; IndexedDB blobs would force an extraction step per export. It also
means the project survives a browser profile reset.
**Revisit if** the app ever becomes multi-user or sandboxed.

## D-09 — Filter opacity is inverted for `blend`

**Decision.** `server/ffmpeg.mjs` passes `all_opacity = 1 - intensity` to `blend`.
**Why.** Verified experimentally on this ffmpeg build: `all_opacity` weights the *first* input, so
`1` yields the original (unfiltered) frame and `0` the fully filtered one. Passing intensity
directly produced no visible filter.
**Revisit if** ffmpeg changes the semantics — re-verify with a red/blue test before touching it.

## D-10 — Private GitHub repository

**Decision.** `github.com/mosh-d/cutline`, private.
**Why.** Personal tool, no licence granted, and the history is more useful than publicity. Make it
public only if it is meant to be shared.

## D-11 — The project lives at `Desktop/PROJECTS/Video Editor`

**Decision.** Canonical folder is `C:\Users\WINDOWS\Desktop\PROJECTS\Video Editor`, with the
`ai-coding-kit` master copy kept alongside it.
**Why.** The owner keeps every project there; the earlier agent scratch folder was not a home.
**Revisit if** the folder moves — update `start.cmd`, the shortcut and `docs/commands.md` together.
