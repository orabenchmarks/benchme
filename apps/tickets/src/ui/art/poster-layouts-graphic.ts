import { type ArtLayout, cx, cy, inkOf, linear, place, unit } from "./poster-canvas.js";
import { mix, n } from "./poster-rng.js";

/** Graphic layouts: a target of rings, constructivist bands, Bauhaus shapes, halftone, a pictogram grid, a torn split, a deco sunburst. */

/** A calm field over the lettering zones: the field colour, fading in over `soft` px. */
function calm(c: Parameters<ArtLayout["draw"]>[0], col: string, soft = 70): string {
  let s = "";
  if (c.calmTop > 0) s += `<rect width="${c.W}" height="${n(c.calmTop + soft)}" fill="${linear(c, "calmT", [0, 0], [0, 1], [[0, col], [c.calmTop / (c.calmTop + soft), col, 0.9], [1, col, 0]])}"/>`;
  if (c.calmBot > 0) s += `<rect y="${n(c.H - c.calmBot - soft)}" width="${c.W}" height="${n(c.calmBot + soft)}" fill="${linear(c, "calmB", [0, 0], [0, 1], [[0, col, 0], [soft / (c.calmBot + soft), col, 0.9], [1, col]])}"/>`;
  return s;
}

const rings: ArtLayout = {
  id: "rings",
  tags: ["tense", "plain", "neon", "loud"],
  pal: "any",
  tone: (p) => p.bg,
  draw(c) {
    const { W, H, st, p, r } = c;
    const x = c.wide ? st.x + st.w * 0.55 : cx(st) + st.w * r.range(-0.12, 0.12);
    const y = cy(st) + st.h * r.range(-0.08, 0.08);
    let s = `<rect width="${W}" height="${H}" fill="${p.bg}"/>`;
    const thin = r.chance(0.45);
    const count = thin ? 16 : r.int(6, 9);
    const step = (unit(st) * (thin ? 0.68 : 0.62)) / count;
    const cycle = thin ? [p.hi] : [p.accent, p.bg, p.light ? p.deep : p.hi, p.bg, p.accent2, p.bg];
    for (let i = count; i >= 1; i--) {
      const rr = i * step;
      if (thin) s += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(rr)}" fill="none" stroke="${p.light ? p.deep : p.hi}" stroke-width="${n(1 + (count - i) * 0.12)}" opacity="${n(0.25 + (count - i) / count * 0.75)}"/>`;
      else s += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(rr)}" fill="${cycle[i % cycle.length]}"/>`;
    }
    const mot = c.motif.id === "eye" || c.motif.id === "bird" || c.motif.id === "figure" ? c.motif : null;
    const fig = mot ?? c.motif;
    s += place(fig, inkOf(p.light ? p.deep : p.deep, p.hi, p.bg), x, y, step * (thin ? 3.4 : 2.1));
    return s + calm(c, p.bg);
  },
};

const bands: ArtLayout = {
  id: "bands",
  tags: ["loud", "epic", "playful", "plain"],
  pal: "any",
  tone: (p) => p.bg,
  draw(c) {
    const { W, H, st, p, r } = c;
    const ang = r.sign() * r.range(16, 30);
    const clip = c.id("band");
    const d = Math.tan((ang * Math.PI) / 180) * (W / 2);
    const top = st.y + Math.abs(d);
    const bot = st.y + st.h - Math.abs(d);
    c.defs.push(`<clipPath id="${clip}"><path d="M0,${n(top + d)}L${W},${n(top - d)}L${W},${n(bot - d)}L0,${n(bot + d)}Z"/></clipPath>`);
    let s = `<rect width="${W}" height="${H}" fill="${p.bg}"/>`;
    const cols = [p.accent, p.deep, p.accent2, p.hi, p.mid];
    let g = "";
    let off = -H;
    let i = 0;
    while (off < H * 1.6) {
      const w = r.range(0.06, 0.2) * H;
      g += `<rect x="${-W}" y="${n(off)}" width="${W * 3}" height="${n(w)}" fill="${cols[i % cols.length]}"/>`;
      off += w + r.range(0, 0.05) * H;
      i++;
    }
    s += `<g clip-path="url(#${clip})"><rect width="${W}" height="${H}" fill="${mix(p.bg, p.mid, 0.3)}"/><g transform="rotate(${n(ang)} ${n(W / 2)} ${n(H / 2)})">${g}</g>`;
    const R = unit(st) * r.range(0.26, 0.34);
    const ox = c.wide ? st.x + st.w * 0.55 : cx(st) + st.w * r.range(-0.18, 0.18);
    s += `<circle cx="${n(ox)}" cy="${n(cy(st))}" r="${n(R)}" fill="${p.light ? p.deep : p.hi}"/>`;
    s += place(c.motif, inkOf(p.light ? p.hi : p.deep, p.accent, p.bg), ox, cy(st), R * 1.25);
    return `${s}</g>`;
  },
};

