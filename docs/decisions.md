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

> **Replaced by D-14 (2026-11-30):** the repository is public so it can be shared.

**Decision.** `github.com/mosh-d/cutline`, private.
**Why.** Personal tool, no licence granted, and the history is more useful than publicity. Make it
public only if it is meant to be shared.

## D-19 — Text motion is alpha/position/reveal; text size never animates

**Decision.** The text animation catalog (fade, slides, fly-ins, typewriter, bounce, pulse, wave) is
built only from opacity, x/y offset and character reveal. Clip animations are fades plus a `zoompan`
zoom/pan pass. Both are evaluated by shared code (`textAnimation`/`clipAnimation`) and mirrored as
drawtext/zoompan expressions in the export.
**Why.** `drawtext`'s `fontsize` expression crashes this ffmpeg build (exit 139) for every form tried —
linear, `if()`, `sin()`, parenthesised — so a text scale animation could only ever exist in the
preview, which breaks BR-04/D-07. Typewriter is emitted as one drawtext per reveal step, capped at
160 filters; the preview uses the same chunking and left-anchors the text so no string measurement is
needed on the server side. "Pulse" is therefore an opacity pulse, and the label says so.
**Revisit if** ffmpeg fixes expression font sizes or a baked-text-PNG overlay path is worth the
added export complexity.

## D-20 — Auto-captions use a local whisper.cpp install, not a cloud API

**Decision.** Speech-to-text runs through `tools/whisper/bin/Release/whisper-cli.exe` with
`ggml-base.en.bin`. The server extracts 16 kHz mono WAV per clip with ffmpeg, runs whisper.cpp, maps
segment times onto the timeline (accounting for clip start and speed) and the UI creates one text
layer per phrase. Binary and model are gitignored; `CUTLINE_WHISPER_BIN`/`CUTLINE_WHISPER_MODEL`
override the paths, and `/api/captions/status` tells the UI whether they exist.
**Why.** The project is local-first (D-01, D-11): uploading someone's footage to a speech API would
break that. A model is unavoidable — nothing in the browser transcribes a file offline — and
whisper.cpp is the smallest self-contained way to run one. `base.en` is 148 MB and English-only;
bigger or multilingual models can be dropped in without code changes.
**Cost, accepted.** Transcription is roughly real-time on CPU and only phrase-level (not word
karaoke). It is user-triggered, and the button explains the setup when the model is missing.
**Revisit if** word-level timings are needed (whisper.cpp supports token timings) or GPU is available.

## D-18 — Keyframes are linearly interpolated, and only for channels ffmpeg can render

**Decision.** `Keyframe { time, x, y, scale, opacity }` is stored per clip and per text layer, with
times relative to that element's start. Video keyframes expose zoom and position; text keyframes
expose position and opacity. Preview evaluates them with `keyframeState()`; the export turns each
channel into a nested `if(lt(t,…),…)` expression — `zoompan` for clips (clamped 1–4×), `drawtext`
x/y/alpha for text.
**Why.** The channels were chosen from what both renderers can actually do. This ffmpeg build
**segfaults** on a `drawtext` `fontsize` expression (tested with a local font through a filter
script), and `drawtext` has no rotation, so text scaling/rotation would be preview-only and would
break BR-04. `zoompan` exposes `time` but not `t`, so expressions pass the variable name in.
**Cost, accepted.** Linear interpolation only. Video pan is clamped to the zoom's overscan so the
preview shows the same crop `zoompan` produces; panning at 100% zoom therefore does nothing.
**Revisit if** ffmpeg fixes expression fonts: add text scale keyframes; add easing by shaping the
same interpolation function on both sides.

## D-17 — Finished exports are restored from `temp/`, not kept only in memory

