import type { Tag } from "./poster-tags.js";

/**
 * The posters' palettes: each a printer's set of inks with a job for every one, so a layout says "the far hills are
 * mid, the sun is hi" and any palette can be poured into it. `light` palettes are paper (cream, mustard, sky): their
 * field is pale and their lettering dark. The tags say what moods a palette suits; a subject's genre asks for moods.
 */
export interface Palette {
  id: string;
  tags: readonly Tag[];
  light: boolean;
  /** The field: what most of the poster is, and what calm areas fade to. */
  bg: string;
  /** The field's partner: the other end of its gradient (the top of a sky, the edge of a glow). */
  bg2: string;
  /** Shapes in the middle distance. */
  mid: string;
  /** The darkest shapes: foregrounds, silhouettes. */
  deep: string;
  /** The light: a sun, a moon, a lit window, a spotlight. */
  hi: string;
  /** The one vivid ink. */
  accent: string;
  /** A second, quieter ink. */
  accent2: string;
  /** Lettering that reads on dark tones of this palette. */
  inkLight: string;
  /** Lettering that reads on light tones of this palette. */
  inkDark: string;
}

const P = (id: string, light: boolean, tags: readonly Tag[], c: Omit<Palette, "id" | "light" | "tags">): Palette => ({ id, light, tags, ...c });

