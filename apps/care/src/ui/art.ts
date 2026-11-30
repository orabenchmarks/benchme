import { esc, icon, registerIcons, type Html } from "@benchme/site-ui";

/**
 * Everything on the site that is drawn: its own line icons, the clinicians' avatars (initials, never a photograph of
 * a person), the hero's scene, a front for each clinic and the map block of its page. All of it is inline SVG made
 * here from the brand's colours, the same every time for the same row, and nothing is fetched from anywhere.
 */
registerIcons({
  stethoscope: '<path d="M6 3.500v5.500a4 4 0 0 0 8 0V3.500M5 3.500h2M13 3.500h2"/><path d="M10 13v2a4.500 4.500 0 0 0 9 0v-1.500"/><circle cx="19" cy="11.500" r="2"/>',
  video: '<rect x="3" y="6.500" width="12.500" height="11" rx="2.500"/><path d="m15.500 10.500 5.500-3v9l-5.500-3"/>',
  pill: '<path d="M10.500 20.100a4.670 4.670 0 0 1-6.600-6.600l9.600-9.600a4.670 4.670 0 0 1 6.600 6.600Z"/><path d="m8.700 8.700 6.600 6.600"/>',
  clinic: '<path d="M4.500 20.500v-13l7.500-4 7.500 4v13M3 20.500h18"/><path d="M12 8v5M9.500 10.500h5"/><path d="M10 20.500v-4h4v4"/>',
  pulse: '<path d="M12 20s-7.500-4.600-7.500-10A4.300 4.300 0 0 1 12 7.400 4.300 4.300 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10Z"/><path d="M7.500 12.500h2l1.500-2.500 2 4.500 1.500-2h2"/>',
  drop: '<path d="M12 3.500c3 3.600 5.500 6.600 5.500 9.800a5.500 5.500 0 0 1-11 0c0-3.200 2.500-6.200 5.500-9.800Z"/><path d="M9.500 13.500A2.500 2.500 0 0 0 12 16"/>',
  motion: '<circle cx="14.500" cy="4.800" r="2"/><path d="m6.500 21 3.500-5-2-3.500 3-4.500 3.500 2.500 3.500.500M10 16l4.500 1.500.500 3.500M5.500 10 8 7.500"/>',
  talk: '<path d="M4 6.500A2.500 2.500 0 0 1 6.500 4h11A2.500 2.500 0 0 1 20 6.500v7a2.500 2.500 0 0 1-2.500 2.500H11l-4.500 4v-4A2.500 2.500 0 0 1 4 13.500v-7Z"/><path d="M8.500 9h7M8.500 12h4"/>',
  bloom: '<circle cx="12" cy="9" r="2"/><path d="M12 3a2.800 2.800 0 0 1 2.700 3.500 2.800 2.800 0 0 1 2 4.700 2.800 2.800 0 0 1-4.700 2.300 2.800 2.800 0 0 1-4.700-2.300 2.800 2.800 0 0 1 2-4.700A2.800 2.800 0 0 1 12 3ZM12 14.500V21M12 18.500c1.300-1.500 2.800-2.200 4.500-2.200"/>',
  "id-card": '<rect x="3" y="5.500" width="18" height="13" rx="2.500"/><circle cx="8.500" cy="10.800" r="1.900"/><path d="M5.800 15.800c.4-1.400 1.400-2.200 2.700-2.200s2.300.8 2.700 2.200M14 10h4M14 13.500h3"/>',
  file: '<path d="M6.500 3.500h8l4 4v13h-12v-17Z"/><path d="M14.500 3.500v4h4M9.500 12h6M9.500 15.500h6"/>',
  syringe: '<path d="m17.500 3 3.500 3.500M19 5l-2.500 2.500M14 5.500l4.500 4.500M16 7.500l-8.500 8.500-3 .500.500-3L13.500 5M3 21l2-2"/>',
  language: '<path d="M4 6h9M8.500 4v2M6 6c.5 3.500 3 6 6 7M11.500 6c-.5 3.500-3 6-6.500 7M13 20l4-9 4 9M14.500 17h5"/>',
});

