import { LEDGER, VERDICT_AT, WS_H, WS_W, bandOf, onScene, portOf, tileOf, type DepthBand, type Pt, type SceneLayout, type WorkspaceBox } from "./layout";
import type { Light } from "./dots";
import { hexRgb, mix, rgba } from "./palette";
import { ACTIONS, doneBy, effectAt, leaveStart, phaseOf, rowAt, runsAt, verdictStart, type Counts, type Phase, type Run } from "./schedule";
import type { AmbientPalette, AmbientScene, Rgb } from "./seam";
import { hueOf, type Sprite } from "./sprites";
import { ARC_SAMPLES, ARRIVE_S, CONTRAIL_FADE_S, LEAVE_S, RETRACT_S, RIPPLE_S, TRAIL, TRAIL_STEPS } from "./tuning";

/**
 * THE SCENE ON A 2D CANVAS: each workspace as a lit cluster (its sites' tiles in their own colours, its doors on its
 * left wall, its ledger down the right, its verdict at the corner), drawn back to front, each with its own traffic:
 * the agent's flight in, its hops from door to door, a spark from the door to the tile each action touches (in the
 * door's colour and with the door's own motion), the ledger ticking a row per action, the verdict landing, the agent
 * leaving. The frame is a pure function of t; nothing here keeps state between frames but buffers.
 */

const TAU = Math.PI * 2;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);
const easeOut = (v: number) => 1 - Math.pow(1 - v, 3);
const backOut = (v: number) => {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(v - 1, 3) + c * Math.pow(v - 1, 2);
};
const WS_IDS = ["ws_3f9c", "ws_c40e", "ws_2b91", "ws_7d02", "ws_e518"];
const OK: Rgb = [34, 197, 94];
const OK_DARK: Rgb = [74, 222, 128];

export interface Ink {
  readonly p: AmbientPalette;
  readonly glow: GlobalCompositeOperation;
  readonly doors: readonly Rgb[];
  readonly sites: readonly Rgb[];
}

export function inkOf(scene: AmbientScene, p: AmbientPalette): Ink {
  return { p, glow: p.dark ? "lighter" : "source-over", doors: scene.doors.map((d) => hexRgb(d.color)), sites: scene.sites.map((s) => hexRgb(s.color)) };
}

/** A quadratic arc between two scene points, bowed by `bow` (px, to the left of the travel direction), as samples. */
function arcInto(out: Float32Array, a: Pt, b: Pt, bow: number): Float32Array {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const cx = mx + (dy / len) * bow;
  const cy = my - (dx / len) * bow;
  for (let i = 0; i <= ARC_SAMPLES; i++) {
    const u = i / ARC_SAMPLES;
    const v = 1 - u;
    out[i * 2] = v * v * a.x + 2 * v * u * cx + u * u * b.x;
    out[i * 2 + 1] = v * v * a.y + 2 * v * u * cy + u * u * b.y;
  }
  return out;
}

function at(s: Float32Array, u: number, out: Pt): Pt {
  const f = clamp01(u) * ARC_SAMPLES;
  const i = Math.min(ARC_SAMPLES - 1, Math.floor(f));
  const w = f - i;
  out.x = (s[i * 2] as number) + ((s[i * 2 + 2] as number) - (s[i * 2] as number)) * w;
  out.y = (s[i * 2 + 1] as number) + ((s[i * 2 + 3] as number) - (s[i * 2 + 1] as number)) * w;
  return out;
}

export class SceneDrawer {
  /** What lit the scene this frame (the badges, the doors at work, the tiles touched, the rings): the dot field reads it. */
  lights: Light[] = [];
  private readonly arc = new Float32Array((ARC_SAMPLES + 1) * 2);
  private readonly pa: Pt = { x: 0, y: 0 };
  private readonly pb: Pt = { x: 0, y: 0 };
  private readonly glyphs: Path2D[];
  private readonly round = typeof CanvasRenderingContext2D !== "undefined" && "roundRect" in CanvasRenderingContext2D.prototype;

