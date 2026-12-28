# Working on Glassnote

The README covers what the app is, the stack and the folder layout. This file holds the rules for changing the code.

## Every commit

- Run `npm run check` (typecheck, lint, format check, tests) and `npm run build`. Both must pass.
- Prettier settings: single quotes, semicolons, width 120, trailing commas. Run `npm run format` rather than formatting
  by hand.
- Lint is **oxlint**, not ESLint. typescript-eslint doesn't support TypeScript 7 (it needs TypeScript below 6.1).
  Its config is in `.oxlintrc.json`, and the React hooks rules are errors.
- Keep commits small and about one thing. A commit that only reformats goes in `.git-blame-ignore-revs`.
- A change people can notice gets a line in `src/features/whatsNew/changes.ts`, under the date it goes live, in
  plain words.

## Where code goes

- **A feature's code** lives in `src/features/<name>/`: `components/`, `hooks/`, its logic files, `<name>.css`, and
  `index.ts`.
- **The front door:** `index.ts` exports only what other features use. Inside a feature, imports are relative. From
  outside, import `@/features/<name>` only, never a deeper path.
- **Building blocks** go in `src/components/ui/` and are imported through `@/components/ui`. Icons
  (`@/components/ui/icons`), `motion` and `surface` are imported directly. Reuse a building block before writing a new
  one. The UI primitives don't import from features.
- **Shared hooks** go in `src/hooks/`, **app services** (storage, thumbnails) in `src/lib/`, **fixed lists** in
  `src/constants/` or a feature's own `constants.ts`.
- **Components** stay under about 150 lines. Move state and effects into a `use…` hook, and split the screen into parts.
  These are known exceptions, each doing one job:
  - `editor/components/Chrome.tsx`: wires the editor's parts together;
  - `components/ui/icons.tsx` and `tutorial/components/illustrations.tsx`: collections of small drawings;
  - `TableBar.tsx`, `Toolbar.tsx`, `ContextMenu.tsx` and `properties/StyleSections.tsx`.
- **When moving a hook or effect out of a component,** call the new hook exactly where the code used to be, so effects
  keep their order.

## The engine (`src/engine/`)

- **Its own world:** framework-free TypeScript. No React, nothing from `features/`, `lib/`, `app/` or `components/`.
  The interface talks to it only through `Engine`'s public methods, `getState()`, `subscribe()` and the `on…`
  listeners.
- **The class chain:** `Engine` is a chain of classes in `parts/`:
  `base → view → selecting → framing → typing → tables → pageNotes → zoomWriting → writing → touch → input → api → Engine`.
  - Put a new member in the part its concern belongs to.
  - Internal members are `protected`, never `public`.
  - If a part calls a member defined in a later part, declare that member `abstract` in `parts/base.ts`. tsc tells you
    when one is missing.
  - New fields go in `base.ts`.
  - The constructor and `destroy()` stay in `engine.ts`. A part's handler functions are class fields, and they only
    exist once the whole chain is built.
- **No file over about 800 lines.** If a part grows past that, split it into two parts in the chain.
- **Public types** live in `engineTypes.ts` and are re-exported from `engine.ts`. Import them from `@/engine/engine`.
- **Tests:** `engine.test.ts` drives the real engine through `test/harness.ts` (pens, fingers, a mouse, on a canvas
  that draws nothing). Add a test there for any change to how the engine behaves.

## Styling

- **Colours, glass and radii** come from `src/styles/tokens.css`. Add a token rather than writing a raw value
  in a stylesheet. The ink and paper palettes are data, kept in `src/constants/palettes.ts` and the engine.
- **The cascade order is fixed:** `src/styles/index.css` imports every stylesheet in an order that matters. Rules used
  across features (glass, notices, toasts, phone and left-handed layouts) belong in `base.css`.
- **Theme:** the app follows the system's light or dark mode. There is no theme switch. Dark surfaces use
  `.surface-dark`.

## Naming and comments

- **Files:**
  - `PascalCase.tsx` for a file whose main export is one component.
  - `camelCase.ts` for logic, and `useThing.ts` for a hook.
  - A lowercase `.tsx` (`icons.tsx`, `rows.tsx`, `options.tsx`) holds a collection of small components.
- **Folders** are camelCase.
- **Comments say why, in plain sentences.** British spelling, matching the interface: colour, favourites, organise.
  Keep the existing comments when moving code.

## What needs the owner's approval

- Any visible change: layout, copy, flow, animation. A refactor must look and behave exactly the same.
- Deleting or merging anything whose purpose is unclear: ask, and list what would go.
- **Stylus, touch, palm handling and pen feel** can only be judged on the owner's devices (an Android phone and a
  Windows tablet). After changes to input or drawing, ask for a check on the branch's Vercel preview. Don't claim they
  work.
- Writing sounds and vibration were removed on purpose. Don't add them back.

## Checking a refactor changed nothing

`src/dev/styleprint.ts` records every element's computed style for a screen and compares two runs (see its header):

1. Take the "before" prints on the old commit and the "after" prints on the new one, on the same screens. Test
   desktop, phone size and left-handed.
2. Run it with the browser window in front. A hidden page throttles its timers, and screens get printed half-drawn.
3. Differences that are only an animation caught mid-way (a transform or clip still settling, a hover fade, a
   thumbnail not drawn yet) are timing, not changes. Confirm by waiting and printing again.
