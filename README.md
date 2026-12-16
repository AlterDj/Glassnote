# Glassnote

Handwritten notes on an endless canvas, or on pages, in the browser. It installs as an app, works offline, and keeps
every note on the device it was written on.

- **Write** with a finger, a plain stylus or an active pen (Surface Pen, S Pen, Apple Pencil). It has pen mode, palm
  handling, hold to snap a shape straight, neat writing, and _Write as letters_, which redraws your words in a
  handwriting font.
- **Add** shapes, arrows, text boxes, sticky notes, tables, pictures and PDF pages, and work with them using frames,
  groups, alignment and snapping.
- **Organise** notes in a library with folders. Export a note as a picture, a PDF or a note file, and back up the whole
  library.
- **Move between devices** with _handoff_: show a QR code or a 16-letter code on one device, and scan or type it on the
  other.
- **Work together** on a _live board_ that others join with the same kind of code.

No account is needed: notes live in the browser's storage (IndexedDB) until they're exported or handed off. **Signing in
with Google** is for the site's owner: it keeps one library on every device, through Firebase (see
`docs/firebase-setup.md`).

## Stack

| | |
| --- | --- |
| UI | React 19, plain CSS with design tokens, [motion](https://motion.dev) for animation |
| Language | TypeScript 7 (strict) |
| Build | Vite 8; an offline service worker is generated at build time |
| State | zustand for the interface; the drawing engine keeps its own |
| Storage | IndexedDB through `idb` |
| Ink | `perfect-freehand` for stroke outlines |
| Between devices | PeerJS and WebRTC data channels; `qrcode-generator` and `jsqr` for the QR codes |
| Import | `pdfjs-dist` for PDF pages; tables (CSV, TSV, Markdown, `.xlsx`) are read by the app's own code |
| Tests | Vitest, with happy-dom and fake-indexeddb |
| Tooling | oxlint, Prettier |

### Outside services

Glassnote uses two outside services, and needs no keys for either.

- **PeerJS's free public broker** introduces two devices for handoff and live boards. It only passes connection
  details. The notes then travel directly between the devices over an encrypted WebRTC channel, and are sealed again
  with a key derived from the code. The broker never sees the key.
- **Google's Input Tools handwriting endpoint** reads each written word, but only when _Write as letters_ is switched
  on. If it can't be reached, the ink stays as ink.

## Getting started

You need Node 20.19+ or 22.12+ (what Vite 8 asks for).

```sh
npm install
npm run dev        # http://localhost:5173, also on the local network for a phone
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the dev server |
| `npm run build` | Typechecks, then builds into `dist/` |
| `npm run preview` | Serves the build |
| `npm test` | Runs the tests once |
| `npm run typecheck` | Runs `tsc --noEmit` |
| `npm run lint` | Runs oxlint |
| `npm run format` / `format:check` | Runs Prettier |
| `npm run check` | Runs typecheck, lint, format check and tests: everything a commit should pass |

`node scripts/make-letters.mjs` rebuilds the glyph tables for _Write as letters_ from the SVG fonts in
`src/engine/letters/fonts`. Run it only when those fonts change.

## How the code is organised

```text
src/
├── main.tsx               entry: styles and the app
├── app/                   the screens (library, note) and moving between them: history, back, handoff links
├── engine/                the drawing engine: framework-free TypeScript, no imports from the app
│   ├── engine.ts          Engine, the class the app creates, and its public types
│   ├── parts/             the Engine's code, one part per concern (see below)
│   ├── ink/ input/ letters/ render/ shapes/ table/ tools/   what the parts build on
│   └── test/harness.ts    drives the real engine in tests
├── components/ui/         building blocks: Button, Sheet, Modal, Row, Segmented, icons, …
├── features/              one folder per feature, each with an index.ts front door
│   ├── editor/            the note: canvas controls, toolbar, properties panel, menus, pages
│   ├── library/           notes and folders
│   ├── handoff/           codes, sealing, connecting; sending notes between devices
│   ├── live/              live boards, built on handoff's connection
│   ├── export/  import/   pictures, PDF and note files out; PDFs and tables in
│   ├── handwriting/       the person's own letters for Write as letters
│   ├── settings/          the person's settings
│   └── tutorial/          the tutorial cards
├── hooks/                 hooks shared across features (screen size, effects)
├── lib/                   app services: storage/ (IndexedDB, autosave, backup), thumbnails, status bar
├── constants/             palettes and page options
├── styles/                tokens.css, base.css, and index.css, which imports every stylesheet in cascade order
└── dev/                   developer tools, loaded from the browser console only
```

Each feature folder holds `components/`, `hooks/` where it has them, its logic files and its stylesheet. Other code
reaches a feature only through `@/features/<name>`.

### The engine

`Engine` is one class, split across `engine/parts/`. Each part is a class that extends the one before it:

`base` (every field) → `view` → `selecting` → `framing` → `typing` → `tables` → `pageNotes` → `zoomWriting` →
`writing` → `touch` → `input` → `api` → `Engine`

Internal members are `protected`, so the interface can only use the public API. When a part calls a member defined in
a later part, that member is declared `abstract` in `base`. The constructor is in `Engine`, at the end of the chain, so
every part's event handlers exist before the engine starts listening.

## Developer tools

- **Touch readout:** add `?debug` or `#debug` to the address, or switch it on in Settings. It shows pointer kind,
  pressure and samples per second.
- **Benchmark:** `(await import('/src/dev/bench.ts')).bench(window.__engine)` in the console of a dev build.
- **Style prints:** `src/dev/styleprint.ts` records every element's computed style and compares two runs. It's for
  checking that a refactor changed nothing visible. The file's header explains how to use it.

## Deploying

Pushes to `main` deploy on Vercel, and pull requests get preview builds. Handoff and live boards need a real address
(HTTPS), so test those on a preview. The build uses relative paths (`base: './'`), so `dist/` also works from any
folder of a static host.

## Copyright

© 2026 AlterDj. All rights reserved.

The code is public so it can be read. It is not open source: no licence is granted to copy, change, distribute or
reuse any part of it. Pull requests aren't accepted. To report a security problem, see [SECURITY.md](SECURITY.md).
