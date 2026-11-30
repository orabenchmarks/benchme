// THE FIELD UNDER THE WORKSPACES: the iso-lines of a slowly drifting noise surface in the page's ink (after ora's
// study-ui field, src/components/field/field.wgsl), and under each workspace a pool of light that rises when an agent
// acts in it (in the colour of the door it used) and when its verdict lands. Transparent where nothing is drawn:
// premultiplied alpha, so the page shows through. Decoration only: it carries no data.

struct Field {
  ink: vec3f,
  dark: f32,
  light: vec3f,
  aspect: f32,
  ok: vec3f,
  time: f32,
  seed: f32,
  density: f32,
  pad0: f32,
  pad1: f32,
  ws: array<vec4f, 5>,
  act: array<vec4f, 5>,
  verdict: vec4f,
  verdict2: f32,
  pad2: f32,
  pad3: f32,
  pad4: f32,
}
@group(0) @binding(0) var<uniform> field: Field;

fn hash(p: vec2f) -> f32 {
  var q = fract(vec3f(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn gradient(cell: vec2f) -> vec2f {
  let angle = 6.2831853 * hash(cell);
  return vec2f(cos(angle), sin(angle));
}

fn noise(p: vec2f) -> f32 {
  let cell = floor(p);
  let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(gradient(cell), f);
  let b = dot(gradient(cell + vec2f(1.0, 0.0)), f - vec2f(1.0, 0.0));
  let c = dot(gradient(cell + vec2f(0.0, 1.0)), f - vec2f(0.0, 1.0));
  let d = dot(gradient(cell + vec2f(1.0, 1.0)), f - vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn height(p: vec2f, t: f32) -> f32 {
  let warp = vec2f(noise(p * 0.6 + vec2f(t, 0.0)), noise(p * 0.6 + vec2f(31.4, t)));
  let q = p + 0.9 * warp;
  return noise(q) + 0.32 * noise(q * 2.07 + vec2f(17.0, -9.0));
}

fn line(level: f32, width: f32) -> f32 {
  let distance = abs(fract(level - 0.5) - 0.5) / max(width, 0.0001);
  return 1.0 - smoothstep(0.4, 1.5, distance);
}

// A soft pool around a workspace's box (uv units, aspect-corrected): 1 inside, falling off outside.
fn pool(uv: vec2f, box: vec4f, reach: f32) -> f32 {
  let p = vec2f((uv.x - box.x) * field.aspect, uv.y - box.y);
  let half = vec2f(box.z * field.aspect, box.w) * 0.5;
  let q = abs(p) - half;
  let d = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0);
  return exp(-max(d, 0.0) / reach);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  // the contours, receding toward the left (the words) and the edges
  let p = vec2f((uv.x - 0.5) * field.aspect, uv.y - 0.5) * 2.1 + vec2f(field.seed * 7.31, field.seed * 3.17);
  let level = height(p, field.time) * field.density;
  let width = fwidth(level);
  let minor = line(level, width);
  let index = line(level / 5.0, width / 5.0);
  let legible = 1.0 - smoothstep(0.35, 0.8, width);
  let side = smoothstep(0.02, 0.45, uv.x);
  let edge = smoothstep(0.0, 0.12, uv.y) * (1.0 - smoothstep(0.86, 1.0, uv.y));
  var a = (field.dark * 0.07 + (1.0 - field.dark) * 0.09) * side * edge * legible * max(minor * 0.45, index);
  var rgb = field.ink * a;

  // the lit clusters: light under each workspace, the colour of what just happened in it
  for (var i = 0u; i < 5u; i = i + 1u) {
    let box = field.ws[i];
    if (box.z <= 0.0) {
      continue;
    }
    let near = pool(uv, box, 0.06);
    let far = pool(uv, box, 0.2);
    let rest = (near * 0.05 + far * 0.035) * box.w * 3.0;
    let act = field.act[i];
    let lit = act.w * (near * 0.22 + far * 0.1);
    let v = select(field.verdict2, field.verdict[min(i, 3u)], i < 4u);
    let won = v * (near * 0.18 + far * 0.08);
    let glow = field.light * rest + act.rgb * lit + field.ok * won;
    let ga = clamp(rest + lit + won, 0.0, 1.0) * mix(0.55, 1.0, field.dark);
    rgb += glow * mix(0.6, 1.0, field.dark);
    a = a + ga * (1.0 - a);
  }
  return vec4f(rgb, clamp(a, 0.0, 1.0));
}