/** A small, steady hash of a row's id: what gives the same clinician the same colours on every page. */
export function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A generator of numbers in [0, 1) from a seed: a map or a clinic front drawn the same way every time. */
function rng(seed: number): () => number {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TONES: readonly { bg: string; shape: string; ink: string }[] = [
  { bg: "#D9EEEA", shape: "#A9D6CE", ink: "#0A3B3A" },
  { bg: "#FBE4D5", shape: "#F3BD9B", ink: "#6B2E12" },
  { bg: "#E4ECF7", shape: "#B9CCEA", ink: "#1E3A66" },
  { bg: "#EFE8DA", shape: "#D9C9A6", ink: "#4A3B17" },
  { bg: "#E3F0DD", shape: "#B7D8A8", ink: "#24481A" },
  { bg: "#EFE3EF", shape: "#D6B8D8", ink: "#4B2550" },
];

export const initialsOf = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0] ?? "")
    .filter((_, i, all) => i === 0 || i === all.length - 1)
    .join("")
    .toUpperCase();

/** A clinician or a patient as a drawn portrait: their initials on a colour that is theirs. Never a photograph. */
export function avatar(name: string, seed: string, cls = "cv-avatar"): Html {
  const tone = TONES[hashOf(seed) % TONES.length]!;
  return `<svg class="${esc(cls)}" viewBox="0 0 80 80" role="img" aria-label="${esc(name)}"><rect width="80" height="80" fill="${tone.bg}"/><circle cx="64" cy="14" r="22" fill="${tone.shape}" opacity=".6"/><path d="M-2 68c13-11 29-13 43-7s25 4 41-6v27H-2Z" fill="${tone.shape}" opacity=".7"/><text x="40" y="50" text-anchor="middle" font-size="27" font-weight="700" letter-spacing="1" fill="${tone.ink}">${esc(initialsOf(name))}</text></svg>`;
}

/** An icon in a soft tile: what a specialty, a service or a step is shown with. */
export const glyph = (name: string, tone: "teal" | "warm" | "plain" = "teal"): Html => `<span class="cv-glyph cv-glyph--${tone}">${icon(name)}</span>`;

const tree = (x: number, y: number, s: number, fill: string): string =>
  `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-3" y="0" width="6" height="34" rx="3" fill="#0A3B3A"/><ellipse cx="0" cy="-18" rx="26" ry="34" fill="${fill}"/><path d="M0 4v-30M0-8l10-10M0-16l-9-9" stroke="#0A3B3A" stroke-width="2.200" stroke-linecap="round" fill="none" opacity=".35"/></g>`;

