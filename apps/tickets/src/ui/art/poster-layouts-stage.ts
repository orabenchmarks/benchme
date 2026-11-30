import { type ArtLayout, cx, cy, inkOf, linear, place, radial, unit } from "./poster-canvas.js";
import { motifById, type Motif } from "./poster-motifs.js";
import { mix, n } from "./poster-rng.js";

/** Stage and object layouts: a spotlight, curtains, a door ajar, a shaped window, one emblem, ridgelines, a waveform. */

const FIGURE = motifById("figure") as Motif;
/** What may flutter in a door's light. */
const FLIERS = new Set(["moth", "bird", "owl", "comet", "kite"]);
/** Motifs that read as something standing on a stage. */
const STANDS = new Set(["mic", "figure", "violin", "trumpet", "candle", "lantern", "owl", "penguin", "fox", "bird", "mask", "crown", "teacup", "flask"]);

const spotlight: ArtLayout = {
  id: "spotlight",
  tags: ["stage", "loud", "nocturne"],
  pal: "dark",
  tone: (p, z) => (z === "top" ? mix(p.bg, p.deep, 0.5) : p.deep),
  draw(c) {
    const { W, H, st, p, r } = c;
    const fy = st.y + st.h * r.range(0.86, 0.94);
    const x = c.wide ? st.x + st.w * 0.55 : cx(st) + st.w * r.range(-0.08, 0.08);
    const rx = unit(st) * r.range(0.3, 0.38);
    let s = `<rect width="${W}" height="${H}" fill="${linear(c, "wall", [0, 0], [0, 1], [[0, mix(p.bg, p.deep, 0.6)], [1, mix(p.bg2, p.deep, 0.3)]])}"/>`;
    if (r.chance(0.6)) {
      const fold = c.id("fold");
      c.defs.push(`<linearGradient id="${fold}" x1="0" y1="0" x2="${c.wide ? 40 : 20}" y2="0" gradientUnits="userSpaceOnUse" spreadMethod="repeat"><stop offset="0" stop-color="${mix(p.mid, p.deep, 0.6)}"/><stop offset=".5" stop-color="${mix(p.mid, p.accent, 0.2)}"/><stop offset="1" stop-color="${mix(p.mid, p.deep, 0.6)}"/></linearGradient>`);
      const cw = c.wide ? W * 0.1 : W * 0.13;
      s += `<path d="M0,0H${n(cw)}Q${n(cw * 0.6)},${n(H * 0.5)} ${n(cw * 1.1)},${n(fy)}H0Z" fill="url(#${fold})"/><path d="M${W},0H${n(W - cw)}Q${n(W - cw * 0.6)},${n(H * 0.5)} ${n(W - cw * 1.1)},${n(fy)}H${W}Z" fill="url(#${fold})"/>`;
    }
    s += `<path d="M${n(x - 14)},-5H${n(x + 14)}L${n(x + rx)},${n(fy)}H${n(x - rx)}Z" fill="${linear(c, "cone", [0, 0], [0, 1], [[0, p.hi, 0.5], [1, p.hi, 0.14]])}"/>`;
    s += `<rect y="${n(fy)}" width="${W}" height="${n(H - fy)}" fill="${p.deep}"/>`;
    s += `<ellipse cx="${n(x)}" cy="${n(fy)}" rx="${n(rx * 1.25)}" ry="${n(rx * 0.2)}" fill="${radial(c, "pool", [[0, p.hi, 0.75], [1, p.hi, 0]])}"/>`;
    const m = STANDS.has(c.motif.id) ? c.motif : FIGURE;
    const size = st.h * 0.52;
    s += place(m, inkOf(p.deep, p.accent, mix(p.hi, p.deep, 0.4)), x, fy - size * 0.47, size);
    s += `<path d="M0,${n(fy)}H${W}" stroke="${p.accent}" stroke-width="2" opacity=".7"/>`;
    return s;
  },
};

