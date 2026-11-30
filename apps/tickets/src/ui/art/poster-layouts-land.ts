import { type ArtLayout, cx, inkOf, linear, place, radial, ridge, sky, unit } from "./poster-canvas.js";
import { motifById, type Motif } from "./poster-motifs.js";
import { mix, n } from "./poster-rng.js";

const FIGURE = motifById("figure") as Motif;
/** What belongs in a sky rather than on the ground. */
const SKY = new Set(["kite", "comet", "balloon", "plane", "bird", "moon", "eclipse", "star", "satellite", "lantern", "moth", "snowflake", "bolt"]);
/** What stands on a shore when the title names nothing that could. */
const SHORE = ["figure", "ferry", "tree", "lighthouse", "sailboat"].map((id) => motifById(id) as Motif);
/** What can stand at a waterline and be mirrored in it. */
const AFLOAT = new Set(["ferry", "sailboat", "tree", "lighthouse", "house", "mill", "figure", "bell", "mountain", "volcano", "otter", "penguin", "lantern", "candle", "eyes"]);

/** Landscapes: a sun over hills, cut paper, a forest in fog, still water, a city at night, a neon grid, deep space. */

const horizon: ArtLayout = {
  id: "horizon",
  tags: ["warm", "epic", "rustic", "romantic"],
  pal: "any",
  tone: (p, z) => (z === "top" ? p.bg : p.deep),
  draw(c) {
    const { W, H, st, p, r } = c;
    const hy = st.y + st.h * r.range(0.6, 0.72);
    const R = unit(st) * r.range(0.24, 0.34);
    const sx = c.wide ? st.x + st.w * r.range(0.45, 0.6) : cx(st) + st.w * r.range(-0.16, 0.16);
    const sy = hy - R * r.range(0.1, 0.55);
    const night = !p.light && r.chance(0.45);
    const disc = night ? p.hi : p.light ? p.accent : p.hi;
    let s = sky(c, p.bg, mix(p.bg2, disc, night ? 0.08 : 0.3), hy / H);
    s += `<circle cx="${n(sx)}" cy="${n(sy)}" r="${n(R * 2.4)}" fill="${radial(c, "glow", [[0, disc, 0.32], [1, disc, 0]])}"/>`;
    if (!night && r.chance(0.5)) {
      const mid = c.id("cut");
      let bars = "";
      for (let i = 0; i < 6; i++) bars += `<rect x="${n(sx - R)}" y="${n(sy + R * (0.1 + i * 0.16))}" width="${n(R * 2)}" height="${n(R * (0.025 + i * 0.022))}" fill="#000"/>`;
      c.defs.push(`<mask id="${mid}"><rect width="${W}" height="${H}" fill="#fff"/>${bars}</mask>`);
      s += `<circle cx="${n(sx)}" cy="${n(sy)}" r="${n(R)}" fill="${linear(c, "sun", [0, 0], [0, 1], [[0, mix(disc, "#ffffff", 0.25)], [1, p.light ? mix(p.accent, p.deep, 0.15) : p.accent]])}" mask="url(#${mid})"/>`;
    } else s += `<circle cx="${n(sx)}" cy="${n(sy)}" r="${n(R)}" fill="${disc}"/>`;
    const layers = 4;
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1);
      const y = hy + (H - hy) * (i * 0.2) - (i === 0 ? R * 0.1 : 0);
      const col = mix(mix(p.mid, p.bg2, 0.35), p.deep, t);
      s += ridge(c, y, (H - hy) * (0.05 + t * 0.06), c.wide ? 5 + i : 3 + i, col);
    }
    if (r.chance(0.6)) {
      const fx = sx + r.range(-1, 1) * R * 1.3;
      s += place(c.motif.id === "tree" ? c.motif : FIGURE, inkOf(p.deep, p.hi, p.bg), fx, hy + (H - hy) * 0.13 - unit(st) * 0.05, unit(st) * 0.12);
    }
    if (r.chance(0.6)) {
      let birds = "";
      for (let i = 0; i < r.int(3, 6); i++) {
        const bx = sx + r.range(-R * 2, R * 2);
        const by = sy - R * r.range(0.6, 1.6);
        const w = r.range(5, 9) * (c.wide ? 1.6 : 1);
        birds += `M${n(bx - w)},${n(by)}q${n(w / 2)},${n(-w / 2)} ${n(w)},0q${n(w / 2)},${n(-w / 2)} ${n(w)},0`;
      }
      s += `<path d="${birds}" fill="none" stroke="${p.deep}" stroke-width="1.6"/>`;
    }
    return s;
  },
};