/** The hero's scene: a clinic on a calm morning. Decorative: the words beside it say everything it does. */
export function heroScene(): Html {
  const windows = [0, 1, 2, 3].flatMap((c) => [0, 1].map((r) => `<rect x="${228 + c * 52}" y="${246 + r * 58}" width="32" height="38" rx="6" fill="${(c + r) % 3 === 0 ? "#FCE6D6" : "#CFE7E3"}"/>`)).join("");
  return `<svg class="cv-scene" viewBox="0 0 640 560" aria-hidden="true" focusable="false">
<defs><clipPath id="cv-scene-blob"><path d="M92 300C70 170 170 60 320 54s268 84 262 232-104 232-262 236S112 428 92 300Z"/></clipPath></defs>
<path d="M92 300C70 170 170 60 320 54s268 84 262 232-104 232-262 236S112 428 92 300Z" fill="#E3F1EE"/>
<circle cx="486" cy="150" r="54" fill="#F7C3A2"/><circle cx="486" cy="150" r="78" fill="#F7C3A2" opacity=".28"/>
<path d="M150 178c0-13 10-23 23-23 5-17 21-28 39-28 22 0 40 17 42 39 12 1 21 11 21 23 0 13-10 23-23 23h-79c-13 0-23-10-23-23Z" fill="#fff" transform="translate(-8 -22)"/>
<path d="M392 108c0-9 7-16 16-16 4-12 15-20 28-20 16 0 28 12 30 27 8 1 15 8 15 17 0 9-7 16-16 16h-57c-9 0-16-7-16-16Z" fill="#fff" opacity=".9" transform="translate(96 150) scale(.7)"/>
<g clip-path="url(#cv-scene-blob)"><path d="M60 430c60-52 130-74 208-66 92 10 124 52 210 44 48-4 82-22 110-44v130H60Z" fill="#C5E3DD"/>
<path d="M40 470c70-30 150-40 240-30s190 24 330-6v126H40Z" fill="#A9D6CE"/><path d="M296 430h52l34 96H262Z" fill="#fff" opacity=".7"/></g>
${tree(150, 396, 1.2, "#2E8C83")}${tree(112, 432, 0.8, "#6FBDB0")}${tree(512, 392, 1.05, "#6FBDB0")}${tree(548, 426, 0.75, "#2E8C83")}
<rect x="196" y="214" width="252" height="216" rx="14" fill="#fff"/><rect x="196" y="214" width="252" height="216" rx="14" fill="none" stroke="#0A3B3A" stroke-opacity=".08" stroke-width="2"/>
<path d="M184 222a14 14 0 0 1 14-14h248a14 14 0 0 1 14 14v8H184Z" fill="#0E5A57"/>
${windows}
<rect x="296" y="362" width="52" height="68" rx="8" fill="#0E5A57"/><path d="M322 362v68" stroke="#fff" stroke-opacity=".5" stroke-width="2"/><circle cx="314" cy="398" r="2.500" fill="#F7C3A2"/><circle cx="330" cy="398" r="2.500" fill="#F7C3A2"/>
<path d="M284 362h76l8 -14h-92Z" fill="#F2A277"/>
<g transform="translate(300 150)"><rect width="44" height="44" rx="13" fill="#0E5A57"/><path d="M22 9.500a4.200 4.200 0 0 1 4.200 4.200v4.100h4.100a4.200 4.200 0 0 1 0 8.400h-4.100v4.100a4.200 4.200 0 0 1-8.400 0v-4.100h-4.100a4.200 4.200 0 0 1 0-8.400h4.100v-4.100A4.200 4.200 0 0 1 22 9.500Z" fill="#fff"/><rect x="20" y="44" width="4" height="20" fill="#0A3B3A"/></g>
<g fill="#F2A277"><circle cx="220" cy="448" r="5"/><circle cx="236" cy="456" r="4"/><circle cx="424" cy="450" r="5"/><circle cx="408" cy="460" r="4"/></g>
<g fill="none" stroke="#0E5A57" stroke-width="2.200" stroke-linecap="round"><path d="M220 453v10M236 460v8M424 455v10M408 464v8"/></g>
</svg>`;
}

const FACADES = ["#FFFFFF", "#F6EFE3", "#EAF3F1", "#FBF0E8"] as const;
const ROOFS = ["#0E5A57", "#2E8C83", "#0A3B3A"] as const;
const AWNINGS = ["#F2A277", "#F7C3A2", "#6FBDB0"] as const;

