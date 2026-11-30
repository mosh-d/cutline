# Phase 1 — a solid local editor

Phase 1 is finished features plus the gaps the first audit found. Done means: `npm run check` is
green, the behaviour was exercised, and docs are true.

## Done

- **P1-01 — Move to `Desktop/PROJECTS/Video Editor`.** Done when the app builds and runs from the new
  folder. ✅
- **P1-02 — A one-click launcher.** `start.cmd` + `scripts/launch.mjs` + Desktop shortcut. Done when
  double-clicking the shortcut opens the editor and closing the window stops the server. ✅ (shortcut
  path verified; browser open verified once)
- **P1-03 — Publish to GitHub.** Private repo `mosh-d/cutline`, README with install steps. ✅
- **P1-04 — Adopt the AI coding kit.** `CLAUDE.md`, `AGENTS.md`, `docs/ai/`, decisions, tasks,
  to-dos, audit. ✅
- **P1-10 — An installable app shell.** Manifest + icons + service worker, an **Install app** button,
  and a launcher that opens Chromium `--app` windows (D-12). Done when the production build serves
  `/manifest.webmanifest` as `application/manifest+json` with 192/512/maskable icons and `sw.js`, and
  `npm run check` is green. ✅ (verified with curl; the browser's install prompt itself was not
  clicked through — AT-08)

- **P1-11 — A menu bar, shortcuts and preferences.** File/Edit/View/Playback/Help menus, an F1
  shortcut sheet, and a Preferences dialog for new-project defaults and the preview-quality cap.
  Done when `npm run check` is green and every menu action has a working accelerator. ✅ (build
  verified; menu clicks not exercised by an agent — AT-09)

- **P1-12 — Auto-save and persistent undo/redo.** The project, `past` and `future` are stored as one
  session document, debounce-saved and flushed on page hide, with a save indicator in the top bar.
  Done when an edit survives a reload with Undo still enabled. ✅ (exercised in the running app:
  edit → saved (past 1) → reload → undo removed it → redo restored it)

- **P1-13 — Text animations.** `shared/text-animations.json` (fade in/out, slide up/down/left/right)
  drives both the canvas preview and the `drawtext` alpha/x/y expressions, with a per-layer animation
  length in the Inspector. Done when an export with an animated layer renders and the text visibly
  moves and fades. ✅ (2 s 1280×720 export completed; frames at 0.30 s and 1.50 s show the title
  rising and reaching full opacity)

- **P1-14 — Up to 4K exports.** Export targets are now short-side based (Full / 4K / QHD / 1080p /
  720p, deduplicated against the project size), 4K joins the canvas list, and the bitrate ceiling
  rises to 45 Mbps. Done when a real 4K render completes and probes at 3840×2160. ✅ (2 s at 4K30 via
  `h264_amf`: 4.8 s, 3840×2160, yuv420p, ≈22.9 Mbps, 5.7 MB)

- **P1-15 — Honest preview stalls.** The canvas no longer clears to black when an active clip has
  no decoded frame: it keeps the last good picture, shows a "Rendering preview…" badge, and freezes
  the playback clock (max 2 s) so audio and picture stay together. **Pre-render** in the transport
  seeks each clip to its in-point and reports progress. ⚠️ Implemented and building; the warm path
  was exercised in the browser (element seeked to 0.05 s, readyState 4), but canvas frames and the
  badge could not be observed because the test tab's requestAnimationFrame was paused while hidden
  (AT-10).

- **P1-16 — Downloads survive a restart.** Finished exports write `temp/<job>/done.json`; startup
  re-registers marked jobs so `/api/export/<id>/file` keeps serving them. Reproduced the browser's
  "Couldn't download - No file" after a restart (404) and verified the same URL returns 200 with the
  full MP4 afterwards. ✅

- **P1-17 — Keyframes.** Per-clip zoom/pan and per-text position/opacity keyframes, edited from a
  compact Inspector list (add at playhead, edit time and values, delete), interpolated in the preview
  and rendered as `zoompan`/`drawtext` expressions. Verified by a real export: frames at 0.30 s and
  2.30 s show the clip zooming 100%→140% with pan and the "KEY" layer moving and fading to ~20%. ✅
  (canvas preview not observed: test tab's rAF was paused — AT-10)

- **P1-18 — Text and clip animation packs.** Typewriter, bounce/drop, pulse, wave, fly-ins/outs for
  text; fade in/out, zoom in/out, punch, Ken Burns, shake and sway for clips. Verified with two real
  exports: frames show text revealing progressively, bounce decaying, wave moving, pulse opacity
  changing, and the clip fade darkening the first frame while zoom/pan advance. ✅ (canvas preview not
  observed — AT-10)
- **P1-19 — Offline auto-captions.** Local whisper.cpp + `ggml-base.en.bin`; per-clip audio extraction,
  segment-to-timeline mapping (start + speed), one caption text layer per phrase, toolbar button.
  Verified `/api/captions/status` reports the model and a 12 s clip returned correctly shifted phrases;
  the toolbar button itself was not clicked (it would transcribe the user's live project). ✅ partial

## Next, in order

- **P1-05 — Test the editor's core maths.** Add `node --test` unit tests for `src/lib/model.ts`
  (`layoutVideo`, `projectDuration`, `splitVideoClip`) and a test that every id in
  `shared/*.json` has a branch in both `server/ffmpeg.mjs` and the preview. Done when `npm run check`
  runs the tests and they cover transition overlap at both edges.
- **P1-06 — Cap the upload.** `PUT /api/media` streams to disk with no size limit; add a maximum
  (e.g. 4 GB) and reject past it, deleting the partial file (AUD-04). Done when a request over the
  cap gets a 413 and leaves no file behind.
- **P1-07 — Clean `temp/`.** Delete job folders older than N days at startup; "clear finished
  exports" in the UI. Done when a restart removes stale jobs and keeps running ones (AUD-07).
- **P1-08 — Local security headers.** Add CSP (no `unsafe-inline`), `X-Content-Type-Options`,
  `Referrer-Policy`, `frame-ancestors 'none'` to every response (AUD-01). Done when the editor loads
  with them present and no console CSP violation.
- **P1-09 — Preview on WebGL2 (only if needed).** See D-05/P1-02 decision. Done when 4 simultaneous
  1080p layers preview at 30 fps on this machine, measured, not guessed.

## Deliberately out of scope

Multi-user, accounts, cloud sync, a second video track, PiP, speed ramps, 8K, mobile, cloud
speech-to-text.
