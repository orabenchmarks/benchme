import { esc } from "./html.js";

/** The kit's line icons: 24 × 24, 1.6 stroke, drawn for this repository. A site adds its own with `registerIcons`. */
const ICONS = new Map<string, string>(
  Object.entries({
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4.35-4.35"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.6-3.9 3.6-6 7.5-6s6.9 2.1 7.5 6"/>',
    users: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20c.5-3.4 3-5.2 6.5-5.2s6 1.8 6.5 5.2"/><path d="M15.5 5.3a3.5 3.5 0 0 1 0 6.4M18 14.9c2 .6 3.2 2.300 3.500 5.100"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    "chevron-down": '<path d="m6 9 6 6 6-6"/>',
    "chevron-right": '<path d="m9 6 6 6-6 6"/>',
    "chevron-left": '<path d="m15 6-6 6 6 6"/>',
    "arrow-right": '<path d="M4 12h15M13 6l6 6-6 6"/>',
    calendar: '<rect x="3.500" y="5" width="17" height="15.500" rx="2"/><path d="M3.500 10h17M8 3v4M16 3v4"/>',
    clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
    pin: '<path d="M12 21s-6.500-5.700-6.500-11.200a6.500 6.500 0 0 1 13 0C18.500 15.300 12 21 12 21Z"/><circle cx="12" cy="9.800" r="2.300"/>',
    star: '<path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900-4.300-4.100 5.900-.8L12 3.500Z"/>',
    heart: '<path d="M12 20s-7.500-4.600-7.500-10A4.300 4.300 0 0 1 12 7.400 4.300 4.300 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10Z"/>',
    shield: '<path d="M12 3 5 6v5.500c0 4.400 3 7.900 7 9.500 4-1.600 7-5.100 7-9.500V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>',
    lock: '<rect x="5" y="10.500" width="14" height="10" rx="2"/><path d="M8 10.500V7.500a4 4 0 0 1 8 0v3"/>',
    card: '<rect x="3" y="5.500" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
    tag: '<path d="M3.500 12.200V4.500a1 1 0 0 1 1-1h7.700a1 1 0 0 1 .700.300l7.300 7.300a1 1 0 0 1 0 1.400l-7.700 7.700a1 1 0 0 1-1.400 0l-7.300-7.300a1 1 0 0 1-.300-.700Z"/><circle cx="8" cy="8" r="1.300"/>',
    info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5.500M12 7.700v.100"/>',
    alert: '<path d="M12 4 3 19.500h18L12 4Z"/><path d="M12 10v4.500M12 17v.100"/>',
    mail: '<rect x="3" y="5.500" width="18" height="13" rx="2"/><path d="m3.800 7 8.200 6 8.200-6"/>',
    phone: '<path d="M6.500 3.500h3l1.800 4.600-2.200 1.400a11.500 11.500 0 0 0 5.400 5.400l1.400-2.200 4.600 1.800v3a1.500 1.500 0 0 1-1.600 1.500C10.900 18.400 5.600 13.100 5 5.100a1.500 1.500 0 0 1 1.500-1.600Z"/>',
    filter: '<path d="M4 6.500h9M17 6.500h3M4 12h3M11 12h9M4 17.500h11M19 17.500h1"/><circle cx="15" cy="6.500" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17.500" r="2"/>',
    bed: '<path d="M3 18.500V6M3 14.500h18v4M21 14.500v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.800"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.500-8.500M16 7l2.500 2.500M13.500 9.500 15 11"/>',
    wifi: '<path d="M3 9.500a13 13 0 0 1 18 0M6 13a8.500 8.500 0 0 1 12 0M9 16.500a4.200 4.200 0 0 1 6 0"/><circle cx="12" cy="19.500" r=".900"/>',
    car: '<path d="M4.500 16.500v-4l1.800-5a1.500 1.500 0 0 1 1.400-1h8.600a1.500 1.500 0 0 1 1.400 1l1.800 5v4M3.500 12.500h17"/><circle cx="7.500" cy="16.500" r="1.800"/><circle cx="16.500" cy="16.500" r="1.800"/>',
    pool: '<path d="M3 18c1.500-1.300 3-1.300 4.500 0s3 1.300 4.500 0 3-1.300 4.500 0 3 1.300 4.500 0M3 14c1.500-1.300 3-1.300 4.500 0s3 1.300 4.500 0 3-1.300 4.500 0 3 1.300 4.500 0"/><path d="M8.500 11V6a2 2 0 0 1 4 0M14.500 11V6a2 2 0 0 1 4 0M8.500 8.500h6"/>',
    cup: '<path d="M4 9h12v5.500A5.500 5.500 0 0 1 10.500 20h-1A5.500 5.500 0 0 1 4 14.500V9Z"/><path d="M16 11h1.500a2.500 2.500 0 0 1 0 5H16M7.500 3.500c-.8 1 .8 1.800 0 3M11 3.500c-.8 1 .8 1.800 0 3"/>',
    utensils: '<path d="M7 3v8M4.500 3v5a2.500 2.500 0 0 0 5 0V3M7 11v10M17.500 21v-7M17.500 14c-2 0-3-2-3-5.500S15.500 3 17.500 3v11Z"/>',
    glass: '<path d="M6 4h12l-1 6a5 5 0 0 1-10 0L6 4ZM12 15v5M8.500 20h7"/>',
    dumbbell: '<path d="M6.500 7v10M3.500 9.500v5M17.500 7v10M20.500 9.500v5M6.500 12h11"/>',
    snowflake: '<path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500"/>',
    leaf: '<path d="M5 20c0-9 6-15 15-15 0 9-6 15-15 15Z"/><path d="M5 20 14 11"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300l1.800 1.800M16.900 16.900l1.800 1.800M5.300 18.700l1.800-1.800M16.900 7.100l1.800-1.800"/>',
    lift: '<rect x="5" y="3.500" width="14" height="17" rx="2"/><path d="m9.500 10 2.500-2.500 2.500 2.500M9.500 14l2.500 2.500 2.500-2.500"/>',
    plug: '<path d="M9 3v5M15 3v5M6.500 8h11v3a5.500 5.500 0 0 1-11 0V8ZM12 16.500V21"/>',
    washer: '<rect x="4.500" y="3.500" width="15" height="17" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M7.500 6.500h2"/>',
    pan: '<circle cx="9.500" cy="13" r="6"/><path d="m14.500 9.500 6.500-5"/>',
    paw: '<circle cx="7" cy="9" r="1.700"/><circle cx="12" cy="6.500" r="1.700"/><circle cx="17" cy="9" r="1.700"/><path d="M12 12c-3 0-5 2.500-5 4.800 0 1.500 1.200 2.200 2.500 2.200 1 0 1.700-.500 2.500-.500s1.500.500 2.500.500c1.300 0 2.500-.700 2.500-2.200 0-2.300-2-4.800-5-4.800Z"/>',
    child: '<circle cx="12" cy="6.500" r="2.800"/><path d="M7 21v-5.500a5 5 0 0 1 10 0V21M9.500 21v-4M14.500 21v-4"/>',
    accessible: '<circle cx="12" cy="4.500" r="1.800"/><path d="M12 8v6h5l2 5M12 10.500h5"/><path d="M9.500 11a5.500 5.500 0 1 0 6 8"/>',
    plane: '<path d="m3 13.500 18-8-5 15-3.500-6.500L3 13.500ZM12.500 14l3.500-3.500"/>',
    ticket: '<path d="M3.500 8.500v-2h17v2a2.500 2.500 0 0 0 0 5v4h-17v-4a2.500 2.500 0 0 0 0-5ZM14.500 6.500v11"/>',
    bag: '<path d="M5 8h14l-1.100 12.100a1 1 0 0 1-1 .900H7.100a1 1 0 0 1-1-.900L5 8Z"/><path d="M9 10V6.500a3 3 0 0 1 6 0V10"/>',
    suitcase: '<rect x="3.500" y="7.500" width="17" height="12.500" rx="2"/><path d="M9 7.500V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2.500M3.500 13h17"/>',
    receipt: '<path d="M6 3.500h12v17l-2.500-1.500L13 20.500 10.500 19 8 20.500 6 19.500v-16ZM9 8h6M9 11.500h6M9 15h3"/>',
    refresh: '<path d="M4.500 12a7.500 7.500 0 0 1 13-5l2 2M19.500 12a7.500 7.500 0 0 1-13 5l-2-2"/><path d="M19.500 4.500V9H15M4.500 19.500V15H9"/>',
    globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c2.500 2.300 3.800 5.100 3.800 8.500s-1.300 6.200-3.800 8.500c-2.500-2.300-3.800-5.100-3.800-8.500s1.300-6.200 3.800-8.500Z"/>',
    sparkle: '<path d="M12 3.500 13.800 9l5.700 1.500-5.700 1.500L12 17.500 10.200 12 4.500 10.500 10.200 9 12 3.500ZM18.500 16l.700 2 2 .500-2 .700-.700 2-.700-2-2-.700 2-.500.700-2Z"/>',
    tree: '<path d="M12 3 6.500 10h3L5.500 15.500h13L14.500 10h3L12 3ZM12 15.500V21"/>',
    door: '<path d="M6.500 20.500v-16a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M4 20.500h16M14 12.500v.100"/>',
    home: '<path d="m3.500 11 8.500-7 8.500 7M5.500 9.500v10h13v-10M10 19.500v-5.500h4v5.500"/>',
  }),
);

/** Adds a site's own icons to the set (its own SVG paths): a name already taken is refused, so two sites cannot disagree. */
export function registerIcons(icons: Readonly<Record<string, string>>): void {
  for (const [name, body] of Object.entries(icons)) {
    if (ICONS.has(name) && ICONS.get(name) !== body) throw new Error(`icon already registered: ${name}`);
    ICONS.set(name, body);
  }
}

export const hasIcon = (name: string): boolean => ICONS.has(name);

/** A line icon, decorative (aria-hidden): the control that holds it carries the label. Unknown names render an empty box, never an error. */
export function icon(name: string, cls = "icon"): string {
  return `<svg class="${esc(cls)}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS.get(name) ?? ""}</svg>`;
}
