import { type ArtLayout, cx, cy, inkOf, linear, place, radial, ridge, sky, unit } from "./poster-canvas.js";
import { motifById, type Motif } from "./poster-motifs.js";
import { mix, n } from "./poster-rng.js";

/** More layouts: a house on a hill under the moon, light through blinds, a rainbow, confetti, a star chart. */

const HOUSE = motifById("house") as Motif;
const FIGURE = motifById("figure") as Motif;

const hill: ArtLayout = {
  id: "hill",
  tags: ["eerie", "nocturne", "rustic"],
  pal: "dark",
  tone: (p, z) => (z === "top" ? p.bg : p.deep),
  draw(c) {
    const { W, H, st, p, r } = c;
    const x = c.wide ? st.x + st.w * 0.58 : cx(st) + st.w * r.range(-0.1, 0.1);
    const top = st.y + st.h * r.range(0.58, 0.66);
    const R = unit(st) * r.range(0.3, 0.38);
    let s = sky(c, p.bg, mix(p.bg2, p.hi, 0.18), top / H);
    s += `<circle cx="${n(x + R * r.range(-0.5, 0.5))}" cy="${n(top - R * 0.55)}" r="${n(R)}" fill="${p.hi}"/>`;
    s += `<circle cx="${n(x)}" cy="${n(top - R * 0.55)}" r="${n(R * 2.2)}" fill="${radial(c, "halo", [[0.4, p.hi, 0.16], [1, p.hi, 0]])}"/>`;
    const span = c.wide ? W * 0.5 : W * 0.75;
    s += `<path d="M${n(x - span)},${H}C${n(x - span * 0.45)},${n(top + 4)} ${n(x + span * 0.45)},${n(top + 4)} ${n(x + span)},${H}Z" fill="${p.deep}"/>`;
    const hs = unit(st) * 0.3;
    s += place(c.motif.id === "house" || c.motif.id === "mill" ? c.motif : HOUSE, inkOf(p.deep, p.accent2 === p.hi ? p.hi : p.accent, p.bg), x - hs * 0.15, top - hs * 0.4 + 6, hs);
    const tx = x + hs * 0.75;
    let br = `M${n(tx)},${n(top + 8)}V${n(top - hs * 0.9)}`;
    for (let i = 0; i < 6; i++) {
      const by = top - hs * r.range(0.3, 0.85);
      const len = hs * r.range(0.18, 0.4);
      br += `M${n(tx)},${n(by)}l${n(r.sign() * len)},${n(-len * 0.7)}`;
    }
    s += `<path d="${br}" stroke="${p.deep}" stroke-width="${c.wide ? 5 : 2.6}" stroke-linecap="round" fill="none"/>`;
    let crows = "";
    for (let i = 0; i < r.int(3, 5); i++) {
      const bx = x + r.range(-R * 1.6, R * 1.6);
      const by = top - R * r.range(1.4, 2.2);
      const w = (c.wide ? 12 : 6) * r.range(0.7, 1.2);
      crows += `M${n(bx - w)},${n(by)}q${n(w / 2)},${n(-w * 0.6)} ${n(w)},0q${n(w / 2)},${n(-w * 0.6)} ${n(w)},0`;
    }
    return s + `<path d="${crows}" fill="none" stroke="${p.deep}" stroke-width="${c.wide ? 3 : 1.6}"/>`;
  },
};

const blinds: ArtLayout = {
  id: "blinds",
  tags: ["tense", "nocturne", "elegant"],
  pal: "dark",
  tone: (p) => mix(p.bg, p.deep, 0.5),
  draw(c) {
    const { W, H, st, p, r } = c;
    let s = `<rect width="${W}" height="${H}" fill="${linear(c, "room", [0, 0], [1, 1], [[0, mix(p.bg, p.deep, 0.5)], [1, p.bg]])}"/>`;
    const slats = c.wide ? 9 : 8;
    const slant = r.range(0.25, 0.45) * (c.wide ? 0.6 : 1);
    const x0 = c.wide ? st.x + st.w * 0.15 : st.x - 30;
    const w = c.wide ? st.w * 0.85 : st.w + 60;
    const gap = (st.h * 0.82) / slats;
    const light = linear(c, "beam", [0, 0], [1, 0], [[0, p.hi, 0.06], [0.5, p.hi, 0.38], [1, p.hi, 0.1]]);
    let d = "";
    for (let i = 0; i < slats; i++) {
      const y = st.y + st.h * 0.08 + i * gap;
      d += `M${n(x0)},${n(y)}L${n(x0 + w)},${n(y + w * slant)}v${n(gap * 0.55)}L${n(x0)},${n(y + gap * 0.55)}Z`;
    }
    s += `<path d="${d}" fill="${light}"/>`;
    const fs = st.h * 0.78;
    const fx = c.wide ? st.x + st.w * 0.62 : cx(st) + st.w * r.range(-0.18, 0.18);
    s += place(FIGURE, inkOf(p.deep, p.hi, p.bg), fx, st.y + st.h - fs * 0.5, fs, ` opacity=".95"`);
    s += `<rect y="${n(st.y + st.h)}" width="${W}" height="${n(H - st.y - st.h)}" fill="${p.deep}" opacity=".6"/>`;
    return s + `<rect x="${n(x0 + w * 0.7)}" y="0" width="${n(W * 0.04)}" height="${H}" fill="${p.accent}" opacity=".08"/>`;
  },
};