export const PALETTES: readonly Palette[] = [
  P("ember", false, ["epic", "loud", "warm", "tense"], { bg: "#1a0b09", bg2: "#47160f", mid: "#7a2414", deep: "#0c0504", hi: "#ffb347", accent: "#ff4d2e", accent2: "#ffc857", inkLight: "#ffeedd", inkDark: "#1a0b09" }),
  P("crimson", false, ["eerie", "tense"], { bg: "#0d090a", bg2: "#2b0a10", mid: "#4d0f1a", deep: "#040203", hi: "#e9dcc6", accent: "#c8102e", accent2: "#7a0a13", inkLight: "#efe5d6", inkDark: "#0d090a" }),
  P("bog", false, ["eerie", "rustic"], { bg: "#0a110d", bg2: "#17271d", mid: "#2f4c37", deep: "#040705", hi: "#cfe57a", accent: "#93b83c", accent2: "#56722c", inkLight: "#e6efd6", inkDark: "#0a110d" }),
  P("midnight", false, ["nocturne", "tense", "cosmic", "romantic"], { bg: "#0a1020", bg2: "#17284d", mid: "#2c4572", deep: "#050811", hi: "#ece6cf", accent: "#5fa8d3", accent2: "#ffc857", inkLight: "#eef2f8", inkDark: "#0a1020" }),
  P("dusk", false, ["romantic", "warm", "epic"], { bg: "#22122f", bg2: "#7a3a5c", mid: "#c2566b", deep: "#13091c", hi: "#ffd29a", accent: "#ff7a59", accent2: "#ffb4a2", inkLight: "#fff1e6", inkDark: "#22122f" }),
  P("teal", false, ["tense", "epic", "nocturne"], { bg: "#05201f", bg2: "#0e3d3b", mid: "#1f6562", deep: "#021110", hi: "#ffb25b", accent: "#f2994a", accent2: "#7fd1c7", inkLight: "#f3efe6", inkDark: "#05201f" }),
  P("deco", false, ["elegant", "stage", "nocturne"], { bg: "#0d0d0f", bg2: "#1d1b17", mid: "#3d3427", deep: "#050505", hi: "#f2d388", accent: "#c9a646", accent2: "#8a6e2f", inkLight: "#f3e7c9", inkDark: "#0d0d0f" }),
  P("neon", false, ["neon", "cosmic", "loud"], { bg: "#0b0618", bg2: "#22093f", mid: "#41177a", deep: "#04020b", hi: "#ff4fd8", accent: "#22e4ff", accent2: "#7b5cff", inkLight: "#f8f0ff", inkDark: "#0b0618" }),
  P("acid", false, ["neon", "loud"], { bg: "#0c0c0c", bg2: "#1c1c1c", mid: "#363636", deep: "#000000", hi: "#d7ff3a", accent: "#d7ff3a", accent2: "#8a5cff", inkLight: "#f2f2f2", inkDark: "#0c0c0c" }),
  P("pine", false, ["rustic", "eerie", "warm"], { bg: "#0f1f18", bg2: "#21402f", mid: "#3f6b4e", deep: "#07100b", hi: "#ead9a6", accent: "#d98e3f", accent2: "#9cb58a", inkLight: "#f2ebd7", inkDark: "#0f1f18" }),
  P("velvet", false, ["romantic", "elegant", "stage"], { bg: "#2a0a1a", bg2: "#4d1132", mid: "#80204b", deep: "#14040c", hi: "#f7c6a3", accent: "#e05a7a", accent2: "#d9a441", inkLight: "#fcede6", inkDark: "#2a0a1a" }),
  P("ultramarine", false, ["cosmic", "plain", "bright"], { bg: "#1a2ea3", bg2: "#2c47cc", mid: "#5a74ea", deep: "#0a1250", hi: "#ffe7a8", accent: "#ff6b4a", accent2: "#f2f0e6", inkLight: "#f7f4ea", inkDark: "#0a1250" }),
  P("cream", true, ["elegant", "plain"], { bg: "#efe6d2", bg2: "#e3d5b9", mid: "#b9a27e", deep: "#1b1a17", hi: "#fbf7ee", accent: "#c8102e", accent2: "#1f3a5f", inkLight: "#f4ede0", inkDark: "#17150f" }),
  P("skypop", true, ["bright", "playful"], { bg: "#8fd3f4", bg2: "#d8f1fb", mid: "#4fa3d1", deep: "#173e69", hi: "#ffe066", accent: "#ff5a5f", accent2: "#3bb273", inkLight: "#fffaf0", inkDark: "#0e2a47" }),
  P("candy", true, ["bright", "playful", "romantic"], { bg: "#ffc6d9", bg2: "#ffe8ef", mid: "#8fd9c4", deep: "#3d1d4f", hi: "#fff3b0", accent: "#ff4f86", accent2: "#6c5ce7", inkLight: "#fff7fa", inkDark: "#2c1240" }),
  P("mustard", true, ["loud", "playful", "plain"], { bg: "#f2b630", bg2: "#f7cb5b", mid: "#d9822b", deep: "#1a1410", hi: "#fff4d6", accent: "#d7261e", accent2: "#2a4d9b", inkLight: "#fff4d6", inkDark: "#1a1410" }),
  P("sand", true, ["warm", "rustic", "plain", "epic"], { bg: "#e9c99a", bg2: "#f4dfbc", mid: "#c77d4a", deep: "#3a2116", hi: "#fff6e5", accent: "#b33f2b", accent2: "#2f5d62", inkLight: "#fff6e5", inkDark: "#2a170e" }),
  P("ice", true, ["elegant", "plain", "cosmic"], { bg: "#dde9f0", bg2: "#f4f8fa", mid: "#9bb7c9", deep: "#1e3446", hi: "#ffffff", accent: "#3a6ea5", accent2: "#c44536", inkLight: "#f7fbfd", inkDark: "#142838" }),
  P("concrete", true, ["plain"], { bg: "#d9d6cf", bg2: "#e9e6e0", mid: "#9c978d", deep: "#161616", hi: "#f7f5f0", accent: "#ff4d2e", accent2: "#2b2b2b", inkLight: "#f7f5f0", inkDark: "#141414" }),
  P("vermilion", true, ["loud", "stage", "playful", "epic"], { bg: "#e8442b", bg2: "#f2603f", mid: "#b02a17", deep: "#1a0d0a", hi: "#ffe8c7", accent: "#ffc857", accent2: "#1a0d0a", inkLight: "#fff1dc", inkDark: "#160b08" }),
  P("mint", true, ["bright", "playful", "plain"], { bg: "#bfe8d6", bg2: "#e3f6ed", mid: "#5fbf9a", deep: "#1d3b45", hi: "#fff6d6", accent: "#ff6f59", accent2: "#ffd23f", inkLight: "#fffdf5", inkDark: "#13303a" }),
  P("lemon", true, ["bright", "loud", "playful"], { bg: "#ffe45e", bg2: "#fff2a8", mid: "#5a8dee", deep: "#1b2a5c", hi: "#ffffff", accent: "#ef476f", accent2: "#06a77d", inkLight: "#fffdf0", inkDark: "#1b2a5c" }),
  P("tangerine", true, ["warm", "playful", "loud"], { bg: "#f28c28", bg2: "#f7a94d", mid: "#c0501a", deep: "#2b1a10", hi: "#fff1d6", accent: "#0f6e7a", accent2: "#ffd166", inkLight: "#fff3e0", inkDark: "#24140b" }),
  P("lilac", true, ["romantic", "elegant", "bright"], { bg: "#d9ccf2", bg2: "#eee7fb", mid: "#9d86d9", deep: "#2e2150", hi: "#fff8e7", accent: "#ff7aa2", accent2: "#e0a400", inkLight: "#fffaf2", inkDark: "#24183f" }),
  P("storm", false, ["tense", "nocturne", "plain"], { bg: "#1b2128", bg2: "#2e3945", mid: "#4b5b6b", deep: "#0d1115", hi: "#e8e4da", accent: "#e2b04a", accent2: "#8fb3c9", inkLight: "#eef0ee", inkDark: "#151a1f" }),
  P("rust", false, ["rustic", "warm", "epic"], { bg: "#2a1a14", bg2: "#5a2e1e", mid: "#8c4a2f", deep: "#140c09", hi: "#f4d9a8", accent: "#e0703a", accent2: "#a7c4a0", inkLight: "#f6e8d2", inkDark: "#2a1a14" }),
  P("peach", true, ["warm", "playful", "romantic"], { bg: "#f6c9a8", bg2: "#fbe3d0", mid: "#e8916b", deep: "#3b1e2b", hi: "#fff4ea", accent: "#d9485f", accent2: "#5b7f95", inkLight: "#fff4ea", inkDark: "#34161f" }),
];