const bauhaus: ArtLayout = {
  id: "bauhaus",
  tags: ["plain", "elegant", "playful", "cosmic"],
  pal: "any",
  tone: (p) => p.bg,
  draw(c) {
    const { W, H, st, p, r } = c;
    const g = unit(st) / 4;
    const x0 = c.wide ? st.x + st.w * 0.25 : st.x + (st.w - 4 * g) / 2;
    const y0 = st.y + (st.h - 4 * g) / 2;
    const blend = p.light ? "multiply" : "screen";
    const cols = r.chance(0.5) ? [p.accent, p.mid, p.deep, p.hi] : [p.mid, p.accent, p.hi, p.deep];
    let s = `<rect width="${W}" height="${H}" fill="${p.bg}"/>`;
    const style = ` style="mix-blend-mode:${blend}"`;
    const v = r.int(0, 2);
    if (v === 0) {
      s += `<circle cx="${n(x0 + 2.6 * g)}" cy="${n(y0 + 1.6 * g)}" r="${n(1.6 * g)}" fill="${cols[0]}"${style}/>`;
      s += `<rect x="${n(x0)}" y="${n(y0 + 0.4 * g)}" width="${n(0.7 * g)}" height="${n(3.6 * g)}" fill="${cols[1]}"${style}/>`;
      s += `<path d="M${n(x0 + 0.7 * g)},${n(y0 + 4 * g)}a${n(1.65 * g)},${n(1.65 * g)} 0 0 1 ${n(3.3 * g)},0Z" fill="${cols[2]}"${style}/>`;
      s += `<circle cx="${n(x0 + 1.4 * g)}" cy="${n(y0 + 0.9 * g)}" r="${n(0.35 * g)}" fill="${cols[3]}"/>`;
    } else if (v === 1) {
      const turns = [0, 90, 180, 270];
      for (let i = 0; i < 4; i++) {
        const gx = x0 + (i % 2) * 2 * g;
        const gy = y0 + Math.floor(i / 2) * 2 * g;
        const t = turns[(i + r.int(0, 3)) % 4] as number;
        s += `<rect x="${n(gx)}" y="${n(gy)}" width="${n(2 * g)}" height="${n(2 * g)}" fill="${i % 3 === 0 ? cols[2] : "none"}"/>`;
        s += `<path d="M${n(gx)},${n(gy)}h${n(2 * g)}a${n(2 * g)},${n(2 * g)} 0 0 1 ${n(-2 * g)},${n(2 * g)}Z" fill="${cols[i % 2]}" transform="rotate(${t} ${n(gx + g)} ${n(gy + g)})"${style}/>`;
      }
      s += `<circle cx="${n(x0 + 2 * g)}" cy="${n(y0 + 2 * g)}" r="${n(0.42 * g)}" fill="${cols[3]}"/>`;
    } else {
      s += `<path d="M${n(x0)},${n(y0 + 4 * g)}L${n(x0 + 2.2 * g)},${n(y0)}L${n(x0 + 4.2 * g)},${n(y0 + 4 * g)}Z" fill="${cols[0]}"${style}/>`;
      s += `<circle cx="${n(x0 + 2.9 * g)}" cy="${n(y0 + 2.6 * g)}" r="${n(1.25 * g)}" fill="${cols[1]}"${style}/>`;
      s += `<path d="M${n(x0 - 0.2 * g)},${n(y0 + 1.1 * g)}H${n(x0 + 4.2 * g)}" stroke="${cols[2]}" stroke-width="${n(0.12 * g)}"/>`;
      s += `<circle cx="${n(x0 + 0.7 * g)}" cy="${n(y0 + 0.5 * g)}" r="${n(0.3 * g)}" fill="${cols[3]}"/>`;
    }
    return s;
  },
};