/** A clinic's front, drawn: the same building for the same clinic every time, no two neighbours alike, its name over the door. */
export function clinicFront(id: string, label: string, sign = ""): Html {
  const r = rng(hashOf(id));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(r() * items.length)] as T;
  const [facade, roof, awning] = [pick(FACADES), pick(ROOFS), pick(AWNINGS)];
  const floors = 2 + Math.floor(r() * 2);
  const cols = 4 + Math.floor(r() * 3);
  const w = cols * 44 + 28;
  // Short enough that the roof stays in the picture when a card crops it to two by one.
  const h = floors * 46 + 66;
  const x = Math.round((480 - w) / 2 + (r() - 0.5) * 40);
  const y = 250 - h;
  const pitched = floors === 2 && r() < 0.5;
  const door = Math.floor(cols / 2);
  const tall = r() < 0.5;
  let cells = "";
  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const [cx, cy] = [x + 20 + c * 44, y + 18 + f * 46];
      if (f === floors - 1 && Math.abs(c - door) <= 1) continue;
      const wh = f === floors - 1 ? 40 : tall ? 32 : 28;
      const warm = r() < 0.22;
      cells += `<rect x="${cx}" y="${cy}" width="28" height="${wh}" rx="5" fill="${warm ? "#FCE6D6" : "#CFE7E3"}"/><path d="M${cx + 14} ${cy + 3}v${wh - 6}M${cx + 3} ${cy + wh / 2}h22" stroke="${facade}" stroke-width="2" opacity=".85"/>${r() < 0.3 ? `<rect x="${cx - 2}" y="${cy + wh - 3}" width="32" height="5" rx="2.500" fill="#2E8C83" opacity=".55"/>` : ""}`;
    }
  }
  // The ground floor's middle: a glass entrance under a canopy, the sign above it.
  const ex = x + 20 + (door - 1) * 44 - 6;
  const ew = 44 * 2 + 40;
  const ey = 250 - 58;
  const entrance = `<rect x="${ex}" y="${ey}" width="${ew}" height="58" rx="4" fill="#BFDDD8"/><path d="M${ex + ew / 2} ${ey}v58M${ex + ew / 4} ${ey}v58M${ex + (3 * ew) / 4} ${ey}v58" stroke="#fff" stroke-width="2.500" opacity=".8"/><rect x="${ex + ew / 2 - 18}" y="${ey + 10}" width="36" height="48" rx="3" fill="#0E5A57"/><path d="M${ex + ew / 2} ${ey + 10}v48" stroke="#BFDDD8" stroke-width="2"/>
<path d="M${ex - 10} ${ey}h${ew + 20}l-6 -12h-${ew + 8}Z" fill="${awning}"/>`;
  const signText = sign ? `<rect x="${ex - 6}" y="${ey - 36}" width="${ew + 12}" height="20" rx="5" fill="#0E5A57"/><text x="${ex + ew / 2}" y="${ey - 22}" text-anchor="middle" font-size="10.500" font-weight="700" letter-spacing="1.600" fill="#fff">${esc(sign.toUpperCase())}</text>` : "";
  const top = pitched ? `<path d="M${x - 10} ${y + 2}L${x + w / 2} ${y - 36}L${x + w + 10} ${y + 2}Z" fill="${roof}"/>` : `<rect x="${x - 8}" y="${y - 12}" width="${w + 16}" height="16" rx="6" fill="${roof}"/>`;
  const sky = pick(["#E3F1EE", "#EEF4FB", "#FBF1E9"] as const);
  const lamp = (lx: number) => `<path d="M${lx} 252v-58" stroke="#0A3B3A" stroke-width="3" stroke-linecap="round"/><path d="M${lx} 196c0-6 10-8 14-4" stroke="#0A3B3A" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="${lx + 15}" cy="196" r="4" fill="#F7C3A2"/>`;
  const planter = (px: number) => `<rect x="${px}" y="236" width="26" height="16" rx="3" fill="#0E5A57" opacity=".85"/><circle cx="${px + 7}" cy="232" r="8" fill="#2E8C83"/><circle cx="${px + 18}" cy="230" r="9" fill="#6FBDB0"/>`;
  return `<svg class="cv-front" viewBox="0 0 480 300" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid slice"><rect width="480" height="300" fill="${sky}"/><circle cx="${Math.round(60 + r() * 360)}" cy="${Math.round(50 + r() * 30)}" r="26" fill="#F7C3A2" opacity=".75"/>
<path d="M0 232c80-22 150-26 240-16s170 8 240-12v96H0Z" fill="#C5E3DD"/><rect y="250" width="480" height="50" fill="#A9D6CE"/><rect y="262" width="480" height="38" fill="#97CBC2"/><path d="M0 281h480" stroke="#fff" stroke-width="3" stroke-dasharray="22 18" opacity=".7"/>
${tree(Math.round(x - 34), 216, 0.9, "#2E8C83")}${tree(Math.round(x + w + 36), 222, 0.75, "#6FBDB0")}
<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${facade}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="none" stroke="#0A3B3A" stroke-opacity=".1" stroke-width="2"/>${top}${cells}${entrance}${signText}
${planter(ex - 40)}${planter(ex + ew + 14)}${lamp(Math.round(x + w + 62 > 470 ? x - 70 : x + w + 62))}
<g transform="translate(${x + w - 4} ${y + 22})"><rect x="0" y="12" width="10" height="4" fill="#0A3B3A"/><rect x="8" width="30" height="30" rx="9" fill="#fff" stroke="#0A3B3A" stroke-opacity=".12" stroke-width="2"/><g transform="translate(8 0)"><path d="M15 6.500a2.900 2.900 0 0 1 2.900 2.900v2.700h2.700a2.900 2.900 0 0 1 0 5.800h-2.700v2.700a2.900 2.900 0 0 1-5.800 0v-2.700H9.400a2.900 2.900 0 0 1 0-5.800h2.700V9.400A2.900 2.900 0 0 1 15 6.500Z" fill="#0E5A57"/></g></g>
</svg>`;
}