const rainbow: ArtLayout = {
  id: "rainbow",
  tags: ["bright", "playful", "warm"],
  pal: "any",
  tone: (p, z) => (z === "top" ? p.bg2 : p.light ? p.mid : p.deep),
  draw(c) {
    const { W, H, st, p, r } = c;
    const ox = c.wide ? st.x + st.w * 0.55 : cx(st);
    const oy = st.y + st.h * 0.92;
    const R = unit(st) * r.range(0.46, 0.54);
    let s = sky(c, p.bg2, p.bg);
    const cols = [p.accent, p.accent2, p.hi, p.mid, mix(p.accent, p.bg, 0.4)];
    const band = (R * 0.62) / cols.length;
    cols.forEach((col, i) => {
      const ro = R - i * band;
      s += `<path d="M${n(ox - ro)},${n(oy)}A${n(ro)},${n(ro)} 0 0 1 ${n(ox + ro)},${n(oy)}Z" fill="${col}"/>`;
    });
    s += `<path d="M${n(ox - R * 0.38)},${n(oy)}A${n(R * 0.38)},${n(R * 0.38)} 0 0 1 ${n(ox + R * 0.38)},${n(oy)}Z" fill="${p.bg}"/>`;
    const cloud = (x: number, y: number, k: number) => `<g fill="#ffffff" opacity=".92"><circle cx="${n(x)}" cy="${n(y)}" r="${n(k)}"/><circle cx="${n(x + k)}" cy="${n(y + k * 0.25)}" r="${n(k * 0.8)}"/><circle cx="${n(x - k)}" cy="${n(y + k * 0.3)}" r="${n(k * 0.7)}"/><rect x="${n(x - k * 1.7)}" y="${n(y + k * 0.3)}" width="${n(k * 3.5)}" height="${n(k * 0.7)}" rx="${n(k * 0.35)}"/></g>`;
    s += cloud(ox - R * 0.95, oy - R * 0.12, R * 0.16) + cloud(ox + R * 0.98, oy - R * 0.07, R * 0.13);
    s += `<rect y="${n(oy)}" width="${W}" height="${n(H - oy)}" fill="${p.light ? p.mid : p.deep}"/>`;
    s += ridge(c, oy + 4, 6, c.wide ? 6 : 3, p.light ? mix(p.mid, p.deep, 0.15) : p.deep);
    const size = R * 0.62;
    const above = oy - R - size * 0.2;
    return s + place(c.motif, inkOf(p.light ? p.deep : p.hi, p.accent, p.bg), ox, above - size / 2 > st.y ? above : oy - R * 0.2 - size / 2, size);
  },
};