const halftone: ArtLayout = {
  id: "halftone",
  tags: ["loud", "warm", "playful", "plain"],
  pal: "any",
  tone: (p) => p.bg,
  draw(c) {
    const { W, H, st, p, r } = c;
    const cell = c.wide ? 50 : 23;
    const fx = c.wide ? st.x + st.w * 0.58 : cx(st) + st.w * r.range(-0.15, 0.15);
    const fy = cy(st) + st.h * r.range(-0.1, 0.05);
    const reach = unit(st) * r.range(0.5, 0.62);
    let dots = "";
    const x0 = c.wide ? st.x : 0;
    for (let y = cell / 2; y < H; y += cell) {
      for (let x = x0 + cell / 2; x < W; x += cell) {
        if (y < c.calmTop + 10 || y > H - c.calmBot - 10) continue;
        const dd = Math.hypot(x - fx, y - fy) / reach;
        const rr = (cell / 2) * 0.95 * Math.max(0, 1 - dd * dd * 0.8);
        if (rr > 0.8) dots += `<circle cx="${Math.round(x)}" cy="${Math.round(y)}" r="${n(rr)}"/>`;
      }
    }
    const id = c.id("dots");
    const blend = p.light ? "multiply" : "screen";
    let s = `<rect width="${W}" height="${H}" fill="${p.bg}"/><g id="${id}" fill="${p.accent}">${dots}</g>`;
    s += `<use href="#${id}" x="${c.wide ? 5 : 2.5}" y="${c.wide ? 3 : 1.6}" fill="${p.accent2}" style="mix-blend-mode:${blend}" opacity=".85"/>`;
    s += place(c.motif, inkOf(p.light ? p.deep : p.hi, p.light ? p.hi : p.accent, p.bg), fx, fy, reach * 1.05);
    return s;
  },
};

const grid: ArtLayout = {
  id: "grid",
  tags: ["plain", "playful", "bright"],
  pal: "any",
  tone: (p) => p.bg,
  draw(c) {
    const { W, H, st, p, r } = c;
    const cols = c.wide ? 8 : r.int(4, 5);
    const x0 = c.wide ? st.x : st.x;
    const size = (c.wide ? st.w : st.w) / cols;
    const rows = Math.max(2, Math.floor(st.h / size));
    const y0 = st.y + (st.h - rows * size) / 2;
    const sym = c.id("m");
    const hot = c.id("mh");
    c.defs.push(`<symbol id="${sym}" viewBox="0 0 100 100">${c.motif.draw(inkOf(p.light ? mix(p.mid, p.bg, 0.2) : mix(p.mid, p.bg, 0.25), p.light ? mix(p.mid, p.bg, 0.45) : mix(p.mid, p.bg, 0.5), p.bg))}</symbol>`);
    c.defs.push(`<symbol id="${hot}" viewBox="0 0 100 100">${c.motif.draw(inkOf(p.accent, p.light ? p.deep : p.hi, p.bg))}</symbol>`);
    const pick = r.int(0, rows * cols - 1);
    let s = `<rect width="${W}" height="${H}" fill="${p.bg}"/>`;
    for (let i = 0; i < rows * cols; i++) {
      const x = x0 + (i % cols) * size + size * 0.12;
      const y = y0 + Math.floor(i / cols) * size + size * 0.12;
      s += `<use href="#${i === pick ? hot : sym}" x="${n(x)}" y="${n(y)}" width="${n(size * 0.76)}" height="${n(size * 0.76)}"/>`;
    }
    return s;
  },
};

