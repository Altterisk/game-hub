# game-hub

Shared shell for the altterisk.cc game sites: top bar with game switcher, footer,
design tokens, a Chakra theme and plain-CSS component classes, plus the hub landing
page at `hub.altterisk.cc`.

Each game site stays in its own repo with its own build, data and deploy. They only
share this package, pinned to a tag, so updating one site never forces a rebuild of
another.

| Site | Repo | URL | Accent |
|---|---|---|---|
| Aigis Database | Altterisk/Aigis-Enemy | aigis.altterisk.cc | `#7aa2f7` |
| LOMapR | anyabot/LOMapR | lo.altterisk.cc | `#f2727f` |
| MAD Viewer | anyabot/MAD-Viewer | mad.altterisk.cc | `#f6c445` |
| Taimanin RPGX Database | anyabot/Taimanin-RPGX-Database | taimanin.altterisk.cc | `#e879f9` |
| Oshiro Database | anyabot/Oshiro-Database | oshiro.altterisk.cc | `#34d399` |

## What's in it

| Import | Use |
|---|---|
| `@altterisk/game-hub` | `HubBar`, `HubFooter`, `GameMark`, `GameIcon`, `GAMES`, `tokens`, `accentScale`, and the list components below |
| `@altterisk/game-hub/chakra` | `hubChakraTheme(game)` → pass to Chakra v2 `extendTheme` |
| `@altterisk/game-hub/hub.css` | Tokens as CSS variables, bar, switcher, footer. **Every site imports this.** |
| `@altterisk/game-hub/fonts.css` | Display fonts for titles, one per game (Latin only, SIL OFL, licences beside the files). Import it with `SiteShell displayFont`. |
| `@altterisk/game-hub/base.css` | Global element defaults (plain-CSS sites only) |
| `@altterisk/game-hub/components.css` | `.hub-panel`, `.hub-btn`, `.hub-input`, `.hub-table`, `.hub-tabs`, `.hub-badge`, `.hub-chip`, `.hub-pager`… Only `hub-*` classes and no element resets, so Chakra sites can import it too (needed for the list components). |
| `@altterisk/game-hub/codec` | Binary share/restore codes (see below) |
| `@altterisk/game-hub/data` | JSON loader and URL helpers |
| `@altterisk/game-hub/persist` | Versioned localStorage, plan-file export/import, one-time notices |
| `@altterisk/game-hub/filters` | Tri-state filters, text search, URL-backed list state |
| `@altterisk/game-hub/archive` | `.tar.br` asset archives (needs `brotli-dec-wasm` in the site) |
| `@altterisk/game-hub/meta`, `/meta/dom`, `/meta/next`, `/build`, `/time`, `/audio`, `/text` | SEO head tags and build files, event phases, one-at-a-time audio, game-text markup (see "Framework modules") |
| `@altterisk/game-hub/ui`, `/ui.css`, `/ui-reset.css` | Chakra-compatible components and style props without Chakra (see "UI kit") |
| `@altterisk/game-hub/spine` | Pixi/Spine viewer primitives (the site passes its own `pixi.js` and `spine-pixi-v8`) |
| `@altterisk/game-hub/viewer` | Viewer chrome on `/ui`: labelled control panel pieces, layer panel, `ViewerShell`, `CanvasStage` |
| `@altterisk/game-hub/capture` | Canvas record/save: `useCanvasCapture`, `ExportControls`, animated WebP/APNG/GIF encoders (needs `gifenc` in the site) |

**Design contract:** [`DESIGN.md`](DESIGN.md) (shipped in the package). Sites enforce it with
`node node_modules/@altterisk/game-hub/scripts/check-design.mjs` and a `hubDesign` block in `package.json`.

Put `data-game="<id>"` on `<html>` so the whole page picks up the game's accent.

## Install in a site

```sh
npm install github:Altterisk/game-hub#v0.4.0
```

`prepare` builds `dist/` on install. Bump the tag in a site's `package.json` when
that site wants the newer shell; other sites keep their pinned version.

## Shared building blocks (v0.2.0, `/viewer` since v0.3.0, page parts since v0.4.0)

Lifted from code the three sites had each written or copied separately. Each site's
own formats, URLs and storage keys stay site-side; these are the mechanics.

### `/codec`

- `ByteWriter` / `ByteReader`: `byte`, `raw`, `varint` (LEB128), `text` (length-prefixed UTF-8),
  `id` (1-based index into an append-only id table, 0 + inline text otherwise), `idList`
  (count + deltas of sorted unique ids), `compactIdList` (mode 0 delta list or mode 1 bitset,
  whichever is shorter). `ByteReader(bytes, label)` errors read `"<label>: ended early"` etc.
- `base64url.encode/decode` (decode also takes standard base64), `fnv1a32`, `withChecksum` /
  `verifyChecksum` (4-byte little-endian FNV-1a trailer), `bitsetFromIds` / `idsFromBitset`.