const curtain: ArtLayout = {
  id: "curtain",
  tags: ["stage", "elegant"],
  kinds: ["theatre", "family", "concert", "comedy"],
  pal: "dark",
  tone: (p, z) => (z === "top" ? mix(p.mid, p.deep, 0.55) : p.deep),
  draw(c) {
    const { W, H, st, p, r } = c;
    const fy = st.y + st.h * 0.9;
    const red = p.light ? p.accent : mix(p.mid, p.accent, 0.35);
    const fid = c.id("fold");
    c.defs.push(`<linearGradient id="${fid}" x1="0" y1="0" x2="${c.wide ? 44 : 22}" y2="0" gradientUnits="userSpaceOnUse" spreadMethod="repeat"><stop offset="0" stop-color="${mix(red, "#000000", 0.55)}"/><stop offset=".55" stop-color="${red}"/><stop offset="1" stop-color="${mix(red, "#000000", 0.55)}"/></linearGradient>`);
    let s = `<rect width="${W}" height="${H}" fill="${linear(c, "back", [0, 0], [0, 1], [[0, p.bg], [1, mix(p.bg2, p.hi, 0.12)]])}"/>`;
    const sx = c.wide ? st.x + st.w * 0.55 : cx(st);
    s += `<ellipse cx="${n(sx)}" cy="${n(fy - st.h * 0.3)}" rx="${n(unit(st) * 0.42)}" ry="${n(st.h * 0.42)}" fill="${radial(c, "lamp", [[0, p.hi, 0.4], [1, p.hi, 0]])}"/>`;
    const size = st.h * 0.42;
    s += place(c.motif, inkOf(p.deep, p.hi, mix(p.hi, p.deep, 0.5)), sx, fy - size * 0.5, size);
    const open = c.wide ? sx - st.w * 0.36 : sx - W * r.range(0.28, 0.34);
    const left = `M-2,0H${n(open + 30)}Q${n(open - 10)},${n(H * 0.35)} ${n(open)},${n(H * 0.55)}Q${n(open + 10)},${n(fy - 20)} ${n(open + 26)},${n(fy)}H-2Z`;
    s += `<path d="${left}" fill="url(#${fid})"/><path d="${left}" fill="url(#${fid})" transform="translate(${n(2 * sx)} 0) scale(-1 1)"/>`;
    const vh = c.calmTop > 0 ? Math.max(40, c.calmTop * 0.55) : H * 0.1;
    let scal = `M0,0H${W}V${n(vh)}`;
    const k = c.wide ? 12 : 6;
    for (let i = k; i > 0; i--) scal += `Q${n(((i - 0.5) / k) * W)},${n(vh + 26)} ${n(((i - 1) / k) * W)},${n(vh)}`;
    s += `<path d="${scal}Z" fill="url(#${fid})"/><path d="${scal.replace(/^M0,0H\d+V/, "M" + W + ",")}" fill="none" stroke="${p.accent2}" stroke-width="2.5" opacity=".9"/>`;
    s += `<rect width="${W}" height="${n(vh)}" fill="${mix(p.deep, red, 0.25)}" opacity=".55"/>`;
    s += `<path d="M0,${n(fy)}H${W}V${H}H0Z" fill="${p.deep}"/>`;
    for (let i = 0; i < (c.wide ? 14 : 7); i++) s += `<circle cx="${n(((i + 0.5) / (c.wide ? 14 : 7)) * W)}" cy="${n(fy + 4)}" r="${c.wide ? 18 : 9}" fill="${radial(c, `foot${i}`, [[0, p.hi, 0.7], [1, p.hi, 0]])}"/>`;
    return s;
  },
};

