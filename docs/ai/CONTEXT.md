# Context — what this project is

Filled from the code and the owner's words. Anything inferred is marked _(inferred)_.

## The owner and the users

One user: the owner, on their own Windows PC. No accounts, no sharing, no multi-user, no server.

## Devices and places

| | |
|---|---|
| Machine | Windows 11, Ryzen 5 3550H (4C/8T), 17.9 GB RAM |
| GPU | Radeon RX 560X, 4 GB — drives `h264_amf` |
| Disk | ~76 GB free on `C:` _(inferred: enough for a hobby project's media)_ |
| Toolchain | Node 24, npm 10, ffmpeg 8 (gyan.dev build with AMF) |
| Network | Irrelevant at runtime: the app must work offline |

## What it is

Cutline: a personal CapCut-style editor for quick cuts. One main video track plus audio and text
layers; transitions between adjacent clips; filters; text; hardware H.264 export.

## Business rules

- **BR-01** Everything is local. No upload, no cloud, no telemetry, no third-party runtime call.
- **BR-02** One main video track; clips on it are contiguous and ordered.
- **BR-03** A transition overlaps the tail of one clip with the head of the next; it never inserts
  time.
- **BR-04** The preview and the export must agree: same catalog ids, same layout maths.
- **BR-05** Exported media is H.264 MP4 with AAC stereo audio at 30 fps.

## Glossary

| Word | Means here |
|---|---|
| Clip | A piece of one media file placed on the timeline, with in/out points |
| Layout | The computed start/duration of every clip including transition overlaps |
| Filter | A colour preset applied per clip (`shared/presets.json`) |
| Transition | An overlap effect between two adjacent main-track clips |
| Text layer | A title drawn over the picture, one style per layer |

## Brand and voice

Name: **Cutline**. Dark, quiet, tool-like UI; no marketing copy inside the app. Wording is plain and
short: "Import", "Export", "Trim", "Split". No exclamation marks. Errors say what happened and what
to do, not "Oops".

## Constraints that shape design

- 4 GB of VRAM and a 4-core laptop CPU: the preview must stay cheap; export does the heavy lifting.
- Localhost only: no HTTPS, no CORS policy beyond same-origin, no auth — and the code must not
  pretend otherwise.
- Windows file paths and case-insensitive filenames: keep import paths exactly cased so a Linux CI
  would still build.