const papercut: ArtLayout = {
  id: "papercut",
  tags: ["bright", "playful", "rustic"],
  pal: "any",
  tone: (p, z) => (z === "top" ? p.bg2 : p.deep),
  draw(c) {
    const { W, H, st, p, r } = c;
    const sh = c.id("ds");
    c.defs.push(`<filter id="${sh}" x="-5%" y="-10%" width="110%" height="120%"><feDropShadow dx="0" dy="-3" stdDeviation="3.5" flood-color="#000" flood-opacity=".38"/></filter>`);
    let s = sky(c, p.bg2, p.bg);
    const R = unit(st) * r.range(0.16, 0.22);
    const mx = cx(st) + st.w * r.range(-0.25, 0.25);
    const my = st.y + st.h * r.range(0.18, 0.32);
    s += `<circle cx="${n(mx)}" cy="${n(my)}" r="${n(R)}" fill="${p.hi}" filter="url(#${sh})"/>`;
    for (let i = 0; i < 14; i++) {
      const x = r.range(0, W);
      const y = r.range(c.calmTop, st.y + st.h * 0.45);
      const k = r.range(1.4, 3.2) * (c.wide ? 1.5 : 1);
      s += `<path d="M${n(x)},${n(y - k * 2)}L${n(x + k * 0.6)},${n(y - k * 0.6)}L${n(x + k * 2)},${n(y)}L${n(x + k * 0.6)},${n(y + k * 0.6)}L${n(x)},${n(y + k * 2)}L${n(x - k * 0.6)},${n(y + k * 0.6)}L${n(x - k * 2)},${n(y)}L${n(x - k * 0.6)},${n(y - k * 0.6)}Z" fill="${p.hi}" opacity=".8"/>`;
    }
    const cols = [mix(p.bg, p.mid, 0.45), p.mid, p.light ? p.accent2 : mix(p.mid, p.deep, 0.45), mix(p.accent2, p.deep, 0.35), p.deep];
    const top = st.y + st.h * 0.42;
    const flies = SKY.has(c.motif.id);
    const ms = unit(st) * (flies ? 0.26 : 0.3);
    const mxm = c.wide ? st.x + st.w * 0.7 : mx > cx(st) ? cx(st) - st.w * 0.22 : cx(st) + st.w * 0.22;
    if (flies) s += place(c.motif, inkOf(p.light ? p.deep : p.hi, p.light ? p.accent : p.accent2, p.bg), mxm, my + R * 0.4, ms, ` filter="url(#${sh})"`);
    cols.forEach((col, i) => {
      const y = top + (H - top) * i * 0.17;
      s += ridge(c, y, 16 + i * 4, c.wide ? 4 + i : 2 + (i % 2), col, ` filter="url(#${sh})"`);
      if (i === 2 && !flies) s += place(c.motif, inkOf(mix(col, p.deep, 0.5), p.hi, col), mxm, y - ms * 0.42, ms, ` filter="url(#${sh})"`);
      if (i === 1 || i === 3) {
        for (let t = 0; t < (c.wide ? 6 : 3); t++) {
          const x = r.range(0, W);
          const h = r.range(30, 56) * (c.wide ? 1.4 : 1);
          s += `<path d="M${n(x)},${n(y - h)}L${n(x + h * 0.32)},${n(y + 6)}L${n(x - h * 0.32)},${n(y + 6)}Z" fill="${mix(col, p.deep, 0.35)}" filter="url(#${sh})"/>`;
        }
      }
    });
    return s;
  },
};