const confetti: ArtLayout = {
  id: "confetti",
  tags: ["playful", "loud", "bright"],
  pal: "any",
  tone: (p) => p.bg,
  draw(c) {
    const { W, H, st, p, r } = c;
    const x = c.wide ? st.x + st.w * 0.55 : cx(st);
    const y = cy(st);
    const R = unit(st) * r.range(0.3, 0.36);
    let s = `<rect width="${W}" height="${H}" fill="${p.bg}"/>`;
    const cols = [p.accent, p.accent2, p.mid, p.light ? p.deep : p.hi];
    let bits = "";
    for (let i = 0; i < (c.wide ? 60 : 44); i++) {
      const a = r.range(0, Math.PI * 2);
      const dist = R * r.range(1.15, c.wide ? 3.2 : 2.4);
      const bx = x + Math.cos(a) * dist;
      const by = y + Math.sin(a) * dist * 0.95;
      const z = (c.wide ? 24 : 14) * r.range(0.7, 1.3);
      if (by < st.y + z || by > st.y + st.h - z) continue;
      const col = cols[i % cols.length] as string;
      const kind = i % 4;
      const t = `transform="rotate(${Math.round(r.range(0, 180))} ${n(bx)} ${n(by)})"`;
      if (kind === 0) bits += `<rect x="${n(bx - z / 2)}" y="${n(by - z / 5)}" width="${n(z)}" height="${n(z / 2.5)}" fill="${col}" ${t}/>`;
      else if (kind === 1) bits += `<circle cx="${n(bx)}" cy="${n(by)}" r="${n(z / 2.6)}" fill="${col}"/>`;
      else if (kind === 2) bits += `<path d="M${n(bx)},${n(by - z / 2)}L${n(bx + z / 2)},${n(by + z / 2)}H${n(bx - z / 2)}Z" fill="${col}" ${t}/>`;
      else bits += `<path d="M${n(bx - z)},${n(by)}q${n(z / 2)},${n(-z / 2)} ${n(z)},0t${n(z)},0" fill="none" stroke="${col}" stroke-width="${n(z / 4)}" stroke-linecap="round" ${t}/>`;
    }
    s += bits;
    s += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(R)}" fill="${p.light ? p.deep : p.accent}"/>`;
    return s + place(c.motif, inkOf(p.light ? p.hi : p.deep, p.light ? p.accent2 : p.hi, p.light ? p.deep : p.accent), x, y, R * 1.3);
  },
};

const chart: ArtLayout = {
  id: "chart",
  tags: ["cosmic", "elegant", "nocturne"],
  pal: "dark",
  tone: (p) => p.bg,
  draw(c) {
    const { W, H, st, p, r } = c;
    const x = c.wide ? st.x + st.w * 0.56 : cx(st);
    const y = cy(st);
    const R = unit(st) * 0.46;
    let s = `<rect width="${W}" height="${H}" fill="${p.bg}"/><circle cx="${n(x)}" cy="${n(y)}" r="${n(R * 1.6)}" fill="${radial(c, "glow", [[0, p.bg2, 0.9], [1, p.bg2, 0]])}"/>`;
    let stars = "";
    for (let i = 0; i < (c.wide ? 110 : 60); i++) stars += `<circle cx="${n(r.range(0, W))}" cy="${n(r.range(0, H))}" r="${n(r.range(0.4, 1.1))}" opacity="${n(r.range(0.3, 0.9))}"/>`;
    s += `<g fill="${p.hi}">${stars}</g>`;
    let ticks = "";
    for (let i = 0; i < 72; i++) {
      const a = (i * Math.PI) / 36;
      const l = i % 6 === 0 ? 0.09 : 0.04;
      ticks += `M${n(x + R * Math.cos(a))},${n(y + R * Math.sin(a))}L${n(x + R * (1 - l) * Math.cos(a))},${n(y + R * (1 - l) * Math.sin(a))}`;
    }
    s += `<g fill="none" stroke="${p.accent}" stroke-width="${c.wide ? 1.6 : 1}"><circle cx="${n(x)}" cy="${n(y)}" r="${n(R)}"/><circle cx="${n(x)}" cy="${n(y)}" r="${n(R * 0.72)}" opacity=".6"/><ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(R)}" ry="${n(R * 0.36)}" transform="rotate(${Math.round(r.range(-30, 30))} ${n(x)} ${n(y)})" opacity=".7"/><path d="${ticks}"/></g>`;
    const pts: [number, number][] = [];
    for (let i = 0; i < 7; i++) pts.push([x + R * r.range(-0.62, 0.62), y + R * r.range(-0.62, 0.62)]);
    pts.sort((a, b) => a[0] - b[0]);
    s += `<path d="M${pts.map(([px, py]) => `${n(px)},${n(py)}`).join("L")}" fill="none" stroke="${p.hi}" stroke-width="${c.wide ? 1.6 : 0.9}" opacity=".7"/>`;
    s += pts.map(([px, py], i) => `<circle cx="${n(px)}" cy="${n(py)}" r="${n((i % 3 === 0 ? 3.4 : 2.2) * (c.wide ? 1.8 : 1))}" fill="${p.hi}"/>`).join("");
    return s + `<circle cx="${n(x)}" cy="${n(y)}" r="${n(R * 0.09)}" fill="${p.accent}"/>`;
  },
};

export const MORE: readonly ArtLayout[] = [hill, blinds, rainbow, confetti, chart];