const threshold: ArtLayout = {
  id: "threshold",
  tags: ["tense", "eerie", "nocturne"],
  pal: "dark",
  tone: (p, z) => (z === "top" ? mix(p.bg, p.deep, 0.4) : p.deep),
  draw(c) {
    const { W, H, st, p, r } = c;
    const dw = Math.min(unit(st) * r.range(0.3, 0.38), (st.h * 0.66) / 2.1);
    const dh = dw * 2.1;
    const dx = (c.wide ? st.x + st.w * 0.55 : cx(st)) - dw / 2;
    const dy = st.y + st.h * 0.72 - dh;
    const by = dy + dh;
    const gap = dw * r.range(0.14, 0.3);
    let s = `<rect width="${W}" height="${H}" fill="${linear(c, "room", [0, 0], [0, 1], [[0, mix(p.bg, p.deep, 0.5)], [0.6, p.bg], [1, p.deep]])}"/>`;
    s += `<rect x="${n(dx - 6)}" y="${n(dy - 6)}" width="${n(dw + 12)}" height="${n(dh + 6)}" fill="${p.deep}"/>`;
    s += `<rect x="${n(dx)}" y="${n(dy)}" width="${n(dw)}" height="${n(dh)}" fill="${p.hi}"/>`;
    s += `<path d="M${n(dx)},${n(dy)}L${n(dx + dw - gap)},${n(dy + dh * 0.04)}V${n(by - dh * 0.02)}L${n(dx)},${n(by)}Z" fill="${mix(p.deep, p.bg, 0.4)}"/>`;
    s += `<path d="M${n(dx + dw - gap)},${n(by)}H${n(dx + dw)}L${n(dx + dw + (c.wide ? 260 : 150))},${H}H${n(dx + dw - gap - (c.wide ? 60 : 40))}Z" fill="${linear(c, "spill", [0, 0], [0, 1], [[0, p.hi, 0.6], [1, p.hi, 0]])}"/>`;
    if (r.chance(0.65)) {
      const size = dh * 0.62;
      s += place(FIGURE, inkOf(p.deep, p.hi, p.bg), dx + dw - gap / 2 - 2, by - size * 0.5, size, ` opacity=".92"`);
    }
    s += `<rect y="${n(by)}" width="${W}" height="${n(H - by)}" fill="${linear(c, "floor", [0, 0], [0, 1], [[0, p.deep, 0.2], [1, p.deep, 0.95]])}"/>`;
    if (!FLIERS.has(c.motif.id)) return s;
    return s + place(c.motif, inkOf(mix(p.deep, p.bg, 0.2), p.accent, p.hi), dx + dw - gap / 2 + unit(st) * 0.14, dy + dh * 0.26, unit(st) * 0.2);
  },
};