const forest: ArtLayout = {
  id: "forest",
  tags: ["eerie", "rustic", "tense", "nocturne"],
  pal: "dark",
  tone: (p) => p.deep,
  draw(c) {
    const { W, H, st, p, r } = c;
    const fog = mix(p.bg2, p.hi, 0.22);
    let s = sky(c, p.deep, mix(p.bg2, p.hi, 0.12));
    const gy = st.y + st.h * r.range(0.7, 0.8);
    if (r.chance(0.6)) s += `<circle cx="${n(cx(st) + st.w * r.range(-0.2, 0.2))}" cy="${n(st.y + st.h * 0.3)}" r="${n(unit(st) * 0.2)}" fill="${p.hi}" opacity=".85"/>`;
    const rows: [number, number, string, number][] = [
      [c.wide ? 30 : 13, 0.5, mix(fog, p.mid, 0.4), 0.55],
      [c.wide ? 18 : 8, 1, mix(p.mid, p.deep, 0.35), 0.9],
      [c.wide ? 9 : 4, 2.2, p.deep, 1],
    ];
    rows.forEach(([count, w, col, op], i) => {
      let d = "";
      for (let t = 0; t < count; t++) {
        const x = (t + r.range(0.1, 0.9)) * (W / count);
        const tw = (c.wide ? 9 : 5) * w * r.range(0.6, 1.4);
        const base = gy + i * 14;
        d += `M${n(x - tw * 0.55)},${n(base)}L${n(x - tw * 0.4)},-10H${n(x + tw * 0.4)}L${n(x + tw * 0.55)},${n(base)}Z`;
      }
      s += `<path d="${d}" fill="${col}" opacity="${op}"/>`;
      if (i < 2) s += `<rect y="${n(gy - st.h * 0.28 + i * 30)}" width="${W}" height="${n(st.h * 0.3)}" fill="${linear(c, `fog${i}`, [0, 0], [0, 1], [[0, fog, 0], [0.55, fog, 0.32], [1, fog, 0]])}"/>`;
    });
    s += `<path d="M0,${n(gy + 22)}Q${n(W / 2)},${n(gy + 4)} ${W},${n(gy + 22)}V${H}H0Z" fill="${p.deep}"/>`;
    const m = c.motif.id === "eyes" || c.motif.id === "figure" || c.motif.id === "lantern" || c.motif.id === "owl" ? c.motif : null;
    if (m) s += place(m, inkOf(p.deep, p.hi, p.bg), cx(st) + st.w * r.range(-0.12, 0.12), gy - unit(st) * 0.12, unit(st) * 0.3);
    else if (p.tags.includes("eerie")) s += `<ellipse cx="${n(cx(st))}" cy="${n(gy - 30)}" rx="3.2" ry="2" fill="${p.hi}"/><ellipse cx="${n(cx(st) + 14)}" cy="${n(gy - 30)}" rx="3.2" ry="2" fill="${p.hi}"/>`;
    else s += place(FIGURE, inkOf(p.deep, p.hi, p.bg), cx(st) + st.w * r.range(-0.15, 0.15), gy - unit(st) * 0.08, unit(st) * 0.2);
    return s + `<rect width="${W}" height="${n(H * 0.35)}" fill="${linear(c, "canopy", [0, 0], [0, 1], [[0, p.deep, 0.95], [1, p.deep, 0]])}"/>`;
  },
};

const lake: ArtLayout = {
  id: "lake",
  tags: ["eerie", "romantic", "nocturne", "rustic"],
  pal: "any",
  tone: (p, z) => (z === "top" ? p.bg : mix(p.bg, p.deep, 0.75)),
  draw(c) {
    const { W, H, st, p, r } = c;
    const hy = st.y + st.h * r.range(0.56, 0.64);
    const R = unit(st) * r.range(0.12, 0.2);
    const sx = cx(st) + st.w * r.range(-0.22, 0.22);
    const sy = hy - st.h * r.range(0.25, 0.38);
    let s = sky(c, p.bg, mix(p.bg2, p.hi, 0.15), hy / H);
    s += `<circle cx="${n(sx)}" cy="${n(sy)}" r="${n(R * 3)}" fill="${radial(c, "halo", [[0, p.hi, 0.25], [1, p.hi, 0]])}"/><circle cx="${n(sx)}" cy="${n(sy)}" r="${n(R)}" fill="${p.hi}"/>`;
    s += `<rect y="${n(hy)}" width="${W}" height="${n(H - hy)}" fill="${linear(c, "water", [0, 0], [0, 1], [[0, mix(p.bg2, p.deep, 0.35)], [1, mix(p.bg, p.deep, 0.75)]])}"/>`;
    let rip = "";
    for (let i = 0; i < 16; i++) {
      const y = hy + (i + 1) * ((H - hy) * 0.045) * (1 + i * 0.12);
      if (y > H - c.calmBot - 6) break;
      const w = R * r.range(0.6, 1.5) * (1 + i * 0.08);
      rip += `M${n(sx - w / 2 + r.range(-6, 6))},${n(y)}h${n(w)}`;
    }
    s += `<path d="${rip}" stroke="${p.hi}" stroke-width="${c.wide ? 3 : 2}" opacity=".55" stroke-linecap="round"/>`;
    const shore: [number, number][] = [];
    for (let i = 0; i <= 12; i++) shore.push([(i / 12) * W, hy - r.range(4, st.h * 0.06) * (i % 3 === 0 ? 1.6 : 1)]);
    const line = shore.map(([x, y]) => `L${n(x)},${n(y)}`).join("");
    const mirror = shore.map(([x, y]) => `L${n(x)},${n(2 * hy - y)}`).join("");
    s += `<path d="M0,${n(hy)}${line}L${W},${n(hy)}Z" fill="${p.deep}"/><path d="M0,${n(hy)}${mirror}L${W},${n(hy)}Z" fill="${p.deep}" opacity=".45"/>`;
    const m = AFLOAT.has(c.motif.id) ? c.motif : r.pick(SHORE);
    const size = unit(st) * (m.id === "tree" || m.id === "mountain" ? 0.34 : 0.26);
    const mx = cx(st) + st.w * r.range(-0.18, 0.18) * (c.wide ? 1 : 0.6);
    const ink = inkOf(p.deep, p.hi, p.bg2);
    s += place(m, ink, mx, hy - size * 0.46, size);
    s += `<g transform="translate(0 ${n(2 * hy)}) scale(1 -1)" opacity=".3">${place(m, ink, mx, hy - size * 0.46, size)}</g>`;
    return s;
  },
};

