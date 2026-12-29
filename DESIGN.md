# Design contract

Every altterisk.cc game site follows this contract. It ships in the package, so a site reads it at
`node_modules/@altterisk/game-hub/DESIGN.md`, and `hub-design-check` enforces the rules that a script can test.

**The rule behind all the others:** if a second site could use it, it belongs in game-hub. A site keeps only its own
data, routes, copy and the few styles that are about its game.

## Adopting it

1. Add the config and the script to the site's `package.json`:

   ```json
   "scripts": { "lint:design": "node node_modules/@altterisk/game-hub/scripts/check-design.mjs" },
   "hubDesign": { "prefix": "mad", "css": ["styles"], "src": ["components", "pages", "lib"] }
   ```

   | key | meaning |
   |---|---|
   | `prefix` | the site's class and token prefix (`mad`, `oshiro`, `taimanin`, …) |
   | `css` | folders holding the site's stylesheets |
   | `src` | folders holding the site's code |

2. Run `npm run lint:design` in CI, next to the type check.
3. If the site already breaks rules, record them once with `npm run lint:design -- --write-baseline`.
   `hub-design-baseline.json` counts violations per file and rule. The check fails when any count rises, and says when
   one has dropped so the baseline can be rewritten smaller. A baseline only shrinks.
4. Point the site's agent notes (`CLAUDE.md`, `AGENTS.md`) at this file.

Flags override the config for a one-off run: `--prefix=x --css=a,b --src=c`.

## Tokens

Use tokens for every chrome colour, radius, font and layer. Defined in `styles/hub.css` (CSS variables) and
`src/tokens.ts` (the same values for JS); the UI kit's theme names (`gray.500`, `accent.300`, `whiteAlpha.200`) map onto
them.

| group | tokens |
|---|---|
| surfaces | `--hub-bg`, `--hub-surface`, `--hub-surface-raised`, `--hub-surface-hover` |
| lines | `--hub-border`, `--hub-border-strong` |
| text | `--hub-text`, `--hub-text-muted`, `--hub-text-subtle` |
| status | `--hub-success`, `--hub-warning`, `--hub-danger`, `--hub-info` |
| accent | `--hub-accent` (per `[data-game]`), `--hub-accent-soft`, `--hub-accent-line`; kit `accent.50`–`accent.900` |
| type | `--hub-font`, `--hub-font-mono`, `--hub-font-display` (titles; per game from `fonts.css`) |
| shape | `--hub-radius-sm` 6px, `--hub-radius-md` 10px, `--hub-radius-lg` 14px, `--hub-radius-xl` 18px |
| depth | `--hub-shadow-panel`, `--hub-shadow-popover` |
| layout | `--hub-bar-height` 56px, `--hub-max-width` 90rem, `--hub-gutter` 24px (16px at 640px and below) |
| layers | `--hub-z-sticky` 1000, `--hub-z-dropdown` 1050, `--hub-z-skip` 1100, `--hub-z-overlay` 1300, `--hub-z-theater` 1400, `--hub-z-popover` 1500 |

- Dark theme only. There is no light mode to design for.
- Mix shades from tokens: `color-mix(in srgb, var(--hub-accent) 8%, transparent)`.
- A colour the hub has no token for is a site token, defined once (`:root { --mad-glow-blue: rgba(…); }`) and used by
  name.
- **Game data colours are exempt**: rarity and grade colours, elements, chart series. Keep them as named constants
  beside the data, never inline in chrome.
- Layers: anything inside a component stays at `z-index` 10 or below. A page-level layer uses a `--hub-z-*` token, so a
  site's theatre view, a kit modal and a popover open from it stack the same way on every site.

## Layout

- The shell is `SiteShell` (or `HubBar` + `HubFooter`) with `data-game="<id>"` on `<html>`. Content sits in
  `.hub-shell__content`, capped at `--hub-max-width`.
- **Mobile first.** Every page works at 360px wide with no horizontal page scroll:
  - toolbars and chip rows wrap (`Flex wrap="wrap"`, `Wrap`);
  - wide tables and grids scroll inside `<Box overflowX="auto">` with a `minW` on the content, or use `.hub-table--stack`;
  - side-by-side layouts stack below `lg`, as `ViewerShell` does.
- Breakpoints are the kit's: `sm` 30em, `md` 48em, `lg` 62em, `xl` 80em, `2xl` 96em. The bar collapses to its menu
  below 768px. A site media query uses one of these, not a new width.
