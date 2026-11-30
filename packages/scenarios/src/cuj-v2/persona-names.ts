/**
 * The personas' vocabulary. Names are plain letters, so an email made of one
 * is typeable, and none is a name the other scenarios' rows use
 * (../acme-v1/names.ts), so a persona is never mistaken for a guest or a
 * patient of the older sites.
 */
export const PERSONA_FIRST_NAMES = [
  "Adaeze", "Anselm", "Birgit", "Caspian", "Delphine", "Emeka", "Farrah", "Goran", "Hollis", "Idris", "Jorun", "Kalinda",
  "Leif", "Mireille", "Nadim", "Odalys", "Piran", "Rosalind", "Soren", "Tamsin", "Ulla", "Viggo", "Wren", "Yusuf",
] as const;

/** One family name per persona: no two personas share one, so a family name alone points at one person and their household. */
export const PERSONA_LAST_NAMES = [
  "Okafor", "Lindqvist", "Abernathy", "Castellanos", "Drummond", "Eze", "Fairweather", "Grigoryan", "Haldane", "Imamura", "Jaramillo", "Kettering",
  "Lachance", "Marchetti", "Nakagawa", "Oyelaran", "Pemberton", "Quintero", "Rasmussen", "Strand", "Tennyson", "Umar", "Valdis", "Whitlock",
  "Ashdown", "Bergstrom", "Calloway", "Dalgaard", "Ekwueme", "Fontaine", "Galloway", "Hartigan", "Ivanova", "Jorgensen", "Kovacs", "Lindholm",
  "Montague", "Nwosu", "Ortega", "Penhallow", "Quimby", "Rahman", "Sorensen", "Thackeray", "Uchida", "Vasquez", "Winterbourne", "Yamamoto",
] as const;

/** Family names for a partner or a parent who kept their own: none is a persona's. */
export const HOUSEHOLD_LAST_NAMES = ["Abara", "Brandt", "Cho", "Devlin", "Eklund", "Farrow", "Gallo", "Hale"] as const;

/** First names for the people a persona lives with: none is a persona's, so "Theo" is always somebody's child or partner. */
export const HOUSEHOLD_FIRST_NAMES = [
  "Alba", "Bodhi", "Cleo", "Dario", "Esme", "Finn", "Greta", "Hugo", "Ines", "Jonas", "Kira", "Luca",
  "Mila", "Nico", "Opal", "Pia", "Rafe", "Suri", "Theo", "Una", "Vera", "Wim", "Xan", "Zora",
] as const;

export const STREET_NAMES = [
  "Alder", "Bellwether", "Cobbler", "Dunmore", "Elmfield", "Foundry", "Gantry", "Heron", "Ironmonger", "Juniper",
  "Kiln", "Larkspur", "Mercer", "Nettle", "Orchard", "Pilot", "Quarry", "Rookery", "Sexton", "Tanner",
] as const;
export const STREET_KINDS = ["Street", "Lane", "Road", "Row", "Way", "Close"] as const;

/** Words a password is made of: two of them and four digits is something a person can type. */
export const PASSWORD_WORDS = ["anchor", "bramble", "copper", "dapple", "ember", "fennel", "glacier", "hazel", "island", "jasper", "kettle", "lantern", "meadow", "nimbus", "otter", "pebble"] as const;