const skyline: ArtLayout = {
  id: "skyline",
  tags: ["nocturne", "neon", "romantic"],
  pal: "dark",
  tone: (p, z) => (z === "top" ? p.bg : p.deep),
  draw(c) {
    const { W, H, st, p, r } = c;
    const base = st.y + st.h * r.range(0.82, 0.9);
    let s = sky(c, p.bg, mix(p.bg2, p.accent, 0.18), base / H);
    if (r.chance(0.5)) s += `<circle cx="${n(cx(st) + st.w * r.range(-0.3, 0.3))}" cy="${n(st.y + st.h * 0.22)}" r="${n(unit(st) * 0.09)}" fill="${p.hi}"/>`;
    else {
      for (let i = 0; i < 3; i++) {
        const x = r.range(W * 0.15, W * 0.85);
        const a = r.range(-0.5, 0.5);
        s += `<path d="M${n(x)},${n(base)}L${n(x + Math.sin(a) * H - 30)},${n(base - Math.cos(a) * H)}h60Z" fill="${p.hi}" opacity=".09"/>`;
      }
    }
    const drawRow = (col: string, hMin: number, hMax: number, lit: number, win: string) => {
      let b = "";
      let w = "";
      let x = -10;
      let count = 0;
      while (x < W) {
        const bw = r.range(24, 52) * (c.wide ? 1.5 : 1);
        const bh = st.h * r.range(hMin, hMax);
        b += `M${n(x)},${n(base)}V${n(base - bh)}h${n(bw)}V${n(base)}Z`;
        if (r.chance(0.3)) b += `M${n(x + bw * 0.45)},${n(base - bh)}v${n(-bh * 0.12)}h2V${n(base - bh)}Z`;
        const cols = Math.floor(bw / 9);
        for (let row = base - bh + 8; row < base - 8; row += 11) {
          for (let k = 0; k < cols; k++) {
            if (count < (c.wide ? 170 : 130) && r.chance(lit)) {
              w += `M${Math.round(x + 4 + k * 9)} ${Math.round(row)}h4v6h-4z`;
              count++;
            }
          }
        }
        x += bw + r.range(0, 6);
      }
      return `<path d="${b}" fill="${col}"/><path d="${w}" fill="${win}"/>`;
    };
    s += drawRow(mix(p.mid, p.bg, 0.35), 0.42, 0.72, 0.1, mix(p.hi, p.mid, 0.5));
    s += drawRow(p.deep, 0.22, 0.5, 0.2, p.hi);
    s += `<rect y="${n(base)}" width="${W}" height="${n(H - base)}" fill="${p.deep}"/>`;
    return s;
  },
};