/**
 * Where a clinic is, as a drawn map: streets, a park, a stretch of water and a pin. A picture of a neighbourhood,
 * not a survey of one: it is drawn from the clinic's id, the same every time, and no map tiles are fetched.
 */
export function mapBlock(clinic: { id: string; name: string; neighbourhood: string; address: string }): Html {
  const r = rng(hashOf(`map ${clinic.id}`));
  const street = clinic.address.replace(/^\d+\s+/, "");
  const lines: string[] = [];
  const tilt = (r() - 0.5) * 60;
  for (let i = 0; i < 7; i++) {
    const y = 30 + i * 56 + (r() - 0.5) * 22;
    lines.push(`<path d="M-20 ${y.toFixed(0)}L820 ${(y + tilt).toFixed(0)}" stroke="#fff" stroke-width="${i === 3 ? 0 : r() < 0.3 ? 12 : 7}"/>`);
  }
  for (let i = 0; i < 9; i++) {
    const x = 20 + i * 96 + (r() - 0.5) * 40;
    lines.push(`<path d="M${x.toFixed(0)} -20L${(x - tilt * 0.6).toFixed(0)} 400" stroke="#fff" stroke-width="${r() < 0.3 ? 12 : 7}"/>`);
  }
  const mainY = 30 + 3 * 56;
  const [px, py] = [120 + r() * 160, 40 + r() * 60];
  const waterLeft = r() < 0.5;
  const water = waterLeft ? `<path d="M-20 300c90-30 150 20 240 0s120-60 200-40v160H-20Z" fill="#CFE4EC" stroke="#fff" stroke-width="6"/>` : `<path d="M560 -20c-30 80 30 130 10 210s40 130 20 220h250V-20Z" fill="#CFE4EC" stroke="#fff" stroke-width="6"/>`;
  return `<figure class="cv-map"><svg viewBox="0 0 800 380" role="img" aria-label="Map: ${esc(clinic.name)}, ${esc(clinic.address)}, ${esc(clinic.neighbourhood)}" preserveAspectRatio="xMidYMid slice">
<rect width="800" height="380" fill="#EAF2EF"/>
<g fill="none" stroke-linecap="round">${lines.join("")}</g>${water}
<rect x="${px.toFixed(0)}" y="${py.toFixed(0)}" width="${(150 + r() * 70).toFixed(0)}" height="${(90 + r() * 40).toFixed(0)}" rx="26" fill="#D3EBD6" stroke="#fff" stroke-width="6" transform="rotate(${(tilt / 14).toFixed(1)} ${px.toFixed(0)} ${py.toFixed(0)})"/>
<g fill="none" stroke-linecap="round"><path d="M-20 ${mainY}L820 ${(mainY + tilt).toFixed(0)}" stroke="#FBDCC8" stroke-width="18"/><path d="M-20 ${mainY}L820 ${(mainY + tilt).toFixed(0)}" stroke="#fff" stroke-width="2" stroke-dasharray="14 14"/></g>
<text x="560" y="${(mainY + tilt * 0.7 - 16).toFixed(0)}" font-size="13" font-weight="600" letter-spacing="1.500" fill="#8A5A3C" transform="rotate(${(Math.atan2(tilt, 840) * 57.3).toFixed(1)} 560 ${(mainY + tilt * 0.7).toFixed(0)})">${esc(street.toUpperCase())}</text>
<text x="${(px + 20).toFixed(0)}" y="${(py + 52).toFixed(0)}" font-size="12" font-weight="600" letter-spacing="1.200" fill="#3F7A4A" opacity=".8">${esc(clinic.neighbourhood.toUpperCase())} GREEN</text>
<g transform="translate(400 ${(mainY + tilt * 0.5 - 8).toFixed(0)})"><ellipse cx="0" cy="6" rx="16" ry="5" fill="#0A3B3A" opacity=".18"/><path d="M0 4c-12-16-22-26-22-40a22 22 0 0 1 44 0c0 14-10 24-22 40Z" fill="#0E5A57"/><circle cx="0" cy="-36" r="12" fill="#fff"/><path d="M0-43v14M-7-36h14" stroke="#0E5A57" stroke-width="4" stroke-linecap="round"/></g>
</svg><figcaption>${icon("pin", "icon icon--sm")}<span><strong>${esc(clinic.address)}</strong>, ${esc(clinic.neighbourhood)}</span></figcaption></figure>`;
}