const aperture: ArtLayout = {
  id: "aperture",
  tags: ["elegant", "tense", "eerie", "romantic"],
  pal: "any",
  tone: (p) => p.bg,
  draw(c) {
    const { W, H, st, p, r } = c;
    const shape = r.int(0, 2);
    const w = Math.min(unit(st) * r.range(0.56, 0.68), shape === 1 ? st.h * 0.9 : st.w);
    const h = shape === 1 ? w : Math.min(st.h * 0.92, w * 1.55);
    const x = (c.wide ? st.x + st.w * 0.55 : cx(st)) - w / 2;
    const y = cy(st) - h / 2;
    const clip = c.id("ap");
    const path =
      shape === 0
        ? `M${n(x)},${n(y + h)}V${n(y + w / 2)}A${n(w / 2)},${n(w / 2)} 0 0 1 ${n(x + w)},${n(y + w / 2)}V${n(y + h)}Z`
        : shape === 1
          ? `M${n(x + w / 2)},${n(y + w / 2)}m${n(-w / 2)},0a${n(w / 2)},${n(w / 2)} 0 1 0 ${n(w)},0a${n(w / 2)},${n(w / 2)} 0 1 0 ${n(-w)},0Z`
          : `M${n(x + w * 0.5)},${n(y)}A${n(w * 0.26)},${n(w * 0.26)} 0 0 1 ${n(x + w * 0.64)},${n(y + w * 0.46)}L${n(x + w * 0.78)},${n(y + h)}H${n(x + w * 0.22)}L${n(x + w * 0.36)},${n(y + w * 0.46)}A${n(w * 0.26)},${n(w * 0.26)} 0 0 1 ${n(x + w * 0.5)},${n(y)}Z`;
    c.defs.push(`<clipPath id="${clip}"><path d="${path}"/></clipPath>`);
    let s = `<rect width="${W}" height="${H}" fill="${p.bg}"/>`;
    s += `<path d="${path}" fill="none" stroke="${p.accent}" stroke-width="${c.wide ? 6 : 3}" transform="translate(${c.wide ? 8 : 4} ${c.wide ? 8 : 4})" opacity=".55"/>`;
    const hy = y + h * r.range(0.62, 0.74);
    let inner = `<rect x="${n(x - 10)}" y="${n(y - 10)}" width="${n(w + 20)}" height="${n(h + 20)}" fill="${linear(c, "view", [0, 0], [0, 1], [[0, p.light ? p.accent2 : p.bg2], [0.7, p.light ? mix(p.hi, p.accent, 0.3) : mix(p.accent, p.hi, 0.4)], [1, p.hi]])}"/>`;
    inner += `<circle cx="${n(x + w * r.range(0.35, 0.65))}" cy="${n(hy - w * 0.12)}" r="${n(w * 0.17)}" fill="${p.hi}"/>`;
    inner += `<path d="M${n(x - 10)},${n(hy)}Q${n(x + w * 0.3)},${n(hy - 18)} ${n(x + w * 0.6)},${n(hy + 2)}T${n(x + w + 10)},${n(hy - 6)}V${n(y + h + 10)}H${n(x - 10)}Z" fill="${p.mid}"/>`;
    inner += `<path d="M${n(x - 10)},${n(hy + h * 0.12)}Q${n(x + w * 0.5)},${n(hy + h * 0.04)} ${n(x + w + 10)},${n(hy + h * 0.14)}V${n(y + h + 10)}H${n(x - 10)}Z" fill="${p.deep}"/>`;
    const size = w * 0.44;
    inner += place(c.motif, inkOf(p.deep, p.hi, p.bg), x + w / 2, hy + h * 0.06 - size * 0.45, size);
    s += `<g clip-path="url(#${clip})">${inner}</g>`;
    if (shape === 0) s += `<path d="M${n(x + w / 2)},${n(y)}V${n(y + h)}M${n(x)},${n(y + w / 2)}H${n(x + w)}" stroke="${p.bg}" stroke-width="${c.wide ? 8 : 4}"/>`;
    return s;
  },
};

const emblem: ArtLayout = {
  id: "emblem",
  tags: ["plain", "elegant", "eerie", "rustic", "playful"],
  pal: "any",
  tone: (p) => p.bg,
  draw(c) {
    const { W, H, st, p, r } = c;
    const x = c.wide ? st.x + st.w * 0.55 : cx(st);
    const y = cy(st);
    const size = unit(st) * r.range(0.62, 0.74);
    let s = `<rect width="${W}" height="${H}" fill="${p.bg}"/>`;
    const v = r.int(0, 2);
    if (v === 0) s += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(size * 0.62)}" fill="${p.light ? p.hi : mix(p.bg, p.accent, 0.85)}"/>`;
    else if (v === 1) s += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(size * 1.2)}" fill="${radial(c, "aura", [[0, p.light ? p.hi : p.bg2, 0.9], [1, p.light ? p.hi : p.bg2, 0]])}"/>`;
    else {
      const fh = Math.min(size * 1.5, st.h - 8);
      s += `<rect x="${n(x - size * 0.6)}" y="${n(y - fh / 2)}" width="${n(size * 1.2)}" height="${n(fh)}" fill="none" stroke="${p.accent}" stroke-width="${c.wide ? 3 : 2}"/>`;
    }
    const f = v === 0 ? (p.light ? p.deep : p.deep) : p.light ? p.deep : p.hi;
    const g = v === 0 ? (p.light ? p.accent : p.hi) : p.accent;
    s += place(c.motif, inkOf(mix(f, "#000000", 0.35), g, p.bg), x + size * 0.035, y + size * 0.035, size, ` opacity=".35"`);
    s += place(c.motif, inkOf(f, g, v === 0 ? mix(p.bg, p.accent, 0.85) : p.bg), x, y, size);
    return s;
  },
};