- Touch targets on phones are at least 44px tall (the bar's rows are).

## Components

- Components come from `@altterisk/game-hub/ui` (no runtime styling engine).
- Page parts come from the root export: `PageHeader`, `Breadcrumbs`, `Panel`, `UrlTabs`, `ListToolbar`, `FilterPanel`,
  `EntityTile`, `StageCard`, `RewardGrid`, `LoadState`, `EmptyState`, `Lightbox`, `BackupPanel`, `StoryLines`,
  `VoiceLineList`, the scene player parts.
- Unit lists use `UnitTile` in a `UnitGrid` at the site's density (`row`, `portrait` or `icon`); a paged list shows
  `Pager` above and below. Unit pages open with `Breadcrumbs` + `PageHeader`; a facts side card is `InfoBox`, placed
  after the header on phones. A filter with 100+ options is a `ChipSearch`. Details: `notes/unit-pages.md`.
- The home page is `HomeHero`, then "Now running", "New" and "Browse" blocks under `SectionHead`, with every section in
  `SectionTiles`. Every hero and card shows the game's own art: a cutscene first, else the game's key art (event
  banner, stage map), else a unit. Never an empty card or a UI icon as the only picture, never the same picture twice.
  Pictures on the home page are safe for work and come from an allowlist the owner has checked.
- **Sections live in the sidebar, never in the top bar.** The shell gets `menu` (every page, grouped, each with an
  `icon`) and `sidebar`. From 768px the rail is always there, only collapsed or expanded: it starts collapsed below
  1280px, and the reader's own choice then holds at every width. Phones open the same groups from the menu button.
  A site passes no `nav`, has no CSS for `.hub-bar__nav` or for a second bar row, and lays pages out for a window
  that is 64px (collapsed) or 232px (expanded) narrower.
- **The list comes first.** On a list page the first units are on the first screen at 1280px and 390px. A filter
  panel keeps its two or three most used rows open and passes the rest as `FilterPanel more` (one "More filters"
  button that names them and opens itself when a filter inside is set). On phones the panel starts closed
  (`phoneOnly`).
- **Unit tiles show the art.** A tile's rank shows as `tier` (frame and glow; colours are data constants beside the
  site's rarity names) only where the art does not already show it. Art with the game's own frame passes a tier with
  no `frame` or no tier at all. `textOnArt` (portrait) puts the name and one `meta` row on the art; everything else on
  the face is at most one small control in a top corner. Details that leave the face go to `hint`, the hover card and
  the unit page, never nowhere.
- A tier list is `TierBoard` over `TierRow[]` (`moveTierItem` and the row helpers keep it consistent, `sanitizeTierRows` on
  load and import): drag works with a mouse at once and on touch after a short press, and tapping a unit then a tier
  does the same for phones and keyboards. The site supplies the pool (already filtered), each unit's picture and name,
  and saves the rows; `tierListImage` draws the PNG. `showNames` (and `names` on the image) prints the names under the pictures. Tier names take `**bold**`, `*italic*`, `__underline__` and `~~strike~~` (the B I U S buttons write them); a name
  keeps its box width and drops to a smaller size before a word may break.
- **One Settings panel.** Site-wide choices (language, game text, spoilers, server, translation, sync) are sections of
  `SiteShell settings`, not controls in the bar's `actions`. The hub adds Motion and, with `sound`, the volume sliders;
  players read `useVolume('voice' | 'music')` and `useReducedMotion()`.
- **Settings built-ins.** The hub adds High contrast to every panel; a site whose tiles or headers show ids passes
  `ids` for the Internal IDs switch, and its own id elements carry `hub-id` so the switch hides them too. `version`
  shows at the panel foot and goes with feedback. Prerendered sites inline `settingsInitScript`.
- **Game feel.** Titles use the game's display font (`SiteShell displayFont` + `fonts.css`), never in body text, tables or
  controls. `ambience` lays the game's art, blurred, under the top of the page; it is a site-checked safe-for-work
  picture, and it stays off in print and with High contrast.
- A page that reads a script (story, scene, transcript) offers `ReadingSizeControl` and sizes its lines from
  `useReadingSize`, so the text grows without zooming the layout. The size is one saved choice for the whole site.
- A unit released lately or not out yet shows `UnitTile flag` (`new` within 14 days by `releasedWithin`, `upcoming`);
  a running event shows `TimeLeft`.
- **Feedback** goes through `settings.feedback` (`FeedbackDialog`); the endpoint comes from the build environment, and
  with none the button does not show. Limits are in `FEEDBACK_LIMITS`, mirrored by the endpoint.
- A unit page reached from a list shows `UnitNeighbors` (previous, next, back to the same filtered list and scroll);
  the list calls `useListContext` with the ids it shows. `buttons={false}` keeps only the way back and the place in the
  list (the ← → keys still move); `swipe` adds a sideways swipe on touch screens, which a site with no buttons passes.
- The updates page has one name on every site ("What's new"), and its menu item carries `badge` from
  `seenStore.useUnseenCount`. A long sidebar folds its Tools group (`HubMenuGroup fold`).
- **Languages live in the address.** The default language has no prefix, every other one does (`/ja/units/1`):
  `splitLanguagePath`, `languagePath`, `languageBase` for the router basename, `LinkBase` so game-hub's plain links
  get the same prefix. Order: address → saved choice → the browser's languages → default; `languageInitScript` in
  `<head>` applies it before the first paint and never redirects crawlers. Each page carries `languageAlternates`
  (hreflang). `LanguageSuggest` offers the browser's language once; the IP country never picks a language.
- A missing prop or a generic component is added to game-hub and released, then used. It is not built in the site.
- Text reaches hub components through props or `labels`; hub components carry no site copy.

## Canvas viewers

Every Spine/Pixi viewer (skin, chibi, gacha, event art, story) is built from the same parts.

| need | use |
|---|---|
| Pixi app on a host element | `createPixiApp` (`/spine`) |
| rig from an archive | `loadSkeletonData` (atlas pages + skeleton), `loadSpineAtlas`, `readSkeletonFile`, `loadTexture` |
| clipping that survives an animation clearing its clip | `guardClippingSlot` |
| play a clip and wait | `playOnce` |
| art bounds, ignoring hit boxes | `attachmentBounds` |
| native-resolution stills | `attachmentScales`, `percentileScale`, `renderStageCanvas`, `renderRegion`, `tightCrop` |
| pan, zoom, pinch | `attachPanZoom` |
| stage box with spinner and error | `CanvasStage` (`/viewer`) |
| stage beside a control panel, theatre mode | `ViewerShell` (`/viewer`) |
| control panel rows | `ControlSection`, `ControlRow`, `SegmentedControl`, `ToggleRow`, `ActionButton`, `OverlaySelect`, `LayerPanel` |
| record and save (WebM, animated WebP, APNG, GIF, PNG, WebP) | `useCanvasCapture` + `ExportControls` (`/capture`) |
| encoders | `encodeAnimation`, `startLiveCapture`, `steppedClock`, `stillBlob` (`/capture`) |
| download a file | `saveBlob` (`/persist`), `downloadCanvas` (`/spine`) |

- `/capture` needs `gifenc` installed in the site.
- The site passes its own `pixi.js` and `@esotericsoftware/spine-pixi-v8` modules in, so only one copy ever loads.
- A viewer keeps only its game logic: what to play, when, how the camera moves.

## CSS

- Site classes and keyframes start with the site prefix (`.mad-banner-row`, `@keyframes mad-prerender-show`).
- A site may override a `hub-*` or `ui-*` class only to fit its own content. A fix every site needs goes into
  game-hub.
- No literal colour outside a `--<prefix>-*` token definition, and no page-level `z-index` literal (see Tokens).
- Kit `sx` takes flat style props only. Nested selectors, pseudo-classes and media queries go in the site stylesheet
  under a prefixed class.

## Accessibility

- One `h1` per page state.
- Icon-only controls carry an `aria-label`; a `Select` without a visible label carries one too.
- Focus stays visible; dialogs trap focus and return it (the kit's `Modal` does).
- Motion respects `prefers-reduced-motion` where the hub's own CSS does.

## Enforced rules

`hub-design-check` reports `file:line  rule  fix`. The site's `css` folders get the `css-*` rules; its `src` folders get
the rest.

| rule | fails on | use instead |
|---|---|---|
| `css-color` | a hex, `rgb()`, `hsl()` or named colour in a declaration that is not a custom property | `var(--hub-*)` or a site token |
| `css-z-index` | a `z-index` above 10 | `var(--hub-z-*)` |
| `css-prefix` | a class or keyframes name without the site prefix that is not a `hub-`, `ui-`, `r-` or `is-` class | rename with the prefix |
| `spine-atlas` | `new TextureAtlas(`, `SpineTexture.from(` | `loadSpineAtlas`, `loadSkeletonData` |
| `spine-skeleton` | `new SkeletonBinary(`, `new SkeletonJson(` | `readSkeletonFile`, `loadSkeletonData` |
| `clipping-guard` | touching `currentClippingSlot` | `guardClippingSlot` |
| `archive-texture` | `Assets.load({ src: urlFor(` | `loadTexture` |
| `pixi-app` | `new Application(` | `createPixiApp` |
| `media-recorder` | `new MediaRecorder(` | `startCanvasVideo`, `useCanvasCapture` |
| `gif-encoder` | importing `gifenc` | `encodeAnimation` |
| `blob-download` | assigning `.download` | `saveBlob`, `downloadCanvas` |
| `z-index` | a `zIndex` style prop above 10 (Pixi's `container.zIndex` is not checked) | `'var(--hub-z-*)'` |

**Exceptions.** A line that must break a rule carries `design-allow <rule>` in a comment on that line or the line above,
with the reason. Use it for a real constraint, not to silence the check.

## Changing the contract

The contract changes in game-hub, in the same release as the code it describes. A new rule ships with the hub
component or token that replaces what it bans, and sites bump their pin when they adopt it.