- `deflateRaw` / `inflateRaw` and `packJson` / `unpackJson` (JSON → deflate-raw → base64url).
- Byte-for-byte compatible with Aigis `AIGC3.` codes, LOMapR `4.` team codes and Aigis DPS
  `?z=` links (golden tests in `test/codec.test.ts`).

### `/data`

- `createJsonLoader({ urls: name => string[], retry = 1, retryOn })` → `{ load, peek, forget }`.
  Concurrent loads share one request; successes are cached; failures are evicted so the next
  call refetches. Candidate URLs are tried in order (region → global, local → CDN). Network
  errors and 408/429/5xx get `retry` extra passes; pass `retryOn: () => true` to retry every
  status.
- `useJson(loader, name | null)` → `{ data, loading, error }`; fetches only in effects.
- `bucketFor(id, bounds)` + `parseBounds(csv)` (inclusive upper bounds), `jsdelivrBase(...)`,
  `trimSlash`.

### `/persist`

- `createPersisted({ key, version, empty, sanitize, migrate?, legacyKeys? })` →
  `{ load, save, clear, toRecord, fromRecord }`. Stored as `{"__v": version, "data": ...}`;
  anything without that envelope (data written before adoption) is version 0 and goes through
  `migrate(raw, 0, sourceKey)`. Stored text that is not JSON (a bare `kr`, a raw share code)
  arrives as that string. Every read is sanitised; failures return `empty()`.
- `fileText` / `exportFile` / `parseFile` / `readFile`: `{ format, version, ...fields }` JSON
  files (MAD's plan-file shape), refusing other formats and newer versions.
- `createSeenStore(key)` → `{ restore, isFresh, markSeen, reset, useShouldShow }` for
  once-per-release notices; nothing shows before `restore()` runs after mount.

### `/filters`

- `FilterMode` (`0 | 1 | -1`), `nextFilterMode`, `filterValueAllowed` (LOMapR semantics).
- `textMatch(query, fields)`: every token in some field, NFKC + case-insensitive.
- `listState(adapter)` / `useListState(adapter)`: text, CSV lists and tri-state modes
  (`"a,-b"`) in URL params; any filter change resets `page`. Adapters:
  `searchParamsAdapter(...useSearchParams())` (react-router) and `nextRouterAdapter(useRouter())`
  (Next pages router, shallow replace). The Next adapter reads the live `location.search` (the
  `useRouter()` snapshot lags a render) and builds a second change on one whose `replace` has
  not landed yet. `paginate`, `pageCount`.

### Components (root export, styled by `components.css`)

`SearchBox`, `FilterRow`, `FilterChip` (`active` or tri-state `mode`), `CheckboxGroup`,
`Pager` (1-based, translatable `labels`), `CardGrid`, `FallbackImage` (`srcs` tried in order,
then a placeholder), `CopyButton` / `ShareButton` (value may be async), `copyText`.

Effect-index pieces (a page that lists who has an effect):

- `FilterChip` `count` prop: a muted number after the label (`.hub-chip__count`). An inactive
  chip with a count of 0 gets `.hub-chip--empty` (dimmed).
- `SegmentedButtons({ options, selected, onToggle, label })`: joined buttons (`.hub-seg`,
  `.hub-seg__btn`, `aria-pressed`). `selected` is an array for a multi-toggle group or one
  string for a switch.
- `.hub-toolbar--panel`: a `.hub-toolbar` boxed as a panel. Wrap the search box or a count in
  `.hub-toolbar__end` to push it to the right edge.
- `GroupCard({ title, count, meta, note })`: `.hub-group-card` with a head (title, accent count
  badge, meta on the right), an optional note line (colour: `--hub-group-note-color`, default
  the accent) and a body. Lay cards out with `.hub-group-grid` (two-up at desktop width, one-up
  on phones) or `.hub-group-grid--wide` (always one-up).
- `.hub-table--stack`: opt-in phone layout for any table. Under 600px each row becomes a card
  and each `td` shows its column name from `data-label` (one line, cut with an ellipsis past 80px). A cell's
  own inline padding overrides the label gutter, so put cell padding in a class. Works without `.hub-table`.

### Page parts (v0.4.0, root export, styled by `components.css`)

Shared layout pieces for pages every site has (stage hub and detail, unit detail, entity
lists, collections). Plain React, so plain-CSS and Chakra sites both use them; all text comes
in through props or `labels`. Anything that renders a link takes `renderLink` (default
`plainLink`, a plain `<a>`), e.g. `({ href, ...p }) => <Link to={href} {...p} />` or
`({ href, ...p }) => <NextLink href={href} {...p} />`. Full comparison and adoption plan:
`D:\Project\Web\PAGE_TEMPLATES_PLAN.md` (outside this repo).

- Page skeleton: `Breadcrumbs({ items })` (last item is the current page),
  `PageHeader({ art, title, subtitle, id, badges, meta, actions, level })`,
  `MetaChips` / `MetaChip({ label, value, icon, href })`, `Panel({ title, note, actions, level })`,
  `StatRows({ rows, columns })` / `StatRow` (a `<dl>`), `EmptyState`, `LoadState({ loading, error,
  retry })`.
- Tabs: `UrlTabs({ tabs, active, onChange, label, idBase })` (WAI-ARIA tabs, arrow/Home/End keys,
  `hidden` tabs dropped, optional `count`) + `TabPanel`. `tabParam(adapter, tabs, key = 'tab')`
  returns `[active, setActive]` backed by the URL through the `/filters` adapters; the first
  visible tab is the default and keeps the URL clean, and switching tabs never resets `page`.
- Lists: `ListToolbar({ search, count, actions, activeFilters, onClearFilters })`,
  `FilterPanel({ open, onToggle, activeCount, phoneOnly })` (collapsible; with `phoneOnly`, always
  open from 768px), `EntityTile({ href, icon, title, subtitle, badges })`. `/filters` adds
  `useUrlText(list, ready, key, delayMs = 300)` for a search box that hydrates from the URL once and then leads; the URL write waits until typing pauses.
- Stage pages: `BannerCard({ href, art, title, badge, window, count, highlight })`,
  `IconPreview({ label, count, max })` (capped icon row with "+N"),
  `StageCard({ href, title, id, meta, previews })`, `RewardGrid({ items })` (`amount`, `chance`
  0..1 shown via `formatChance`, optional `href`/`note`), `WaveNav({ count, index, onChange })`.
- Detail and collection: `LevelControl({ value, min, max, step, onChange, label, marks })` (slider +
  number box, clamps), `ProgressBar({ value, max, label })`, `Modal`, `Lightbox({ items, index,
  onIndex, onClose })`, `BackupPanel({ code, onImportCode, onExportFile, onImportFile })` (import
  handlers return an error message or nothing), `ReleaseList` / `ChangelogDialog` (pair with
  `createSeenStore(...).useShouldShow('changelog:' + latest.date)`).

### Unit lists and unit pages (v0.10.0, root export, styled by `components.css`)

- `UnitTile({ density, href, art, title, subtitle, id, start, end, corner, badges, owned, accent, active, renderLink })`:
  one unit card at three densities, `row` (icon + text, for long catalogues), `portrait` (art first) and `icon`
  (square art + caption). `start` / `end` / `corner` overlay the art; `accent` sets the hover border. Lay tiles out
  with `UnitGrid({ density })`. `flag={{ kind: 'new' | 'upcoming', label, title }}` puts a small tag beside the title
  (never on the art, so it hides none of it); `releasedWithin(date, now, days = 14)` (`/time`) decides "new".
- `InfoBox({ art, artHeight, variants, rows, accent, children })`: a unit page's side card (art, variant switch,
  label/value `<dl>`, footer).
