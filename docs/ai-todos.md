# To-dos

## Owner's list

- Add a desktop shortcut + launcher → done (P1-02)
- Create a GitHub repo, push, README with install steps → done (P1-03)
- Move the project to `Desktop/PROJECTS/Video Editor` → done (P1-01)
- Follow the AI coding kit → done (P1-04)
- An app shell that can be pinned to the taskbar → done (P1-10, D-12)
- A top bar with the usual menus (files, export, shortcuts, preferences) → done (P1-11)
- Auto-save and undo/redo that survive closing the app → done (P1-12, D-13)
- Make the GitHub repo public so it can be shared → done (D-14)
- Text animations → done (P1-13)
- 4K exports → done (P1-14, D-15)
- Stop stalled previews looking stuck; add Pre-render → done (P1-15)
- Export download failing with "No file" → done (P1-16)
- Keyframe animations → done (P1-17, D-18)
- More text animations + video animations → done (P1-18, D-19)
- Auto-captions from speech → done with local whisper.cpp (P1-19, D-20)

## Handoff

Last session (2026-11-30): project moved out of the agent scratch folder to
`C:\Users\WINDOWS\Desktop\PROJECTS\Video Editor`; launcher, shortcut, `check` script, kit docs and
private GitHub repo added. The app builds and runs; UI interactions (canvas text drag, timeline
trim/reorder, play/pause audio) were never clicked through by an agent — the owner should exercise
them. Next task: P1-05 (tests for the timeline maths).

## AI items

- **AT-01** (2026-11-30) No automated tests exist. Every future change is unverified beyond
  typecheck + build. → P1-05. Size: M.
- **AT-02** (2026-11-30) `PUT /api/media` has no byte cap; a runaway upload can fill the disk.
  `server/index.mjs`. → P1-06. Size: S.
- **AT-03** (2026-11-30) `temp/` accumulates export folders forever. `server/index.mjs`. → P1-07.
  Size: S.
- **AT-04** (2026-11-30) No security headers; a local page can be framed. `server/index.mjs`.
  → P1-08. Size: S.
- **AT-05** (2026-11-30) `src/components/Preview.tsx` is 544 lines and owns rendering, audio,
  transitions and text hit-testing. Split by responsibility before adding features (CLAUDE.md
  rule). Size: M.
- **AT-06** (2026-11-30, updated) Finished exports now survive a restart: they are restored from
  `temp/<job>/done.json` at startup and stay downloadable. A render that was in flight when the server
  stopped is still lost, and the export dialog does not reconnect to a job after a page reload. Size: S.
- **AT-07** (2026-11-30) Untested on a machine without `h264_amf`: the `libx264` fallback path is
  implemented but never exercised here. Verify before sharing the repo. Size: S.
- **AT-10** (2026-11-30) The preview buffering badge and Pre-render were not seen in a live browser: the
  test tab's requestAnimationFrame is paused while hidden, so the canvas never repaints there. The warm
  path itself was verified (the hidden video seeked to its in-point, readyState 4). Play a clip with
  Pre-render pressed once and confirm the badge appears on a deliberate stall. Size: S.
- **AT-09** (2026-11-30) The new menu bar, shortcut sheet and preferences dialog pass typecheck and
  build, but no agent opened a menu, pressed an accelerator or changed a preference in a browser.
  Check the dropdown alignment and that Preferences survives a reload. Size: S.
- **AT-08** (2026-11-30) The installable app shell was verified only over HTTP (manifest MIME, icons,
  `sw.js`, build output); the browser's **Install app** prompt → Start menu → taskbar pin flow was
  not clicked through by an agent. The owner should install once and confirm the pinned icon opens
  the editor, and that a stopped server shows the "Cutline isn't running" page. Size: S.

## Done

- 2026-11-30 — launcher, shortcut, check script, kit adoption, move, GitHub repo.
- 2026-11-30 — app shell: PWA manifest, generated icons, service worker, `--app` launcher window,
  shortcut icon, taskbar instructions (P1-10/D-12).
- 2026-11-30 — menu bar, F1 shortcut sheet, preferences (new-project defaults, preview cap),
  accelerators for new/import/export/preferences/text/home/end (P1-11).
- 2026-11-30 — auto-save now persists the undo/redo stacks in the same session document; verified
  through a real reload in the browser (P1-12/D-13).
- 2026-11-30 — repository switched to public, README footer and D-10/D-14 updated (no licence added).
- 2026-11-30 — text animations (fade/slide) in the shared catalog, preview and export; verified by a
  real export and extracted frames (P1-13).
- 2026-11-30 — 4K/QHD/1080p/720p export targets with short-side sizing and a 45 Mbps cap; verified
  by a real 3840×2160 h264_amf render (P1-14/D-15).
- 2026-11-30 — preview readiness gate, buffering badge, stall-aware clock and Pre-render button
  (P1-15); badge not observed due to paused rAF in the test tab (AT-10).
- 2026-11-30 — export downloads survive a server restart via done.json markers; reproduced the 404 and
  verified the same URL returns the full MP4 after restart (P1-16/D-17).
- 2026-11-30 — text animation pack (typewriter/bounce/pulse/wave/fly) and clip animations (fade,
  zoom, Ken Burns, shake, sway); export frames verified (P1-18/D-19). Text size animation is impossible
  here: drawtext's fontsize expression segfaults for every form tried.
- 2026-11-30 — offline auto-captions via whisper.cpp base.en; binary/model under gitignored
  `tools/whisper/`, endpoint + toolbar button, phrase timing mapped to the timeline (P1-19/D-20).
  12 s transcription verified through the API; the button was not clicked on the live project.
- 2026-11-30 — keyframes for clip zoom/pan and text position/opacity; shared interpolation, ffmpeg
  expressions, verified with a real export and frames (P1-17/D-18). drawtext fontsize expressions
  segfault this ffmpeg build, so text scale/rotation keyframes are deliberately absent.
