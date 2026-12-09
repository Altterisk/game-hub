// Section icons for site navigation: 24px line drawings in the current colour, one stroke weight, drawn for game-hub.
import { createIcon } from './ui/icon.js';

const line = (paths: string) =>
  `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`;

const SHAPES = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  units: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M15.5 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18 14.4c2.1.7 3.5 2.6 3.5 5.6"/>',
  team: '<circle cx="12" cy="7" r="3"/><circle cx="5" cy="10" r="2.5"/><circle cx="19" cy="10" r="2.5"/><path d="M7 20c0-3 2.2-5 5-5s5 2 5 5"/><path d="M1.5 19c0-2.3 1.5-4 3.5-4"/><path d="M22.5 19c0-2.3-1.5-4-3.5-4"/>',
  prince: '<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>',
  enemies: '<path d="M5 3.5l2.2 5"/><path d="M19 3.5l-2.2 5"/><circle cx="12" cy="14" r="7"/><path d="M9 13h.01"/><path d="M15 13h.01"/><path d="M9.5 17h5"/>',
  items: '<path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5L12 12l9-4.5"/><path d="M12 12v9"/>',
  equipment: '<path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  runes: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20"/><path d="M9 3L7.5 9 12 21l4.5-12L15 3"/>',
  cards: '<rect x="4" y="3" width="13" height="17" rx="2"/><path d="M20 7v12a2 2 0 0 1-2 2H8"/><path d="M10.5 7.5l2 2-2 2-2-2z"/>',
  statuses: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  ailments: '<path d="M12 3c3.5 4.2 6 7.4 6 10.5a6 6 0 0 1-12 0C6 10.4 8.5 7.2 12 3z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5"/>',
  buffs: '<path d="M6 13l6-6 6 6"/><path d="M6 19l6-6 6 6"/>',
  events: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M8 14h3v3H8z"/>',
  banners: '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>',
  gacha: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z"/>',
  story: '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13v-4"/><path d="M9 7h6"/>',
  quests: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8l1.5 1.5L12 7"/><path d="M8 14l1.5 1.5L12 13"/><path d="M14 8.5h3"/><path d="M14 14.5h3"/>',
  stages: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14"/><path d="M15 6v14"/>',
  farm: '<path d="M12 21v-9"/><path d="M12 12C12 7 8.5 5 4 5c0 4.5 3 7 8 7z"/><path d="M12 14c0-4 3-6.5 8-6.5 0 4-3 6.5-8 6.5z"/>',
  collection: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14.5 17.5l2 2 4-4"/>',
  music: '<path d="M9 17.5V5.5l11-2.5v12"/><path d="M9 9l11-2.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="15" r="2.5"/>',
  weather: '<circle cx="8" cy="8" r="3"/><path d="M8 2v1.5"/><path d="M2 8h1.5"/><path d="M3.8 3.8l1 1"/><path d="M12.2 3.8l-1 1"/><path d="M8 20h10a4 4 0 0 0 0-8 5 5 0 0 0-9.5 1.5A3.25 3.25 0 0 0 8 20z"/>',
  dps: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 2v4"/><path d="M12 18v4"/><path d="M2 12h4"/><path d="M18 12h4"/>',
  cost: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  tiers: '<rect x="3" y="3.5" width="5" height="5" rx="1"/><path d="M11 6h10"/><rect x="3" y="9.5" width="5" height="5" rx="1"/><path d="M11 12h7"/><rect x="3" y="15.5" width="5" height="5" rx="1"/><path d="M11 18h4"/>',
  changelog: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="M15.5 10l-2 2 2 2"/>',
} as const;

export type NavIconName = keyof typeof SHAPES;

export const NAV_ICONS = Object.fromEntries(
  Object.entries(SHAPES).map(([name, paths]) => [name, createIcon(`NavIcon:${name}`, '0 0 24 24', line(paths))]),
) as Record<NavIconName, ReturnType<typeof createIcon>>;

export const NAV_ICON_NAMES = Object.keys(SHAPES) as NavIconName[];

/** A section icon by name; nothing for a name this version does not know. */
export function NavIcon({ name }: { name: NavIconName }) {
  const C = NAV_ICONS[name];
  return C ? <C /> : null;
}