const ridges: ArtLayout = {
  id: "ridges",
  tags: ["neon", "tense"],
  kinds: ["film", "concert"],
  pal: "dark",
  tone: (p) => p.bg,
  draw(c) {
    const { W, H, st, p, r } = c;
    const lines = c.wide ? 26 : 22;
    const span = c.wide ? st.w * 0.62 : st.w * 0.86;
    const x0 = (c.wide ? st.x + st.w * 0.55 : cx(st)) - span / 2;
    const gap = (st.h * 0.86) / lines;
    const pts = c.wide ? 30 : 26;
    let s = `<rect width="${W}" height="${H}" fill="${p.bg}"/><g fill="${p.bg}" stroke="${p.light ? p.deep : p.inkLight}" stroke-width="${c.wide ? 2 : 1.3}" stroke-linejoin="round">`;
    for (let i = 0; i < lines; i++) {
      const y = st.y + st.h * 0.14 + i * gap;
      const ramp = Math.min(1, (i + 1) / 6);
      const peaks = Array.from({ length: r.int(2, 4) }, () => [r.range(0.3, 0.7), r.range(0.03, 0.09), r.range(0.4, 1)] as const);
      // An open path: its fill (closed back along the baseline) hides the lines behind its peaks; its stroke is the line.
      let d = `M${Math.round(x0)},${Math.round(y)}`;
      for (let k = 1; k <= pts; k++) {
        const t = k / pts;
        const env = Math.exp(-(((t - 0.5) / 0.17) ** 2));
        let h = 0;
        for (const [at, wdt, amp] of peaks) h += amp * Math.exp(-(((t - at) / wdt) ** 2));
        d += `L${Math.round(x0 + t * span)} ${n(y - (Math.min(h, 1.8) * ramp * env * gap * 4.2 + r.range(0, gap * 0.25)))}`;
      }
      s += `<path d="${d}"/>`;
    }
    return `${s}</g>`;
  },
};

const waveform: ArtLayout = {
  id: "waveform",
  tags: ["neon", "loud", "warm", "playful"],
  kinds: ["concert", "comedy"],
  pal: "any",
  tone: (p) => p.bg,
  draw(c) {
    const { W, H, st, p, r } = c;
    const bars = c.wide ? 64 : 34;
    const span = c.wide ? st.w * 0.9 : st.w;
    const x0 = (c.wide ? st.x + st.w * 0.5 : cx(st)) - span / 2;
    const y = cy(st);
    const bw = span / bars;
    let s = `<rect width="${W}" height="${H}" fill="${p.bg}"/>`;
    const R = unit(st) * 0.46;
    s += `<circle cx="${n(c.wide ? st.x + st.w * 0.5 : cx(st))}" cy="${n(y)}" r="${n(R)}" fill="${p.light ? mix(p.bg, p.mid, 0.35) : mix(p.bg, p.mid, 0.55)}"/>`;
    let d = "";
    let v = r.range(0.2, 0.5);
    for (let i = 0; i < bars; i++) {
      v = Math.max(0.06, Math.min(1, v + r.range(-0.28, 0.28)));
      const env = Math.sin((Math.PI * (i + 0.5)) / bars) ** 0.6;
      const h = st.h * 0.4 * v * env;
      d += `M${n(x0 + i * bw + bw / 2)},${n(y - h)}V${n(y + h)}`;
    }
    s += `<path d="${d}" stroke="${linear(c, "bars", [0, 0], [1, 0], [[0, p.accent], [1, p.light ? p.deep : p.hi]])}" stroke-width="${n(bw * 0.58)}" stroke-linecap="round"/>`;
    return s;
  },
};

export const STAGE: readonly ArtLayout[] = [spotlight, curtain, threshold, aperture, emblem, ridges, waveform];