- `ChipSearch({ options, selected, onToggle, placeholder, limit })`: a filter row for 100+ options; chosen chips first,
  then the top matches of its search box.
- `ListToolbar` `sort`: a sort control after the count. Under 640px the search takes its own row.
- Which site uses which density, and the per-site plan: [`notes/unit-pages.md`](notes/unit-pages.md).

### Home pages (v0.11.0, root export, styled by `components.css`)

One home page for every site: hero, "Now running", "New", then every section as a card with a picture. Order, picture
rules and the per-site plan: `D:\Project\Web\LANDING_STYLE_PLAN.md` (outside this repo).

- `HomeHero({ scene, chara, eyebrow, title, sub, links, linksLabel, renderLink })`: the game's art behind the site
  name (the page's one `h1`) and up to ~7 quick links (`.hub-glass-chip`). `scene: { src, pos, soft }` is a cutscene
  still or a background (`soft` blurs a source under ~900px wide); `chara: { src, alt }` stands a unit on the right
  when the scene is only a background. On phones the unit steps back behind the text.
- `SectionHead({ title, note, more, level })`: a block's small label, a one-line note and an "all ›" link.
- `SectionTiles({ items })`: `items: { href, title, desc, count, art: { src, fit, pos } }[]`. **`art` is required**,
  so a card without a picture does not type-check. `fit: 'contain'` for logos and sprites, `pos: 'center 15%'` keeps a
  standing unit's face in frame.
- Every `src` takes one URL or a list tried in order; end the list with a file the site ships so a picture never
  ends blank. A failed `chara` drops only that layer.
- The same classes work without the components: `.hub-hero` (`__art`, `__chara`, `__body`, `__eyebrow`, `__title`,
  `__sub`, `__links`, `--soft`, `--chara`), `.hub-glass-chip`, `.hub-section-head` (`__note`, `__more`), `.hub-art-grid`
  / `.hub-art-tile` (`__art`, `__title`, `__desc`, `__count`, `--contain`, `--hub-art-pos`), `.hub-art-card` (`__art`).
- Live example: the demo page, "Page parts" → "Home page".

### Search queries (v0.12.0, root export)

A Scryfall-style query language for list pages; the site supplies the fields.

- Syntax: space = and, `or`, `-term` / `-(group)` = not, brackets, `"quoted values"`, and `field` + operator +
  value with `:` `=` `!=` `>` `>=` `<` `<=` (`r:black`, `year>=2026`). A value may carry a second comparison
  (`buff:atk>=20`, `buff:"crit rate">30`); `splitQueryComparison` takes it apart. A bare word goes to `text`.
- `compileQuery(src, { fields, text, messages })` returns `{ test, errors, label, fields }`. Each field is
  `(op, value) => ({ test, label }) | "error message"`, so it reads the value once. A term a field cannot read, or an
  unknown field, is reported in `errors` and left out, so it neither hides nor keeps anything. `label` is the query
  as the fields read it ("rarity black and not year 2026") for a "searching for" line; `fields` lists the fields
  used (load a field's data only when it is used). `messages` overrides the error and and/or/not wording
  (`QUERY_MESSAGES` is the English default).
- `parseQuery(src)` gives the tree alone. Helpers: `queryCompare(op, a, b)`, `queryCompareText` (dates as
  YYYY-MM-DD), `isQueryEquality(op)`, `QUERY_OP_LABEL` ("≥ " etc. for labels).
- Quick search (`SiteShell` `search`, v0.12.1): `suggest(text) => SearchEntry[] | Promise<SearchEntry[]>` adds
  entries for the typed text above the name matches, e.g. the units a query matches when
  `compileQuery(text).fields` is not empty. A promise (v0.12.2) shows the loading label until it settles, so the site
  can load a query's data first; a stale answer for older text is dropped.
- Field helpers (v0.13.0), so a site writes only its game's fields: `queryOptionField(label, options, get)` (named
  values: `field:value` exact, else start, else part; `field=value` exact only; `!=` leaves out; `options` are
  `{ value, label, names }`, `queryOptions(strings)` for plain lists), `queryNumberField(label, get)`,
  `queryDateField(label, get, { year })` (YYYY-MM-DD compared on as much as is typed), `queryTextField(label, hay)`,
  `queryFlagField({ key: { label, test } }, aliases)` for `is:`. Also `pickQueryOptions`, `queryNorm`, `quoteQueryValue`.
  Handlers get the spec's messages as a third argument; `QUERY_MESSAGES_JA` is the Japanese set. `spec.aliases`
  (`{ rarity: "r" }`) adds other spellings; `fields` then holds both names.
- `querySuggest(text, { items, compile, load, include, sort, limit, list, entry })` is the whole quick-search answer:
  nothing for plain words, else the list entry (errors under it) and the first `limit` matches, after `load` fetched
  what the query's fields need.
- `QueryStatus({ query, loading, labels })` shows "Searching for: …", each error with "(ignored)" and a loading line;
  `QuerySyntax({ rows, examples, onPick, labels })` a collapsed syntax table and example buttons; `QueryCode` one
  query as an accent code chip (a button with `onPick`). Classes: `.hub-query-status`, `.hub-query-syntax`, `.hub-query-code`.

### `/archive`

`loadArchive(name, urlsFor, { decompress?, fetch? })` tries each URL, untars, caches per name
and evicts failures. `untar` reads USTAR including PAX names and the prefix field. `urlFor`,
`revokeArchiveUrls`, `readText`, `readBytes`, `cacheArchive` (for site-specific loaders such as
loose files), `loadBrotli` (lazy `brotli-dec-wasm`; an optional peer dependency).

### `/spine`

Pass the site's `pixi.js` and `@esotericsoftware/spine-pixi-v8` modules in.
`loadTexture` (an image over the GPU's texture size limit is shrunk to fit), `loadSpineAtlas({ PIXI, spine, name, files, atlasName, overrides })`,
`readSkeletonJson` / `readSkeletonBinary` / `readSkeletonFile` (scale applied at parse; since v0.10.1 Spine 4.1 and 4.2
skeletons both load, detected from the file's version: a 4.1 binary is read into the 4.2 runtime's own classes and
4.1 JSON gets its bone `transform` key renamed to `inherit`; `binarySkeletonVersion`, `isSpine41`,
`readSkeletonBinary41`, `upgradeSkeletonJson41` are exported too),
`createPixiApp({ PIXI, host, cancelled })` (autoDensity, host ResizeObserver, returns null if
cancelled mid-init), `attachPanZoom(canvas, root, { claimDrag, zoomEnabled, panEnabled,
onTransform })`, `zoomAt`, `mappedSourcePixelScale`, `attachmentScales`, `percentileScale`,
`loadSkeletonData({ PIXI, spine, name, files, atlas, skeleton, scale, overrides })` (atlas pages, then the
skeleton; the site builds its own `Spine` from the data), `guardClippingSlot(spineObject)` (no clip carries into the
next frame or past a cleared clip attachment), `playOnce(spineObject, track, name)` (resolves on complete or
interrupt), `attachmentBounds(spineObject, spine)` (region and mesh attachments only, ignoring bounding boxes),
`renderRegion({ PIXI, app, region, scale, width, height })` (transparent, exact size),
`fixNoScaleYDown(spine)` (applied by `loadSkeletonData`: under spine-pixi's `Skeleton.yDown` a `noScale` or `onlyTranslation` (v0.13.1) bone's applied transform is decomposed in y-up space, so one-bone IK and other constraints rebuild it as spine-unity does),
`renderStageCanvas` / `tightCrop` / `downloadCanvas` / `saveStagePng` (`oversize: 'clamp' |
'refuse'`), `canRecordCanvas` / `startCanvasVideo` (audio tracks passed in), `fixBlendAlpha`.

### `/viewer`

Components for a viewer's control panel, built on `/ui` (no Chakra) since v0.6.0. Colours use `accent.*`; all text comes in through props.

- `ViewerShell({ stage, panel, height, theater, onTheaterChange, labels })`: stage beside a
  scrolling panel on `lg`+, stacked on phones; theatre mode fills the window with the stage
  (z-index 1400, Escape or the on-stage button leaves it).
- `ControlSection` (renders nothing without rows), `ControlRow`, `SegmentedControl` (icon or
  image per option), `ToggleRow` (spelled-out on/off, `labels`), `ActionButton`,
  `OverlaySelect` (portalled, grouped options), `LayerPanel` (grouped slots, filter, group
  hide/show, `labels`), `ViewerIcon` + `ViewerIconName`.
- `CanvasStage({ hostRef, ready, error, ...boxProps })` (v0.10.0): the box a Pixi canvas mounts into
  (`.hub-canvas-host`, canvas as a block), a spinner until `ready`, `error` in its place, children above the canvas.

### `/capture` (v0.10.0)

Needs `gifenc` in the site (an optional peer dependency).

- Formats: `VIDEO_FORMATS` (WebM, animated WebP, APNG, GIF), `STILL_FORMATS` (PNG, WebP), `ANIM_FPS`,
  `ANIM_MAX_DIM`, `ANIM_EXT`, `RECORD_MAX_DIM` (2160, the long-edge cap for recorded frames).
- `encodeAnimation({ format, count, width, height, frame, progress, cancelled, delays })`,
  `startLiveCapture({ app, format, resolution, onLimit, progress })` (snapshots after each render, real-clock frame
  times, `LIVE_MAX_SECONDS` cap), `steppedClock(tickers)` (fixed-step Pixi tickers for one-loop exports), `stillBlob`,
  `canvasBlob`, `frameDelays`, `muxAnimatedWebp`, `muxApng`, `createGif`.
- `useCanvasCapture({ app, resolution, fileStem, videoName, audioTracks, opaque, loop, labels })` → the
  record/save state (`videoFormat`, `videoLength`, `stillFormat`, `stillCrop`, `recording`, `exporting`, `status`)
  plus `record()` (WebM via MediaRecorder, or an animated format live or, with `loop`, as one loop), `run(job)`
  (one export at a time, errors into `status`), `cancelLive()`, `cancel()`. Cancels on unmount. `opaque` raises the
  background alpha while recording WebM, which drops alpha.
- `ExportControls({ capture, ready, onSave, labels })`: the format, length, record, still format, crop and save
  controls, wrapping on phones.

## Framework modules (v0.5.0)

### Legal notice

`HubFooter` prints a legal line on every site, after `note`: the game's rights holder from
`Game.rights` ("… are the property of Valofe. All rights belong to Valofe."), or generic
wording when a game has none, then "Site code: AGPL-3.0" linking to the repo's `LICENSE`.
`legal` replaces it (`false` hides it); `labels.rights(owner, title)`, `labels.unowned` and
`labels.license` translate it. `rightsText(game)` and `licenseUrl(source)` give the same text
for about pages and READMEs.

### `/meta`, `/meta/dom`, `/meta/next`

Page titles, descriptions, canonicals, Open Graph and JSON-LD from one definition, with no
Next or router dependency.

- `createSiteMeta({ game, url, homeTitle, format, defaultDescription, defaultImage })` returns
  `fullTitle`, `sitePath` (each segment encoded once), `canonicalUrl(path, query, keep)` (only
  the `keep` params, in that order), `absUrl`, `headTags(page, url)` (`url: null` omits
  canonical and `og:url`), `websiteLd`, `breadcrumbLd`. Default title format:
  `<title> — <game title> | <site name>`.
- Helpers: `clip`, `sentence`, `plainText(text, strip?)`, `escapeHtml`, `jsonLdText`,
  `headHtml(tags)` (static HTML).
- `/meta/dom`: `applyHead(tags)` / `useHead(tags)` write `document.head` (Vite sites). Tags a
  page no longer wants (canonical, robots, `og:url`, `og:image`) are removed, including ones
  baked into prerendered HTML.
- `/meta/next`: `createSeo({ site, Head, useRouter, identityParams, basePath })` → `{ Seo }`.
  Pass `next/head` and `next/router`'s `useRouter`. On query-routed pages listed in
  `identityParams` the canonical waits for `isReady`, so prerendered HTML never names the bare
  route for every entity.

### `/build` (Node)

`sitemapXml(urls)`, `robotsTxt(origin, { disallow })`, `writeSitemap`, `writeRobots`,
`htmlRoutes(dir, { exclude })` (`units/index.html` and `units.html` → `/units/`),
`countFiles`, `renderStatic(template, tags, body)` (swaps the template's head tags, fills the
empty `#root`), and `prerenderPlugin({ pages, url, origin, robots, fileBudget, localOnly })`,
a Vite plugin writing a static HTML file per page plus sitemap and robots after `vite build`.
From a CommonJS script, load it with `await import('@altterisk/game-hub/build')`.

### App shell (root export, styled by `hub.css`)

- `SiteShell({ game, nav, actions, menu, renderLink, renderHomeLink, footer, belowBar, resetKey, contentWidth, scrollTop, contained })`:
  skip link, `HubBar`, `<main id="hub-main">` inside an `ErrorBoundary`, `HubFooter`.
- `displayFont` on `SiteShell`: the site name, page titles, the home hero title and `h1`s take `--hub-font-display`
  (the game's title font from `fonts.css`; other scripts keep the hub font).
- `ambience={{ image, opacity = 0.3, position }}` on `SiteShell`: the art, blurred and faded, under the top of every
  page, plus a glow in the accent colour in the top right. Hidden in print and with High contrast. Use a picture
  from the site's safe-for-work allowlist.
- Settings panel built-ins: Motion, Display (High contrast always; Internal IDs with `panel.ids`), Sound with
  `panel.sound`, `panel.version` at the foot (and sent with feedback). Choices live in `motionSetting`,
  `contrastSetting`, `idsSetting` and mark `<html>` (`data-hub-motion`, `data-hub-contrast="high"`,
  `data-hub-ids="hide"`, which hides `.hub-id`, tile ids, header ids and stage-card ids). Put `settingsInitScript`
  inline in `<head>` so they apply before the first paint (`motionInitScript` is the same script).
- `menu: [{ title?, items: [{ href, label, active }] }]` on `SiteShell` or `HubBar`: below 768px the
  nav row and actions give way to a menu button opening a left drawer with the actions on top and
  every link below (`renderLink` for the router link), with room under the last link for the phone's
  bottom bar and safe area. It closes on a link, Escape, the overlay or a
  wider screen. The actions render in both places, so keep one-off dialogs out of them. Labels
  `menu`, `closeMenu` in `barLabels`.
- `sidebar` on `SiteShell`: from 1280px the `menu` groups become a collapsible left rail (item `icon`:
  a `NavIconName`), remembered as `hub.sidebar.collapsed`. Server-rendered or prerendered sites also inline
  `sidebarInitScript` in `<head>`, or a collapsed rail paints wide and shrinks on hydration.
- `ErrorBoundary({ resetKey, fallback, onError, labels })`: a retry panel instead of a blank
  page; a new `resetKey` (the route path) clears it.
- `NotFound({ title, hint, homeHref, renderLink })`. Set `noindex` through `/meta`.
- `NavMenu({ label, items, renderLink, showActiveLabel })`: the bar's "Etc" dropdown, portalled
  (the nav row scrolls and would clip it), kept on screen, arrow keys/Home/End/Escape.
- `Gate({ storageKey, title, acceptLabel, leaveLabel, param, page })`: once-per-browser age or
  content warning over the page; works without stylesheets and through a plain `?enter=1` link.
- `ScrollTop`, `routerLinks(Link, 'href' | 'to')` → `RenderLink`, `homeLink(Link)` →
  `renderHomeLink`, `useDismiss`, `useAnchoredPosition`.

### Utilities

- `/persist` adds `createSetting({ key, initial, sanitize, legacyKeys })` → `get`, `set`,
  `reset`, `use()`: one saved preference shared by every reader (`useSyncExternalStore`;
  `initial` on the server). Bare strings stored before adoption reach `sanitize` as text.
  Also `saveBlob(blob, fileName)`.
- `/sync`: `createDriveSync({ clientId, fileName, entries })` saves listed stores to one JSON file
  in the signed-in user's Google Drive app folder (`drive.appdata`), with no server. Each entry is
  `{ key, read, write, subscribe, isEmpty }`; `read` returns the saved value. The newer copy wins
  per entry; a device that never synced and holds different data gets `status: 'conflict'` and
  `resolve('local' | 'remote')`. Syncs on start, a few seconds after a change, and when the tab
  regains focus. Browser tokens last about an hour and have no refresh token. Within 5 minutes of
  expiry, the next click anywhere renews it silently (a brief popup, which browsers only allow from
  a click), at most once per `autoRenewEveryMs` (a day) since the last sign-in or attempt; clicks
  inside `[data-hub-sync]` are ignored, so mark the sync controls with it. Otherwise
  `status: 'expired'` until `connect()`; edits made meanwhile upload once renewed. Also `start`, `disconnect`, `syncNow`, `use()`.
- `/time`: `phaseOf({ start, end, stagesEnd }, now)` → `upcoming | running | exchange | ended`
  (a date-only end counts the whole day), `untilNext`, `formatRemaining(ms, units)`,
  `useNow(interval)` (`null` until hydrated), `<LiveBadge window labels countdown>`,
  `<TimeLeft window labels units>` (a bar filled by the time gone and "3d 4h left"; warning colour under a day;
  "Starts in …" before the start; nothing once ended), `releasedWithin(date, now, days)`.
- `/audio`: `createPlayer({ cacheSize })` → `play(id, source)`, `toggle`, `stop`,
  `useNowPlaying()`. One clip at a time; a later `play` cancels a slower earlier load.
- `/text`: `tokenize(text, rules)` and `<RichText text rules>` with `colorTag`, `resetTag`,
  `ignoreTag`, `replaceTag` (rules are joined into one regex: no backreferences), and
  `pickLang(value, lang, ...fallbacks)`.
- Root: `StoryLines({ lines })` (place, narration, choice, options with branches, speaker rows;
  the site maps its data to `StoryLineView` and renders text) and
  `VoiceLineList({ items, playing, onPlay, onStop })`.
- Root, scene player parts (v0.9.0, styled by `components.css` `.hub-scene-*`). The site draws
  its own picture layers inside the frame and assembles the rest:
  - `useSceneStepper({ count, start, onEnd, onClose, autoDelay, ready, keys })` → `at`, `go`,
    `next`, `back`, `atEnd`, `auto`, `setAuto`. Keys on the window: → / Space / Enter next
    (Space/Enter not on a focused button), ← back, Home, End, Escape → `onClose` (not while
    fullscreen). Auto waits `autoDelay(at)` ms per step, held while `ready` is false.
  - `<SceneFrame aspect onAdvance>`: the stage at a fixed CSS aspect ratio, scaled to its
    width (`container-type: inline-size`, so children can size in `cqw`); a click advances.
  - `<SceneTextBox lines at allLines hidden lang>`: one `SceneLine | null` per step
    (`{ name, text, lang }`, `null` = no box on that step). `allLines`: every line is in the
    box from the start, stacked at opacity 0 but the current one, and never re-rendered (only
    the `is-on` class moves), so page translators (Chrome, Edge) translate the whole scene up
    front. Otherwise only the current line, keyed so each is a fresh element. `lang` defaults
    to `ja`.
  - `sceneTextSetting(key, initial = true)` → the saved all-lines choice (`createSetting`;
    reads earlier `true`/`false` and bare `"1"`/`"0"`).
  - `<SceneControls stepper count slider allLines onAllLines theater onTheater onClose labels>`:
    Back, position slider, Next, `n / count`, Auto, text mode, `children` (the site's own
    buttons), Theater, Close; `translate="no"`.
  - `useSceneTheater(ref)` → `[on, toggle]`: element fullscreen where available (landscape
    lock on phones), else `on` for a full-window overlay the site styles.
## UI kit (`/ui`, v0.6.0): Chakra-free components

`@altterisk/game-hub/ui` replaces Chakra UI v2 with the same component names and props,
so moving a site off Chakra is mostly an import swap (`@chakra-ui/react` and
`@chakra-ui/icons` → `@altterisk/game-hub/ui`). There is no runtime styling engine: no
emotion, no framer-motion.

**CSS.** Import once, in this order: `ui-reset.css` (Chakra's element reset, MIT), `ui.css`,
then `hub.css` and `components.css`. `ui.css` is generated: `npm run gen:ui` (after
`build:lib`) compiles the hub Chakra theme (Chakra defaults + `hubChakraTheme`) into static
classes. Change looks in `src/chakra.ts` or `scripts/gen-ui.mjs`, never in `ui.css`.
- Accent colours are CSS variables per `[data-game]`, so one stylesheet serves every site.
- Dark mode only (`_dark` theme values are merged in, `_light` dropped).

**Style props.** Chakra names and theme tokens (`p={4}`, `color="gray.500"`,
`bg="accent.300"`, `fontSize="sm"`, `borderRadius="md"`, `bgGradient="linear(to-t, …)"`):
- Single values become inline styles.
- Responsive values (`{ base, md }` or arrays) become `--r-<prop>-<bp>` variables plus
  generated classes, for the props listed in `RESPONSIVE` in the generator.
- `_hover`, `_focus`, `_focusVisible`, `_active`, `_disabled`, `_placeholder`, `_groupHover`,
  `_selected` and `_checked` work for the props states usually change (`STATE_PROPS`).
- `sx` takes flat style props only. Nested selectors and media queries go in site CSS.
- `noOfLines` clamps.

**Components.**
- Layout: `Box`, `Flex`, `Stack`/`VStack`/`HStack`, `Center`, `Spacer`, `Grid`/`GridItem`,
  `SimpleGrid`, `Wrap`/`WrapItem`, `Container`, `AspectRatio`, `Divider`, `Text`,
  `Heading` (responsive `size` works), `Link`, `Image` (`fallback`, `fallbackSrc`), `Portal`,
  `Collapse`, `VisuallyHidden`.
- Controls: `Button`, `IconButton`, `ButtonGroup`, `CloseButton`, `Badge`, `Tag*`, `Spinner`,
  `Avatar`, `Icon` and the Chakra icon set (`ChevronDownIcon`, …).
- Forms: `Input`, `InputGroup` with elements and addons, `Textarea`, `Select`, `Checkbox`,
  `NumberInput*`, `useNumberInput`, `Slider*`.
- Overlays: `Tooltip`, `Popover*` (click or hover), `Menu*`, `Modal*` (focus moves to the
  dialog, Tab is trapped, Escape closes, focus returns).
- Disclosure: `Accordion*`, `Tabs*`.
- Data: `Table*`, `Card*`, `Stat*`.
- Hooks: `useDisclosure`, `useClipboard`, `useBreakpointValue`, `useMediaQuery`,
  `useToast` + `<Toaster />`.

**Behaviour that matches Chakra on purpose:**
- `Stack` spaces children with sibling margins (classes per space token and breakpoint;
  off-scale values fall back to `gap`).
- `Stack`/`Wrap` spacing and `AspectRatio` fill win over a child's own style props, as in Chakra.
- Tabs and accordion items find their index through the direct child they sit in, so
  wrapper components work.
- Themed parts carry `ui-<component>__<part>` plus `ui-<component>--size-<s>`,
  `--<variant>` and `--<variant>-<scheme>`.

**Not supported:** `extendTheme`, color-mode switching, framer motion props, theme
`layerStyle`/`textStyle`.

`/viewer` is built on `/ui` since v0.6.0, so it no longer needs Chakra. `/chakra`
(`hubChakraTheme`) stays for sites still on Chakra; `@chakra-ui/react` is a dev dependency here
only because the generator reads its theme.
## Wiring

### Aigis (Vite + React Router)

```tsx
// main.tsx
import '@altterisk/game-hub/hub.css';
import '@altterisk/game-hub/base.css';
import '@altterisk/game-hub/components.css';

// App.tsx
import { HubBar, HubFooter } from '@altterisk/game-hub';
<HubBar
  game="aigis"
  logo={<img src="/logo.png" alt="" />}
  renderHomeLink={(p) => <Link to="/" {...p} />}
  nav={<><NavLink to="/units">Units</NavLink>…</>}
/>
```

React Router's `NavLink` adds `class="active"`, which the bar already styles.

Chrome text defaults to English. Translate it with `labels` on `HubBar`
(`switchGame`, `allGames`, `here`, `menu`, `closeMenu`) and `HubFooter` (`source`, `portfolio`, `donate`,
`allGames`). Pass `homeHref` when the site is served under a base path; the
switcher's own-site entry and the default home link use it.

### LOMapR / MAD (Next pages router + Chakra)

```tsx
// pages/_app.tsx
import '@altterisk/game-hub/hub.css';
import { hubChakraTheme } from '@altterisk/game-hub/chakra';
const theme = extendTheme(hubChakraTheme('lo'), { /* site-only overrides */ });

// components/layout.tsx
<HubBar
  game="lo"
  renderHomeLink={(p) => <NextLink href="/" {...p} />}
  nav={NAV.map((n) => <NextLink key={n.href} href={n.href} aria-current={active ? 'page' : undefined}>…</NextLink>)}
  actions={<RegionPicker />}
/>
```

```tsx
// pages/_document.tsx
<Html lang="en" data-game="lo">
```

Add `transpilePackages: ['@altterisk/game-hub']` to `next.config.js` if Next complains
about the package's ESM.

Layer tokens (v0.10.0): `--hub-z-sticky`, `--hub-z-dropdown`, `--hub-z-skip`, `--hub-z-overlay`,
`--hub-z-theater`, `--hub-z-popover` in `hub.css`; the hub's own bar, menus, drawer, modal and theatre view use them.

## Adding a game

Add an entry to `GAMES` in `src/games.ts` (with `rights` when the rights holder is known), its accent to `styles/hub.css`
(`[data-game="…"]`) and `GameId`, tag a release. Each site picks up the new switcher
entry when it bumps its pin.

## Hub page and demo

```sh
npm install
npm run dev      # http://localhost:5173 (hub) and /demo.html (component preview)
npm run build    # library → dist/, hub site → dist-site/
npm test         # vitest: codec golden tests, loaders, persistence, filters, archive, spine, components
```

Deployed by Cloudflare Pages on every push to `main` (build `npm run build`,
output `dist-site`, custom domain `hub.altterisk.cc`). Only the hub page is built and deployed;
`demo.html` is local-only (`npm run dev`). `vite build` prerenders the hub page (`pages/Landing.tsx`)
with its head tags from `pages/hubMeta.ts` and writes `sitemap.xml` and `robots.txt`.
`privacy.html` is the privacy policy the Google OAuth consent screen links to. The demo page renders the real bar and sample
components in each game's accent; it is the reference for the restyle.

## License

The code is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-or-later):
copy, change and reuse it, as long as anything built from it, including a site that only runs
a modified copy, is released as open source under the same license.

The license covers the code only. Game names, art, audio, text and data shown by the sites
belong to their rights holders and are not covered. `HubFooter` prints this notice on every
site (`Game.rights` names the holder; games without one get generic wording).