const split: ArtLayout = {
  id: "split",
  tags: ["romantic", "tense", "loud"],
  pal: "any",
  tone: (p, z) => (z === "top" ? p.bg : p.light ? p.deep : p.hi),
  draw(c) {
    const { W, H, st, p, r } = c;
    const other = p.light ? p.deep : p.hi;
    const a = st.y + st.h * r.range(0.3, 0.45);
    const b = st.y + st.h * r.range(0.55, 0.7);
    const flip = r.chance(0.5);
    const yl = flip ? b : a;
    const yr = flip ? a : b;
    let edge = `M0,${n(yl)}`;
    const steps = c.wide ? 60 : 30;
    for (let i = 1; i <= steps; i++) edge += `L${n((i / steps) * W)},${n(yl + (yr - yl) * (i / steps) + r.range(-4, 4))}`;
    const lower = `${edge}L${W},${H}L0,${H}Z`;
    const clip = c.id("lo");
    c.defs.push(`<clipPath id="${clip}"><path d="${lower}"/></clipPath>`);
    const mx = c.wide ? st.x + st.w * 0.55 : cx(st);
    const my = (yl + yr) / 2;
    const size = unit(st) * 0.62;
    let s = `<rect width="${W}" height="${H}" fill="${p.bg}"/><path d="${lower}" fill="${other}"/>`;
    s += `<path d="${edge}" fill="none" stroke="${mix(other, "#ffffff", 0.5)}" stroke-width="2.5" opacity=".6" transform="translate(0 -2)"/>`;
    s += place(c.motif, inkOf(other, p.accent, p.bg), mx, my, size);
    s += `<g clip-path="url(#${clip})">${place(c.motif, inkOf(p.bg, p.accent, other), mx, my, size)}</g>`;
    return s;
  },
};

const sunburst: ArtLayout = {
  id: "sunburst",
  tags: ["elegant", "stage", "warm", "epic"],
  pal: "any",
  tone: (p) => p.bg,
  draw(c) {
    const { W, H, st, p, r } = c;
    const ox = c.wide ? st.x + st.w * 0.55 : cx(st);
    const oy = st.y + st.h * r.range(0.7, 0.85);
    const rays = r.pick([24, 32, 40]);
    const reach = Math.hypot(W, H);
    const clip = c.id("fan");
    c.defs.push(`<clipPath id="${clip}"><rect x="0" y="${n(st.y)}" width="${W}" height="${n(st.h)}"/></clipPath>`);
    let d = "";
    for (let i = 0; i < rays; i += 2) {
      const a1 = Math.PI + (i / rays) * Math.PI;
      const a2 = Math.PI + ((i + 1) / rays) * Math.PI;
      d += `M${n(ox)},${n(oy)}L${n(ox + reach * Math.cos(a1))},${n(oy + reach * Math.sin(a1))}L${n(ox + reach * Math.cos(a2))},${n(oy + reach * Math.sin(a2))}Z`;
    }
    const ray = p.light ? mix(p.bg, p.mid, 0.35) : mix(p.bg, p.accent, 0.16);
    let s = `<rect width="${W}" height="${H}" fill="${p.bg}"/><g clip-path="url(#${clip})"><path d="${d}" fill="${ray}"/>`;
    const R = unit(st) * 0.46;
    for (let k = 4; k >= 1; k--) s += `<circle cx="${n(ox)}" cy="${n(oy)}" r="${n((R * k) / 4)}" fill="${k % 2 ? p.accent : p.bg}" stroke="${p.accent2}" stroke-width="1.5"/>`;
    s += `<path d="M0,${n(oy)}H${W}" stroke="${p.accent2}" stroke-width="2"/><rect y="${n(oy)}" width="${W}" height="${n(H - oy)}" fill="${p.bg}"/></g>`;
    const fr = c.wide ? 0 : 14;
    if (fr) s += `<rect x="${fr}" y="${fr}" width="${W - 2 * fr}" height="${H - 2 * fr}" fill="none" stroke="${p.accent}" stroke-width="1.5"/><rect x="${fr + 5}" y="${fr + 5}" width="${W - 2 * fr - 10}" height="${H - 2 * fr - 10}" fill="none" stroke="${p.accent}" stroke-width=".8"/>`;
    s += place(c.motif, inkOf(p.light ? p.deep : p.deep, p.hi, p.bg), ox, oy - R * 0.45, R * 0.75);
    return s;
  },
};

export const GRAPHIC: readonly ArtLayout[] = [rings, bands, bauhaus, halftone, grid, split, sunburst];