**Decision.** A successful export writes `temp/<job>/done.json`; at startup the server re-registers every
marked folder as a finished job. Unmarked folders (a render cut short, or a manual copy) are ignored.
**Why.** The download link is `/api/export/<id>/file`, and the job map used to be the only record of that
id. Restarting the server (or relaunching the launcher after closing its window) turned a finished
export into a 404, which the browser reports as "Couldn't download - No file" while the dialog still says
complete. The MP4 was always on disk, so the record belongs on disk too.
**Cost, accepted.** The marker is written after ffmpeg exits, so a partial file is never offered. An
export still rendering when the process dies is still lost.
**Revisit if** exports need to be listed and managed in the UI: scan `temp/` into an index with project
names and dates (part of P1-07's cleanup work).

## D-16 — The preview waits for a decoded frame instead of painting black

**Decision.** `Preview.tsx` paints only when every active element can supply a frame (`readyState ≥ 2`,
not seeking, no media error); otherwise it leaves the previous canvas frame intact and shows a
"Rendering preview…" badge. The playback clock stops while that badge is up, for at most 2 s. A
**Pre-render** action seeks each clip's element to its in-point and reports progress.
**Why.** The old loop cleared the canvas every frame and drew whatever the element had, so an
undecoded seek looked like a black screen or a frozen still while the clock kept running — then the
next drift correction seeked again, which is the "stuck video" the owner reported. Keeping the last
good frame and holding the clock turns a confusing failure into an honest wait, and warming in-points
removes the most common cause (a cold seek into a long file).
**Cost, accepted.** A genuine decode problem now shows a badge rather than new pictures, and the 2 s
cap means a broken file cannot freeze playback forever. This is not frame caching: deep seeks in long
GOPs can still pause.
**Revisit if** inline playback still stutters on long files — then decode with WebCodecs into a frame
cache (the D-05 renderer change) rather than warming more aggressively.

## D-15 — Export targets are short-side sizes, decoupled from the canvas

**Decision.** The export dialog offers Full, 4K, QHD, 1080p and 720p, where the number is the target's
short side; scale is that over `min(canvas width, height)`, and text sizes scale by the same factor.
Duplicate targets that equal the canvas are hidden.
**Why.** "4K" must mean 3840×2160 for landscape *and* 2160×3840 for portrait, and it must work for a
1080p project without silently re-laying out the timeline. Short-side sizing gives one rule for every
aspect ratio, and the existing text-scaling factor keeps titles proportional. Bitrate ceiling moved to
45 Mbps so 4K30 (≈25 Mbps) and 4K60 are not crushed by the old 20 Mbps cap.
**Cost, accepted.** Upscaling 1080p sources to 4K adds no detail — the dialog states the target, and the
README says to export 4K when the footage is 4K. 4K also costs GPU time (measured: 2 s of video rendered
in 4.8 s on the RX 560X).
**Revisit if** per-target codec settings (HEVC/AV1, 10-bit) or a 4K hardware probe on older GPUs are
needed.

## D-14 — The repository is public, without a licence

**Decision.** `github.com/mosh-d/cutline` is public so the editor can be shared by link; no open-source
licence is added (all rights reserved, stated in the README).
**Why.** The owner asked to share it with someone. Publication is about access; a licence is a separate
grant of rights, and choosing one for the owner would be the agent's decision, not theirs.
**Checked before publishing.** No `.env`, key, credential or token in the tree or history; no personal
names, emails or machine identifiers in the docs (the commit author address is in the history, which a
public fork exposes).
**Revisit if** the owner wants contributions or reuse: add a licence (MIT for permissiveness, or
AGPL-3.0 if hosted modifications must stay open) and say so in the README.

## D-13 — Project and undo history share one `localStorage` document

**Decision.** `cutline.editor.v1` stores `{ project, past, future }`, written on a 400 ms debounce and
flushed on `pagehide`/hidden. It replaces the project-only `cutline.project.v1`, which is read once for
migration.
**Why.** Undo is part of the document a person is editing; persisting the project alone meant a
reopened window could not undo what it had just done. One key keeps the three states atomic — no
window where the project is newer than its history — and the old key still opens existing work.
**Cost, accepted.** `localStorage` is per profile and capped around 5 MB, so history is 50 steps and a
full quota drops the history before the project. Media never goes here (D-08).
**Revisit if** history must survive across profiles or grow beyond 50 steps: move the session to the
local API (`media/` sibling JSON file or SQLite) and keep `localStorage` as a cache.

## D-12 — The app shell is an installed PWA, not Electron

**Decision.** The editor ships a web app manifest, generated icons and a small service worker, and
`scripts/launch.mjs` opens it with Chromium's `--app=` mode; the owner installs it from the browser
("Install app") to get a taskbar-pinnable window.
**Why.** It delivers the asked-for result — its own window and taskbar icon, no tabs or address bar —
with zero new dependencies and no second copy of the UI to keep in sync. Electron would add a
~150 MB shell and a native build step for the same window (see D-01).
**Cost, accepted.** The window is still served by the local Node process, so the pinned app needs the
server running; the service worker answers a stopped server with a "Cutline isn't running" page that
points at the Desktop shortcut. PWA install prompts come from the browser, so the shell cannot
silently install itself.
**Revisit if** the app must start the server itself, get native menus, or survive a missing browser —
then a Tauri/Electron shell (or a bundled tray app) becomes the honest option, and the manifest work
stays reusable.

## D-11 — The project lives at `Desktop/PROJECTS/Video Editor`

**Decision.** Canonical folder is `C:\Users\WINDOWS\Desktop\PROJECTS\Video Editor`, with the
`ai-coding-kit` master copy kept alongside it.
**Why.** The owner keeps every project there; the earlier agent scratch folder was not a home.
**Revisit if** the folder moves — update `start.cmd`, the shortcut and `docs/commands.md` together.
