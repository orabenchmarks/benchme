/**
 * The bench graph of the home page's story: the reference curve, its tolerance band and one unit's measured
 * response, 20 Hz to 20 kHz. Drawn once, when the module loads: an illustration of the method, not a claim about a
 * product.
 */
export const BENCH_GRAPH: string = (() => {
  const W = 640;
  const H = 340;
  const L = 40;
  const R = 14;
  const T = 14;
  const B = 34;
  const lo = Math.log10(20);
  const span = 3;
  const x = (f: number) => L + ((Math.log10(f) - lo) / span) * (W - L - R);
  const y = (db: number) => T + ((9 - db) / 18) * (H - T - B);
  const target = (f: number) => {
    const lf = Math.log10(f);
    const bass = 4.6 / (1 + (f / 115) ** 2);
    const presence = 2.4 * Math.exp(-((lf - Math.log10(3100)) ** 2) / (2 * 0.17 ** 2));
    const air = -4.2 / (1 + (10500 / f) ** 3);
    return bass + presence + air - 0.6;
  };
  const measured = (f: number) => {
    const lf = Math.log10(f);
    return target(f) + 0.42 * Math.sin(lf * 11.3 + 0.7) * Math.min(1, 0.35 + f / 3000) + 0.18 * Math.sin(lf * 31);
  };
  const freqs = Array.from({ length: 145 }, (_, i) => 20 * 10 ** ((i / 144) * span));
  const pt = (f: number, db: number) => `${x(f).toFixed(1)} ${y(db).toFixed(1)}`;
  const line = (fn: (f: number) => number) => freqs.map((f, i) => `${i ? "L" : "M"}${pt(f, fn(f))}`).join("");
  const band = `${freqs.map((f, i) => `${i ? "L" : "M"}${pt(f, target(f) + 1.4)}`).join("")}${[...freqs]
    .reverse()
    .map((f) => `L${pt(f, target(f) - 1.4)}`)
    .join("")}Z`;
  const vlines = [20, 30, 40, 50, 60, 70, 80, 90, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 20000];
  const majors = new Set([20, 100, 1000, 10000, 20000]);
  const xLabels: [number, string][] = [
    [20, "20 Hz"],
    [100, "100"],
    [1000, "1k"],
    [10000, "10k"],
    [20000, "20k"],
  ];
  const hlines = [-6, -3, 0, 3, 6];
  const grid = [
    ...vlines.map((f) => `<line class="${majors.has(f) ? "is-major" : ""}" x1="${x(f).toFixed(1)}" y1="${T}" x2="${x(f).toFixed(1)}" y2="${H - B}"/>`),
    ...hlines.map((d) => `<line class="${d === 0 ? "is-major" : ""}" x1="${L}" y1="${y(d).toFixed(1)}" x2="${W - R}" y2="${y(d).toFixed(1)}"/>`),
  ].join("");
  const labels = [
    ...xLabels.map(([f, t]) => `<text x="${x(f).toFixed(1)}" y="${H - 12}" text-anchor="${f === 20 ? "start" : f === 20000 ? "end" : "middle"}">${t}</text>`),
    ...hlines.map((d) => `<text x="${L - 8}" y="${(y(d) + 4).toFixed(1)}" text-anchor="end">${d > 0 ? `+${d}` : d < 0 ? `−${-d}` : "0"}</text>`),
    `<text x="${L - 8}" y="${T + 4}" text-anchor="end">dB</text>`,
  ].join("");
  return `<svg class="hd-graph" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="hd-graph-title" focusable="false"><title id="hd-graph-title">A measured frequency response lying inside the tolerance band around Halden's reference curve, from 20 Hz to 20 kHz</title>
<g class="hd-graph__grid">${grid}</g><g class="hd-graph__labels" aria-hidden="true">${labels}</g>
<path class="hd-graph__band" d="${band}"/><path class="hd-graph__target" d="${line(target)}"/><path class="hd-graph__measured" d="${line(measured)}"/></svg>`;
})();