const synth: ArtLayout = {
  id: "synth",
  tags: ["neon", "epic", "loud"],
  pal: "dark",
  tone: (p) => mix(p.deep, p.bg, 0.3),
  draw(c) {
    const { W, H, st, p, r } = c;
    const hy = st.y + st.h * r.range(0.56, 0.64);
    const R = unit(st) * r.range(0.28, 0.36);
    const sx = c.wide ? st.x + st.w * 0.5 : cx(st);
    let s = sky(c, p.bg, mix(p.bg2, p.hi, 0.25), hy / H);
    const mk = c.id("stripes");
    let bars = "";
    for (let i = 0; i < 7; i++) bars += `<rect x="0" y="${n(hy - R * 0.62 + i * R * 0.13)}" width="${W}" height="${n(R * (0.018 + i * 0.016))}" fill="#000"/>`;
    c.defs.push(`<mask id="${mk}"><rect width="${W}" height="${H}" fill="#fff"/>${bars}</mask>`);
    s += `<circle cx="${n(sx)}" cy="${n(hy - R * 0.35)}" r="${n(R)}" fill="${linear(c, "sun", [0, 0], [0, 1], [[0, p.accent2 === p.hi ? p.accent : p.hi], [1, p.accent]])}" mask="url(#${mk})"/>`;
    let m = `M0,${n(hy)}`;
    for (let x = 0; x <= W; x += W / 14) m += `L${n(x)},${n(hy - r.range(4, st.h * 0.12) * (Math.abs(x - sx) > R ? 1 : 0.4))}`;
    s += `<path d="${m}L${W},${n(hy)}Z" fill="${mix(p.deep, p.bg2, 0.2)}" stroke="${p.accent}" stroke-width="1.2" stroke-opacity=".6"/>`;
    s += `<rect y="${n(hy)}" width="${W}" height="${n(H - hy)}" fill="${p.deep}"/>`;
    let g = "";
    for (let i = 1; i <= 12; i++) {
      const y = hy + (H - hy) * (i / 12) ** 2;
      g += `M0,${n(y)}H${W}`;
    }
    for (let i = -14; i <= 14; i++) g += `M${n(sx + i * (W / 28) * 0.25)},${n(hy)}L${n(sx + i * (W / 28) * 2.6)},${H}`;
    s += `<path d="${g}" stroke="${p.accent}" stroke-width="1.3" opacity=".75"/>`;
    s += `<rect y="${n(hy)}" width="${W}" height="${n((H - hy) * 0.4)}" fill="${linear(c, "haze", [0, 0], [0, 1], [[0, p.hi, 0.35], [1, p.hi, 0]])}"/>`;
    return s;
  },
};

const cosmos: ArtLayout = {
  id: "cosmos",
  tags: ["cosmic", "epic", "bright"],
  pal: "dark",
  tone: (p, z) => (z === "top" ? p.bg : p.deep),
  draw(c) {
    const { W, H, st, p, r } = c;
    let s = `<rect width="${W}" height="${H}" fill="${p.bg}"/>`;
    s += `<ellipse cx="${n(cx(st) + st.w * r.range(-0.3, 0.3))}" cy="${n(st.y + st.h * 0.35)}" rx="${n(st.w * 0.6)}" ry="${n(st.h * 0.3)}" fill="${radial(c, "neb", [[0, p.accent2, 0.3], [1, p.accent2, 0]])}"/>`;
    let stars = "";
    for (let i = 0; i < (c.wide ? 150 : 90); i++) {
      const rr = r.chance(0.08) ? r.range(1.2, 1.9) : r.range(0.35, 0.95);
      stars += `<circle cx="${n(r.range(0, W))}" cy="${n(r.range(0, H * 0.85))}" r="${n(rr)}" opacity="${n(r.range(0.35, 1))}"/>`;
    }
    s += `<g fill="${p.hi}">${stars}</g>`;
    const R = c.wide ? W * 0.55 : W * r.range(1.0, 1.3);
    const px = c.wide ? st.x + st.w * 0.62 : cx(st) + r.range(-60, 60);
    const py = H - c.calmBot * 0.55 + R * (c.wide ? 0.78 : 0.86);
    s += `<circle cx="${n(px)}" cy="${n(py)}" r="${n(R * 1.06)}" fill="${radial(c, "atmo", [[0.9, p.accent, 0.5], [1, p.accent, 0]])}"/>`;
    s += `<circle cx="${n(px)}" cy="${n(py)}" r="${n(R)}" fill="${linear(c, "planet", [0, 0], [0, 1], [[0, mix(p.mid, p.accent, 0.25)], [0.08, p.deep], [1, p.deep]])}"/>`;
    if (r.chance(0.5)) {
      const mR = unit(st) * 0.07;
      s += `<circle cx="${n(cx(st) + st.w * r.range(-0.3, 0.3))}" cy="${n(st.y + st.h * r.range(0.15, 0.35))}" r="${n(mR)}" fill="${linear(c, "moon", [0, 0], [1, 1], [[0, p.hi], [1, p.mid]])}"/>`;
    }
    s += place(c.motif, inkOf(p.hi, p.accent, p.bg), (c.wide ? st.x + st.w * 0.55 : cx(st)) + st.w * r.range(-0.15, 0.15), st.y + st.h * r.range(0.4, 0.5), unit(st) * 0.3);
    return s;
  },
};

export const LAND: readonly ArtLayout[] = [horizon, papercut, forest, lake, skyline, synth, cosmos];