/** A person drawn as shapes, head and shoulders: no face, nobody in particular. */
function figure(skin: string, coat: string, hair: string, collar: boolean): Html {
  return `<svg class="cv-figure" viewBox="0 0 120 120" aria-hidden="true" focusable="false"><circle cx="60" cy="60" r="60" fill="#DCEFEB"/><path d="M18 120c2-26 19-40 42-40s40 14 42 40Z" fill="${coat}"/>${collar ? `<path d="M48 82l12 16 12-16" fill="#fff"/><path d="M44 84c-2 10 2 18 8 22" stroke="#DCEFEB" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="52" cy="108" r="3.500" fill="#DCEFEB"/>` : ""}<rect x="52" y="64" width="16" height="16" rx="6" fill="${skin}"/><circle cx="60" cy="50" r="19" fill="${skin}"/><path d="M41 49c0-13 8-21 19-21s19 7 19 19c-6-6-14-8-22-7-6 1-11 4-16 9Z" fill="${hair}"/></svg>`;
}

/** A video visit, drawn as the screen a patient sees: the clinician's tile, their own, and the three buttons. */
export function videoScreen(): Html {
  return `<div class="cv-screen" aria-hidden="true"><div class="cv-screen__bar"><span></span><span></span><span></span><em>Video visit</em></div>
<div class="cv-screen__stage"><div class="cv-screen__main">${figure("#F7C3A2", "#2E8C83", "#0A3B3A", true)}<span class="cv-screen__name">Your clinician</span></div><div class="cv-screen__self">${figure("#FBE4D5", "#B9CCEA", "#1E3A66", false)}</div></div>
<div class="cv-screen__controls"><span>${icon("video", "icon icon--sm")}</span><span>${icon("talk", "icon icon--sm")}</span><span class="cv-screen__end">${icon("phone", "icon icon--sm")}</span></div></div>`;
}
