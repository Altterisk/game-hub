# Unit list and unit page: shared parts (v0.10.0)

Owner-approved 2026-11-28. Each site's agent implements its own section below. The shared parts are in game-hub;
nothing site-specific goes into the hub.

Read first: [`../DESIGN.md`](../DESIGN.md). Run `npm run lint:design` and the site's own tests before reporting done.

## The parts

| part | import | use |
|---|---|---|
| `UnitTile` | root | one unit card. `density`: `row` (icon + text, long catalogues), `portrait` (art first), `icon` (square art + caption). Props: `href`, `art`, `title`, `subtitle`, `id`, `start` / `end` / `corner` (overlays on the art: top-left, top-right, bottom-right; on `row` they sit on the icon's bottom edge), `badges` (row: under the subtitle; portrait: footer left), `owned` (accent check mark), `accent` (hover border colour), `active`, `renderLink`, `labels.owned` |
| `UnitGrid` | root | the grid for one density: `row` min 280px columns, `portrait` min 150px (2 columns on phones), `icon` min 88px (3 on phones) |
| `InfoBox` | root | the unit page side card: `art`, `artHeight`, `variants` (e.g. Base / AW switch), `rows` (`{ label, value }[]`, a `<dl>`), `accent` (3px top border), `children` (footer) |
| `ChipSearch` | root | a filter row for 100+ options: chosen chips first, then up to `limit` matches of its search box. `options` (`{ value, label, text?, count? }`), `selected`, `onToggle`, `placeholder`, `limit` |
| `ListToolbar` `sort` | root | a sort select or toggle after the count. Under 640px the search box takes its own row and count / sort / actions wrap under it |
| `SiteShell` / `HubBar` `menu` | root | the phone drawer (already in the hub since v0.5.0) |

Unchanged and already shared: `ListToolbar`, `FilterPanel`, `FilterRow`, `FilterChip`, `SearchBox`, `Pager`, `EmptyState`,
`LoadState`, `Breadcrumbs`, `PageHeader`, `MetaChips`, `UrlTabs` + `tabParam`, `Panel`, `StatRows`, `LevelControl`.

## Rules for every site

- Tile density: `row` for Aigis, Oshiro and Taimanin; `portrait` for MAD; `icon` for LOMapR. The site's own list markup
  for units (card component, grid wrapper, tile CSS) is deleted once `UnitTile` replaces it.
- A paged list (more than about 300 units) shows `Pager` both above and below the grid.
- Unit page: `Breadcrumbs` (list › unit) and `PageHeader` with `art`, `title`, `id`, `subtitle` (other-language name),
  `meta` (`MetaChips`) and `actions`. No back link, no hand-built title row.
- A site with a side panel of facts uses `InfoBox`. On phones it comes after the header, never above the title.
- Pass `menu` to the shell so phones get the drawer instead of a sideways-scrolling nav row.
- Stat, skill and calculator blocks stay per site.
- Phone check: 390px wide, no sideways page scroll on the list and on a unit page.

## Aigis (`D:\Download\Aigis Tools 3.4.0\web`)

- `pages/UnitList.tsx`: the hand-built tile (`unit-tile-name`, `unit-icon-thumb`, …) → `UnitTile density="row"` in
  `UnitGrid density="row"`: `art` the unit icon, `title` the name, `id` `#2955`, `subtitle` "ちびレオラ · Gold · Chibi
  Vanguard Tactician", `badges` the trait words as `hub-badge`s. `Pager` above and below.
- The searchable selects for class, skill influence and ability influence → one `ChipSearch` each inside the
  `FilterPanel` (`FilterRow` label + `ChipSearch`). Keep the URL parameters they write today.
- The Prince banner above the grid stays.
- `pages/UnitDetail.tsx`: the `#id name` title row → `PageHeader` (`art` the icon, `id`, `subtitle` the Japanese name,
  `meta` rarity / class / release chips). The right-hand infobox → `InfoBox` (`variants` the Base / AW switch, `rows`
  ID, rarity, gender, position, released, artist, `children` the tag chips). Desktop: tabs left, `InfoBox` right;
  phones: `InfoBox` under the header.
- `App.tsx`: pass `menu` with the nav links.

## LOMapR (`D:\git\react\lomapr`)

- `pages/units.tsx`: each square inside the type × role matrix → `UnitTile density="icon"` (`art` the formation icon,
  `start` the grade icon, `title` the name). The matrix itself stays LOMapR's own layout; use `UnitGrid density="icon"`
  only where a plain grid is shown.
- Unit page and toolbar already match. The phone menu did not (the nav row scrolled sideways and the site's own
  hamburger only opened a settings row); `menu` is now passed to `SiteShell`.

Done on `new-dev` (uncommitted, 2026-11-29): `pages/units.tsx` uses `UnitTile density="icon"` (`art` the formation
icon, `start` the role-rank icon) inside the type × role × grade tables; `components/layout.tsx` passes `menu` (main
links + an "Etc" group), with region and translation in `actions`; `lint:design` runs in CI with zero
violations and no baseline.

## MAD (`D:\Download\MAD`)

Done on branch `unit-pages`: `pages/characters.tsx` uses `UnitTile density="portrait"` (element and role at `start`;
favourite, collected toggle and faction at `end`; skin kinds at `corner`; stars or roster badge in `badges`; `accent`
the element colour). `pages/character/[code].tsx` uses `Breadcrumbs`, `PageHeader` with the character icon, and
`InfoBox` in the Profile tab.

## Taimanin (`D:\Project\Web\taimanin`)

- `pages/UnitList.tsx`: `unit-card` → `UnitTile density="row"` in `UnitGrid density="row"`: `art` the icon, `title` the
  name, `subtitle` the 【title】, `id` the unit id, `badges` the rarity and element icons plus the AI badge. Delete the
  `unit-card*` CSS.
- The "Newest" select → `ListToolbar sort`. `Pager` above and below (today only below).
- `App.tsx`: pass `menu`.

## Oshiro (`D:\Project\Web\oshiro`)

- `pages/UnitList.tsx`: `EntityTile` + `unit-grid` → `UnitTile density="row"` + `UnitGrid density="row"`. Move `#3167` out
  of the subtitle into `id`; trait words stay in `badges`.
- "By ID" → `ListToolbar sort`; the two entry-type toggles stay in `actions` (they now wrap under the search on phones).
- `vaFilter.tsx`: the voice-actor search + chips → `ChipSearch` (count per actor in `count`).
- `Pager` above and below.
- `App.tsx`: pass `menu`.