  constructor(private readonly scene: AmbientScene) {
    this.glyphs = scene.sites.map((s) => new Path2D(s.glyph.d));
  }

  private rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    if (this.round) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
  }

  counts(l: SceneLayout): Counts {
    return { travelers: this.scene.travelers.length, doors: this.scene.doors.length, tiles: this.scene.sites.length, workspaces: l.workspaces.length };
  }

  /** The frame at time t: the workspaces in `band` (all of them when none is given), back to front, each with its traffic. */
  draw(ctx: CanvasRenderingContext2D, t: number, l: SceneLayout, ink: Ink, sprites: readonly Sprite[], band?: DepthBand): void {
    const counts = this.counts(l);
    const order = l.workspaces.map((ws, i) => ({ ws, i })).filter(({ ws }) => !band || bandOf(ws.depth) === band).sort((a, b) => a.ws.depth - b.ws.depth);
    for (const { ws, i } of order) {
      const { current, leaving } = runsAt(t, i, this.scene.seed, counts);
      ctx.globalAlpha = 1;
      this.workspace(ctx, ws, i, current, leaving, t, ink, l);
      if (leaving) this.traffic(ctx, ws, leaving, t - leaving.t0, ink, sprites, l);
      if (current) this.traffic(ctx, ws, current, t - current.t0, ink, sprites, l);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  // ——— the workspace ———

  private workspace(ctx: CanvasRenderingContext2D, ws: WorkspaceBox, index: number, run: Run | null, leaving: Run | null, t: number, ink: Ink, l: SceneLayout) {
    const { p } = ink;
    const u = run ? t - run.t0 : -1;
    const effect = run ? effectAt(u) : null;
    const fade = 0.42 + 0.58 * ws.depth;
    ctx.save();
    ctx.translate(ws.cx, ws.cy);
    ctx.scale(ws.scale, ws.scale);
    ctx.globalAlpha = fade;
    // the container: a lit glass panel with a soft shadow
    const active = effect && run ? (ink.doors[run.doors[effect.i] ?? 0] ?? p.fg) : null;
    ctx.shadowColor = p.dark ? "rgba(0,0,0,0.55)" : "rgba(40,32,20,0.13)";
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 14;
    this.rr(ctx, -WS_W / 2, -WS_H / 2, WS_W, WS_H, 20);
    ctx.fillStyle = rgba(p.dark ? mix(p.panel, p.fg, 0.03) : p.panel, p.dark ? 0.94 : 0.97);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    const lit = ctx.createLinearGradient(0, -WS_H / 2, 0, WS_H / 2);
    lit.addColorStop(0, rgba(p.dark ? [255, 248, 235] : [255, 255, 255], p.dark ? 0.06 : 0.5));
    lit.addColorStop(0.5, rgba(p.dark ? [255, 248, 235] : [255, 255, 255], 0));
    ctx.fillStyle = lit;
    ctx.fill();
    ctx.lineWidth = 1 / ws.scale;
    ctx.strokeStyle = active ? rgba(mix(p.line, active, 0.55), 0.95) : rgba(p.fg, p.dark ? 0.14 : 0.11);
    ctx.stroke();
    // its name
    ctx.font = `600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = rgba(p.fg2, 0.95);
    ctx.fillText(`${WS_IDS[index % WS_IDS.length]}…  ·  yours alone`, -WS_W / 2 + 34, -WS_H / 2 + 19);
    this.lock(ctx, -WS_W / 2 + 22, -WS_H / 2 + 19, p);
    // the tiles
    const touched = run && effect ? run.tiles[effect.i] : -1;
    if (run && effect && touched !== undefined && touched >= 0) {
      const lift = Math.sin(Math.PI * clamp01((effect.p - 0.38) / 0.45));
      const tile = tileOf(touched);
      const at0 = onScene(ws, tile.x + tile.s / 2, tile.y + tile.s / 2);
      const door = ink.doors[run.doors[effect.i] ?? 0];
      if (door && lift > 0.01) this.lights.push({ kind: "glow", x: at0.x, y: at0.y, r: 56 * ws.scale, color: door, k: 0.75 * lift * ws.depth });
    }
    for (let k = 0; k < this.scene.sites.length && k < 7; k++) this.tile(ctx, k, k === touched && effect ? effect.p : -1, run && effect ? (ink.doors[run.doors[effect.i] ?? 0] ?? null) : null, ink);
    // the doors on the left wall
    const n = this.scene.doors.length;
    for (let d = 0; d < n; d++) {
      const pt = portOf(d, n);
      const c = ink.doors[d] ?? p.fg;
      const on = run && effect && run.doors[effect.i] === d ? Math.sin(Math.PI * clamp01(effect.p * 1.25)) : 0;
      if (on > 0.01) {
        ctx.globalCompositeOperation = ink.glow;
        const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, 26);
        g.addColorStop(0, rgba(c, 0.5 * on));
        g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(pt.x - 26, pt.y - 26, 52, 52);
        ctx.globalCompositeOperation = "source-over";
      }
      // the port: softly lit at rest, glowing in its colour while its door is at work
      ctx.save();
      ctx.shadowColor = rgba(c, p.dark ? 0.9 : 0.75);
      ctx.shadowBlur = 5 + 16 * on;
      this.rr(ctx, pt.x - 4.5, pt.y - 11, 9, 22, 4.5);
      ctx.fillStyle = rgba(c, 0.45 + 0.55 * on);
      ctx.fill();
      ctx.restore();
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(c, 0.95);
      this.rr(ctx, pt.x - 4.5, pt.y - 11, 9, 22, 4.5);
      ctx.stroke();
      if (on > 0.05) {
        const s = onScene(ws, pt.x, pt.y);
        this.lights.push({ kind: "glow", x: s.x, y: s.y, r: 70 * ws.scale, color: c, k: 0.9 * on * ws.depth });
      }
      if (ws.depth >= 1 && !l.compact) {
        ctx.font = `650 9px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = "right";
        ctx.fillStyle = rgba(mix(c, p.fg, p.dark ? 0.15 : 0.35), 0.75 + 0.25 * on);
        ctx.fillText(this.scene.doors[d]?.name ?? "", pt.x - 10, pt.y + 0.5);
        ctx.textAlign = "left";
      }
    }
    // the ledger: a row per action done in this run
    if (run) this.ledger(ctx, run, u, ink);
    else this.ledgerHead(ctx, p);
    // the verdict: the last run's, fading as its agent leaves, then this run's when it lands
    if (leaving) this.verdict(ctx, t - leaving.t0, p);
    if (run) this.verdict(ctx, u, p);
    ctx.restore();
  }

  private lock(ctx: CanvasRenderingContext2D, x: number, y: number, p: AmbientPalette) {
    ctx.save();
    ctx.strokeStyle = rgba(p.fg2, 0.95);
    ctx.lineWidth = 1.2;
    this.rr(ctx, x - 4, y - 1, 8, 6, 1.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y - 1, 2.6, Math.PI, 0);
    ctx.stroke();
    ctx.restore();
  }

  private tile(ctx: CanvasRenderingContext2D, k: number, hit: number, door: Rgb | null, ink: Ink) {
    const { p } = ink;
    const site = this.scene.sites[k];
    if (!site) return;
    const { x, y, s } = tileOf(k);
    const inbox = site.key === "mail";
    const c = ink.sites[k] ?? p.fg;
    // the touch: the tile lifts and a ring of the door's colour spreads from it
    const touch = hit >= 0 ? clamp01((hit - 0.42) / 0.58) : 0;
    const lift = hit >= 0 ? Math.sin(Math.PI * clamp01((hit - 0.38) / 0.45)) : 0;
    ctx.save();
    ctx.translate(x + s / 2, y + s / 2);
    ctx.scale(1 + 0.06 * lift, 1 + 0.06 * lift);
    ctx.shadowColor = rgba(inbox ? p.fg : c, p.dark ? 0.45 : 0.28);
    ctx.shadowBlur = 10 + 14 * lift;
    ctx.shadowOffsetY = 4;
    this.rr(ctx, -s / 2, -s / 2, s, s, 13);
    if (inbox) {
      ctx.fillStyle = rgba(p.dark ? mix(p.panel, p.fg, 0.1) : mix(p.panel, p.fg, 0.05), 1);
    } else {
      const g = ctx.createLinearGradient(0, -s / 2, 0, s / 2);
      g.addColorStop(0, rgba(mix(c, [255, 255, 255], 0.16), 1));
      g.addColorStop(1, rgba(mix(c, [0, 0, 0], 0.08), 1));
      ctx.fillStyle = g;
    }
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = 1;
    ctx.strokeStyle = inbox ? rgba(p.fg, 0.14) : rgba([255, 255, 255], 0.18);
    ctx.stroke();
    if (lift > 0.01 && door) {
      ctx.globalCompositeOperation = ink.glow;
      ctx.fillStyle = rgba(door, (p.dark ? 0.35 : 0.18) * lift);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    }
    // its drawing
    const glyph = this.glyphs[k];
    if (glyph) {
      ctx.save();
      ctx.translate(-12, -12);
      const g = inbox ? rgba(p.fg, 0.82) : "rgba(255,255,255,0.96)";
      if (site.glyph.stroke) {
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.9;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke(glyph);
      } else {
        ctx.fillStyle = g;
        ctx.fill(glyph);
      }
      ctx.restore();
    }
    ctx.restore();
    if (touch > 0 && touch < 1 && door) {
      ctx.save();
      ctx.globalAlpha *= (1 - touch) * (1 - touch);
      ctx.strokeStyle = rgba(door, 1);
      ctx.lineWidth = 1.6;
      this.rr(ctx, x - 7 * touch, y - 7 * touch, s + 14 * touch, s + 14 * touch, 13 + 6 * touch);
      ctx.stroke();
      ctx.restore();
    }
  }

  private ledgerHead(ctx: CanvasRenderingContext2D, p: AmbientPalette) {
    ctx.font = `700 7.5px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = "left";
    ctx.fillStyle = rgba(p.fg2, 0.8);
    ctx.fillText("LEDGER", LEDGER.x - 4, LEDGER.top - 8);
    ctx.strokeStyle = rgba(p.fg, 0.1);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(LEDGER.x - 6, LEDGER.top - 2);
    ctx.lineTo(LEDGER.x - 6, LEDGER.top + LEDGER.row * 7);
    ctx.stroke();
  }

  private ledger(ctx: CanvasRenderingContext2D, run: Run, u: number, ink: Ink) {
    const { p } = ink;
    this.ledgerHead(ctx, p);
    const done = doneBy(u);
    const gone = clamp01((u - leaveStart()) / 0.9);
    for (let i = 0; i < done; i++) {
      const c = ink.doors[run.doors[i] ?? 0] ?? p.fg;
      // the newest row slides in from the right
      const since = u - rowAt(i);
      const inP = easeOut(clamp01(since / 0.35));
      ctx.save();
      ctx.globalAlpha *= inP * (1 - gone);
      const y = LEDGER.top + i * LEDGER.row;
      const x = LEDGER.x + 8 * (1 - inP);
      this.rr(ctx, x - 2, y, 20, 6, 3);
      ctx.fillStyle = rgba(c, 0.92);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - 6, y + 3, 1.6, 0, TAU);
      ctx.fillStyle = rgba(p.fg2, 0.9);
      ctx.fill();
      ctx.restore();
    }
  }

  private verdict(ctx: CanvasRenderingContext2D, u: number, p: AmbientPalette) {
    const v = u - verdictStart();
    if (v < 0) return;
    const leave = clamp01((u - leaveStart() - LEAVE_S * 0.4) / 0.6);
    const pop = backOut(clamp01(v / 0.42));
    if (leave >= 1) return;
    const ok = p.dark ? OK_DARK : OK;
    ctx.save();
    ctx.translate(VERDICT_AT.x, VERDICT_AT.y);
    ctx.globalAlpha *= 1 - leave;
    // its light, then its disc and its check
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 34);
    g.addColorStop(0, rgba(ok, p.dark ? 0.42 : 0.22));
    g.addColorStop(1, rgba(ok, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-34, -34, 68, 68);
    ctx.scale(pop, pop);
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, TAU);
    ctx.fillStyle = rgba(ok, 1);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = rgba(p.panel, 1);
    ctx.stroke();
    const draw = clamp01((v - 0.12) / 0.3);
    ctx.beginPath();
    ctx.moveTo(-5, 0.5);
    ctx.lineTo(-1.5, 4);
    ctx.lineTo(5.5, -3.5);
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#fff";
    ctx.setLineDash([20, 20]);
    ctx.lineDashOffset = 20 * (1 - draw);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // ——— the traffic ———

  private dock(ws: WorkspaceBox, door: number, out: Pt): Pt {
    const pt = portOf(door, this.scene.doors.length);
    const s = onScene(ws, pt.x, pt.y);
    out.x = s.x - 22 * Math.max(0.7, ws.scale);
    out.y = s.y;
    return out;
  }

  private traffic(ctx: CanvasRenderingContext2D, ws: WorkspaceBox, run: Run, u: number, ink: Ink, sprites: readonly Sprite[], l: SceneLayout) {
    const traveler = this.scene.travelers[run.traveler];
    if (!traveler) return;
    const phase = phaseOf(u);
    if (phase.kind === "rest") return;
    const hue = hueOf(traveler, ink.p);
    const sprite = sprites[run.traveler];
    const depthA = 0.42 + 0.58 * ws.depth;
    const head: Pt = { x: 0, y: 0 };
    let badge = 1;
    const first = this.dock(ws, run.doors[0] ?? 0, { x: 0, y: 0 });
    // the arrival, and its contrail fading after it lands
    if (phase.kind === "arrive" || u < ARRIVE_S + CONTRAIL_FADE_S) {
      arcInto(this.arc, ws.launch, first, -Math.hypot(first.x - ws.launch.x, first.y - ws.launch.y) * 0.3);
      const flown = phase.kind === "arrive" ? phase.p : 1;
      this.flight(ctx, flown, Math.max(0, u - ARRIVE_S), hue, ink, depthA, ws.scale);
      if (phase.kind === "arrive") {
        at(this.arc, easeInOut(flown), head);
        badge = clamp01(phase.p / 0.08);
      } else this.ripple(ctx, first, u - ARRIVE_S, ink.doors[run.doors[0] ?? 0] ?? hue, depthA);
    }
    // what each action does, from its door to the tile it touches (it outlasts the stop at the door)
    const effect = effectAt(u);
    if (effect) this.spark(ctx, ws, run, effect.i, effect.p, ink, depthA, l);
    if (phase.kind === "act") this.dock(ws, run.doors[phase.i] ?? 0, head);
    if (phase.kind === "hop") {
      const a = this.dock(ws, run.doors[phase.i] ?? 0, { x: 0, y: 0 });
      const b = this.dock(ws, run.doors[phase.i + 1] ?? 0, { x: 0, y: 0 });
      arcInto(this.arc, a, b, (b.y > a.y ? 1 : -1) * (Math.abs(b.y - a.y) * 0.5 + 24 * ws.scale));
      this.flight(ctx, phase.p, 0, hue, ink, depthA * 0.9, ws.scale);
      at(this.arc, easeInOut(phase.p), head);
    }
    if (phase.kind === "verdict") this.dock(ws, run.doors[ACTIONS - 1] ?? 0, head);
    if (phase.kind === "leave") {
      const a = this.dock(ws, run.doors[ACTIONS - 1] ?? 0, { x: 0, y: 0 });
      arcInto(this.arc, a, ws.exit, Math.hypot(ws.exit.x - a.x, ws.exit.y - a.y) * 0.28);
      this.flight(ctx, phase.p, 0, hue, ink, depthA, ws.scale);
      at(this.arc, easeInOut(phase.p), head);
      badge = 1 - clamp01((phase.p - 0.88) / 0.12);
    }
    // the agent's badge, over its trail: docked at its door while it acts, gently breathing
    if (badge > 0.01) this.lights.push({ kind: "glow", x: head.x, y: head.y, r: 64 * Math.max(0.6, ws.scale), color: hue, k: 0.75 * badge * depthA });
    if (phase.kind !== "arrive" && u < ARRIVE_S + 1.2) {
      const q = (u - ARRIVE_S) / 1.2;
      this.lights.push({ kind: "ring", x: first.x, y: first.y, r: 8 + 150 * q * Math.max(0.6, ws.scale), w: 14, color: ink.doors[run.doors[0] ?? 0] ?? hue, k: (1 - q) * 0.9 * ws.depth });
    }
    const v = u - verdictStart();
    if (v > 0 && v < 1.6) {
      const vp = onScene(ws, VERDICT_AT.x, VERDICT_AT.y);
      const q = v / 1.6;
      this.lights.push({ kind: "ring", x: vp.x, y: vp.y, r: 10 + 220 * q * Math.max(0.6, ws.scale), w: 18, color: ink.p.dark ? OK_DARK : OK, k: (1 - q) * ws.depth });
    }
    if (sprite && badge > 0.01) {
      const bob = phase.kind === "act" || phase.kind === "verdict" ? Math.sin(u * 3.1) * 1.4 : 0;
      const scale = (0.55 + 0.45 * badge) * (0.62 + 0.38 * ws.depth);
      ctx.globalAlpha = depthA * badge;
      ctx.globalCompositeOperation = ink.glow;
      const hp = sprite.haloPx * scale;
      ctx.drawImage(sprite.halo, head.x - hp / 2, head.y + bob - hp / 2, hp, hp);
      ctx.globalCompositeOperation = "source-over";
      const cb = sprite.chipBox * scale;
      ctx.drawImage(sprite.chip, head.x - cb / 2, head.y + bob - cb / 2, cb, cb);
      ctx.globalAlpha = 1;
    }
  }

  /** A flight's contrail and its bright trail (kalanu's two passes), its head at `flown` of the way. */
  private flight(ctx: CanvasRenderingContext2D, flown: number, after: number, hue: Rgb, ink: Ink, alpha: number, wscale = 1) {
    const k = Math.max(0.6, Math.min(1.3, wscale));
    const head = easeInOut(clamp01(flown));
    const { pa, pb } = this;
    const contrail = (1 - clamp01(after / CONTRAIL_FADE_S)) * 0.45 * alpha;
    if (contrail > 0.005 && head > 0.01) {
      at(this.arc, 0, pa);
      at(this.arc, head, pb);
      const fade = ctx.createLinearGradient(pa.x, pa.y, pb.x, pb.y);
      fade.addColorStop(0, rgba(hue, 0));
      fade.addColorStop(1, rgba(hue, 0.8));
      ctx.strokeStyle = fade;
      ctx.lineWidth = 1;
      ctx.globalAlpha = contrail;
      ctx.beginPath();
      for (let i = 0, end = Math.ceil(head * ARC_SAMPLES); i <= end; i++) {
        at(this.arc, Math.min(i / ARC_SAMPLES, head), pa);
        if (i === 0) ctx.moveTo(pa.x, pa.y);
        else ctx.lineTo(pa.x, pa.y);
      }
      ctx.stroke();
    }
    const retract = clamp01(after / RETRACT_S);
    const tail = Math.max(0, head - TRAIL) + (head - Math.max(0, head - TRAIL)) * retract;
    const span = head - tail;
    if (span > 0.002) {
      ctx.lineCap = "round";
      ctx.strokeStyle = rgba(hue, 1);
      for (let pass = 0; pass < 2; pass++) {
        ctx.globalCompositeOperation = pass === 0 ? ink.glow : "source-over";
        at(this.arc, tail, pa);
        for (let j = 1; j <= TRAIL_STEPS; j++) {
          const q = j / TRAIL_STEPS;
          at(this.arc, tail + span * q, pb);
          const a = Math.pow(q, 1.5) * (1 - retract * 0.6) * alpha;
          ctx.globalAlpha = pass === 0 ? a * (ink.p.dark ? 0.36 : 0.26) : a;
          ctx.lineWidth = (pass === 0 ? 12 * (0.3 + q) : 1.1 + 2.8 * q) * k;
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.stroke();
          pa.x = pb.x;
          pa.y = pb.y;
        }
      }
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.globalAlpha = 1;
  }

  private ripple(ctx: CanvasRenderingContext2D, at0: Pt, after: number, hue: Rgb, alpha: number) {
    if (after <= 0 || after >= RIPPLE_S) return;
    for (let w = 0; w < 2; w++) {
      const q = clamp01((after - w * 0.2) / (RIPPLE_S - 0.2));
      if (q <= 0 || q >= 1) continue;
      ctx.globalAlpha = (1 - q) * (1 - q) * 0.75 * alpha;
      ctx.strokeStyle = rgba(hue, 1);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(at0.x, at0.y, 3 + 16 * q, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /**
   * An action: from the door into the tile it touches, in the door's colour, each door in its own way. The browser:
   * a cursor that travels in and clicks. REST: a request goes in and its response comes back along the beam. MCP: a
   * tool call slides in as a chip and docks in the tile's socket. WebMCP: the page offers its tools first (chips rise
   * from the tile), and then the agent calls one.
   */
  private spark(ctx: CanvasRenderingContext2D, ws: WorkspaceBox, run: Run, i: number, p: number, ink: Ink, alpha: number, l: SceneLayout) {
    const d = run.doors[i] ?? 0;
    const door = this.scene.doors[d];
    const c = ink.doors[d] ?? ink.p.fg;
    const n = this.scene.doors.length;
    const port = portOf(d, n);
    const tile = tileOf(run.tiles[i] ?? 0);
    const a = onScene(ws, port.x, port.y);
    const b = onScene(ws, tile.x + tile.s / 2, tile.y + tile.s / 2);
    arcInto(this.arc, a, b, (b.y < a.y ? 1 : -1) * 10 * ws.scale);
    const beam = (from: number, to: number, reverse = false) => {
      const q = clamp01((p - from) / (to - from));
      if (q <= 0 || q >= 1) return null;
      const h = easeInOut(q);
      const headAt = reverse ? 1 - h : h;
      const tailAt = reverse ? Math.min(1, headAt + 0.35) : Math.max(0, headAt - 0.35);
      const { pa, pb } = this;
      ctx.lineCap = "round";
      ctx.strokeStyle = rgba(c, 1);
      for (let pass = 0; pass < 2; pass++) {
        ctx.globalCompositeOperation = pass === 0 ? ink.glow : "source-over";
        at(this.arc, tailAt, pa);
        for (let j = 1; j <= 10; j++) {
          const r = j / 10;
          at(this.arc, tailAt + (headAt - tailAt) * r, pb);
          ctx.globalAlpha = alpha * r * (pass === 0 ? (ink.p.dark ? 0.35 : 0.18) : 0.95);
          ctx.lineWidth = (pass === 0 ? 6 : 1.8) * ws.scale * (0.4 + r * 0.6);
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.stroke();
          pa.x = pb.x;
          pa.y = pb.y;
        }
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      return at(this.arc, headAt, { x: 0, y: 0 });
    };
    const dot = (pt: Pt, r: number, fill: string) => {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, TAU);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.globalAlpha = 1;
    };
    switch (door?.key) {
      case "rest": {
        const req = beam(0.02, 0.42);
        if (req) dot(req, 2.6 * ws.scale, rgba(c, 1));
        const res = beam(0.5, 0.9, true);
        if (res) dot(res, 2.6 * ws.scale, rgba(mix(c, [255, 255, 255], 0.55), 1));
        break;
      }
      case "mcp": {
        const call = beam(0.02, 0.45);
        const chip = call ?? (p >= 0.45 && p < 0.62 ? b : null);
        if (chip) {
          const shrink = p >= 0.45 ? 1 - clamp01((p - 0.45) / 0.17) : 1;
          ctx.globalAlpha = alpha * shrink;
          this.rr(ctx, chip.x - 9 * ws.scale * shrink, chip.y - 5 * ws.scale * shrink, 18 * ws.scale * shrink, 10 * ws.scale * shrink, 3 * ws.scale);
          ctx.fillStyle = rgba(c, 1);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        break;
      }
      case "webmcp": {
        // the page's tools rise out of the tile and hang there, then the call goes in
        for (let k = 0; k < 3; k++) {
          const q = clamp01((p - k * 0.05) / 0.3);
          const fadeOut = 1 - clamp01((p - 0.62) / 0.2);
          if (q <= 0 || fadeOut <= 0) continue;
          const ex = b.x + (k - 1) * 13 * ws.scale;
          const ey = b.y - (tile.s / 2 + 6 + 12 * easeOut(q)) * ws.scale;
          ctx.globalAlpha = alpha * q * fadeOut * (k === 1 ? 1 : 0.7);
          this.rr(ctx, ex - 5 * ws.scale, ey - 4 * ws.scale, 10 * ws.scale, 8 * ws.scale, 2.5 * ws.scale);
          ctx.fillStyle = rgba(k === 1 ? c : mix(c, ink.p.panel, 0.45), 1);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        const call = beam(0.34, 0.66);
        if (call) dot(call, 2.4 * ws.scale, rgba(c, 1));
        break;
      }
      default: {
        // the browser: a cursor travels in and clicks
        const go = beam(0.04, 0.46);
        const pt = go ?? (p >= 0.46 ? b : null);
        if (pt) this.cursor(ctx, pt.x, pt.y, ws.scale, alpha * (1 - clamp01((p - 0.82) / 0.18)), ink);
        if (p > 0.46 && p < 0.9) {
          const q = (p - 0.46) / 0.44;
          ctx.globalAlpha = alpha * (1 - q);
          ctx.strokeStyle = rgba(c, 1);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(b.x, b.y, (4 + 14 * q) * ws.scale, 0, TAU);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
    }
    void l;
  }

  private cursor(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, a: number, ink: Ink) {
    if (a <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(x, y);
    ctx.scale(s * 0.9, s * 0.9);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 14);
    ctx.lineTo(3.6, 10.6);
    ctx.lineTo(6.2, 16);
    ctx.lineTo(8.4, 15);
    ctx.lineTo(5.9, 9.8);
    ctx.lineTo(10.6, 9.6);
    ctx.closePath();
    ctx.fillStyle = ink.p.dark ? "#fff" : "#1a1a1a";
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = ink.p.dark ? "#1a1a1a" : "#fff";
    ctx.stroke();
    ctx.restore();
  }
}
