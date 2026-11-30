import { gearPath, type Ink, type Motif, snowflakeArms, starPoints } from "./poster-motif-kit.js";

/** Things: lights, instruments, buildings and the small objects a title names. Each a silhouette in a 100×100 box. */
const m = (id: string, rank: number, words: readonly string[], draw: (k: Ink) => string): Motif => ({ id, rank, words, draw });

export const THINGS: readonly Motif[] = [
  m("kite", 6, ["kite", "moonkite"], (k) =>
    `<path d="M50 6 74 34 50 70 26 34Z" fill="${k.f}"/><path d="M50 6V70M26 34H74" stroke="${k.d}" stroke-width="1.6" opacity=".7"/><path d="M50 70Q41 78 50 84T50 98" fill="none" stroke="${k.f}" stroke-width="1.6"/><path d="M43 75 50 79 43 83ZM57 86 50 90 57 94Z" fill="${k.g}"/>`),
  m("lantern", 7, ["lantern", "lanterns"], (k) =>
    `<path d="M50 0V12" stroke="${k.f}" stroke-width="2"/><rect x="39" y="12" width="22" height="7" rx="2" fill="${k.f}"/><ellipse cx="50" cy="48" rx="27" ry="30" fill="${k.g}"/><path d="M50 18V78M36 21Q28 48 36 75M64 21Q72 48 64 75" fill="none" stroke="${k.f}" stroke-width="1.6" opacity=".45"/><rect x="41" y="76" width="18" height="7" rx="2" fill="${k.f}"/><path d="M50 83V97" stroke="${k.f}" stroke-width="2.5"/>`),
  m("bell", 7, ["bell", "bells", "chime"], (k) =>
    `<path d="M44 10Q50 0 56 10" fill="none" stroke="${k.f}" stroke-width="4"/><path d="M50 8C38 8 32 18 31 34 30 52 26 62 17 70H83C74 62 70 52 69 34 68 18 62 8 50 8Z" fill="${k.f}"/><rect x="12" y="69" width="76" height="8" rx="3" fill="${k.f}"/><circle cx="50" cy="86" r="7" fill="${k.f}"/><path d="M40 22Q37 40 36 56" stroke="${k.g}" stroke-width="3" stroke-linecap="round" opacity=".55"/>`),
  m("clock", 7, ["clock", "clocks", "clockmaker", "clockwork"], (k) => {
    let ticks = "";
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      ticks += `M${(50 + 29 * c).toFixed(1)},${(54 + 29 * s).toFixed(1)}L${(50 + (i % 3 ? 33 : 35) * c).toFixed(1)},${(54 + (i % 3 ? 33 : 35) * s).toFixed(1)}`;
    }
    return `<circle cx="50" cy="7" r="5" fill="none" stroke="${k.f}" stroke-width="3"/><rect x="45" y="11" width="10" height="6" rx="1" fill="${k.f}"/><circle cx="50" cy="54" r="42" fill="${k.f}"/><circle cx="50" cy="54" r="37" fill="${k.g}"/><path d="${ticks}" stroke="${k.f}" stroke-width="2.2"/><path d="M50 54V28M50 54 68 62" stroke="${k.f}" stroke-width="3.4" stroke-linecap="round"/><circle cx="50" cy="54" r="3.4" fill="${k.f}"/>`;
  }),
  m("window", 6, ["glass", "glasswright", "window", "windows", "pane"], (k) =>
    `<path d="M20 97V44A30 30 0 0 1 80 44V97Z" fill="${k.f}"/><path d="M26 92V44A24 24 0 0 1 74 44V92Z" fill="${k.g}"/><path d="M50 18V92M26 46H74M26 68H74M38 21V92M62 21V92" stroke="${k.f}" stroke-width="2.4"/><circle cx="50" cy="34" r="7" fill="none" stroke="${k.f}" stroke-width="2.4"/>`),
  m("comet", 6, ["comet", "comets"], (k) =>
    `<path d="M60 16 4 96 84 40Z" fill="${k.g}" opacity=".4"/><path d="M63 21 16 88 79 37Z" fill="${k.g}" opacity=".75"/><circle cx="71" cy="29" r="15" fill="${k.g}"/><circle cx="75" cy="25" r="6" fill="${k.d}" opacity=".18"/>`),
  m("crown", 6, ["crown", "crowns", "king", "kings", "queen", "throne"], (k) =>
    `<path d="M16 74 12 30 32 50 50 20 68 50 88 30 84 74Z" fill="${k.f}"/><rect x="15" y="74" width="70" height="11" rx="2" fill="${k.f}"/><circle cx="12" cy="28" r="4.5" fill="${k.g}"/><circle cx="50" cy="18" r="4.5" fill="${k.g}"/><circle cx="88" cy="28" r="4.5" fill="${k.g}"/><circle cx="33" cy="79.5" r="3" fill="${k.d}"/><circle cx="50" cy="79.5" r="3" fill="${k.d}"/><circle cx="67" cy="79.5" r="3" fill="${k.d}"/>`),
  m("door", 6, ["door", "doors", "knocks", "number", "threshold"], (k) =>
    `<rect x="24" y="8" width="52" height="89" fill="${k.f}"/><path d="M62 12 73 10V96L62 93Z" fill="${k.g}"/><path d="M29 12H62V93L29 96Z" fill="${k.f}"/><path d="M34 18H57V46H34ZM34 54H57V86H34Z" fill="none" stroke="${k.d}" stroke-width="1.4" opacity=".4"/><circle cx="56" cy="56" r="2.4" fill="${k.g}"/>`),
  m("moon", 3, ["moon", "lunar", "night", "midnight"], (k) => `<path d="M45.8 10.2A40 40 0 1 0 83.9 71.2 36 36 0 0 1 45.8 10.2Z" fill="${k.g}"/>`),
  m("eclipse", 5, ["sun", "eclipse", "solar"], (k) =>
    `<circle cx="50" cy="50" r="44" fill="${k.g}" opacity=".18"/><circle cx="50" cy="50" r="36" fill="${k.g}" opacity=".45"/><circle cx="50" cy="50" r="31" fill="${k.g}"/><circle cx="53" cy="48" r="30" fill="${k.f}"/>`),
  m("star", 2, ["star", "stars"], (k) => `<polygon points="${starPoints(50, 54, 46, 19, 5)}" fill="${k.g}"/>`),
  m("mic", 4, ["mic", "microphone", "opinions", "unsupervised", "apologies"], (k) =>
    `<circle cx="50" cy="15" r="10" fill="${k.f}"/><path d="M42 17H58M41 12H59M43 22H57" stroke="${k.d}" stroke-width="1.2" opacity=".5"/><path d="M43 24H57L54 46H46Z" fill="${k.f}"/><rect x="47.5" y="46" width="5" height="44" fill="${k.f}"/><path d="M30 96Q50 86 70 96Z" fill="${k.f}"/>`),
  m("violin", 5, ["violin", "fiddle", "strings", "orchestra", "philharmonia", "quartet"], (k) =>
    `<rect x="47.5" y="8" width="5" height="26" fill="${k.f}"/><circle cx="50" cy="7" r="4" fill="${k.f}"/><path d="M50 30C38 30 34 38 36 46 38 52 32 54 31 61 28 75 38 90 50 90 62 90 72 75 69 61 68 54 62 52 64 46 66 38 62 30 50 30Z" fill="${k.f}"/><path d="M42 55Q39 62 42 68M58 55Q61 62 58 68" fill="none" stroke="${k.d}" stroke-width="1.8" stroke-linecap="round"/><path d="M48.5 10V82M51.5 10V82" stroke="${k.g}" stroke-width=".7" opacity=".7"/><rect x="43" y="64" width="14" height="2.4" fill="${k.g}"/><path d="M46 72H54L52 86H48Z" fill="${k.d}" opacity=".5"/>`),
  m("trumpet", 5, ["brass", "trumpet", "horn", "jazz"], (k) =>
    `<path d="M58 44C74 44 84 34 96 28V72C84 66 74 56 58 56Z" fill="${k.f}"/><rect x="12" y="46" width="48" height="8" fill="${k.f}"/><rect x="4" y="47" width="10" height="6" rx="2" fill="${k.f}"/><path d="M34 32H40V47H34ZM43 32H49V47H43ZM52 32H58V47H52Z" fill="${k.f}"/><path d="M33 31H41M42 31H50M51 31H59" stroke="${k.f}" stroke-width="3"/><path d="M22 54Q22 70 38 70H56Q66 70 66 60" fill="none" stroke="${k.f}" stroke-width="5"/><path d="M90 33V67" stroke="${k.g}" stroke-width="2" opacity=".6"/>`),
  m("candle", 6, ["candle", "candles", "candlelight", "vigil"], (k) =>
    `<ellipse cx="50" cy="30" rx="16" ry="22" fill="${k.g}" opacity=".18"/><path d="M50 12C56 24 60 30 56 38 54 42 46 42 44 38 40 30 44 24 50 12Z" fill="${k.g}"/><path d="M50 40V47" stroke="${k.f}" stroke-width="2"/><path d="M39 47H61V95H39Z" fill="${k.f}"/><path d="M39 47H61V53Q57 58 55 53 52 62 49 53 45 57 39 53Z" fill="${k.g}" opacity=".35"/>`),
  m("snowflake", 4, ["snow", "winter", "winters", "frost", "ice"], (k) => `<path d="${snowflakeArms(50, 50, 44)}" fill="none" stroke="${k.g}" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="50" r="6" fill="${k.g}"/>`),
  m("flask", 6, ["science", "professor", "fizz", "chemistry", "experiment"], (k) =>
    `<circle cx="54" cy="6" r="3" fill="${k.g}"/><circle cx="46" cy="14" r="2" fill="${k.g}"/><path d="M41 20H59V24H56V44L78 86Q80 93 73 93H27Q20 93 22 86L44 44V24H41Z" fill="${k.f}"/><path d="M35 64H65L74 84Q75 88 71 88H29Q25 88 26 84Z" fill="${k.g}"/><circle cx="44" cy="76" r="3" fill="${k.f}" opacity=".35"/><circle cx="56" cy="70" r="2" fill="${k.f}" opacity=".35"/>`),
  m("volcano", 6, ["ember", "emberfall", "volcano", "mountain is waking", "eruption"], (k) =>
    `<circle cx="50" cy="14" r="9" fill="${k.g}" opacity=".5"/><circle cx="60" cy="6" r="5" fill="${k.g}" opacity=".35"/><circle cx="40" cy="8" r="3.5" fill="${k.g}" opacity=".4"/><path d="M2 96 38 30H62L98 96Z" fill="${k.f}"/><path d="M38 30H62L58 40 54 34 50 62 46 38 42 48Z" fill="${k.g}"/>`),
  m("lighthouse", 7, ["harbour", "harbor", "lighthouse", "lights", "beacon"], (k) =>
    `<path d="M50 23 0 10V36ZM50 23 100 12V34Z" fill="${k.g}" opacity=".28"/><path d="M42 18 50 8 58 18Z" fill="${k.f}"/><rect x="44" y="18" width="12" height="11" fill="${k.g}"/><rect x="39" y="29" width="22" height="4" fill="${k.f}"/><path d="M43 33H57L61 90H39Z" fill="${k.f}"/><path d="M42.4 46H57.6L58.3 56H41.7ZM41.2 66H58.8L59.5 76H40.5Z" fill="${k.d}" opacity=".55"/><path d="M26 97Q30 89 40 89H60Q70 89 74 97Z" fill="${k.f}"/>`),
  m("mast", 4, ["static", "signal", "broadcast", "transmission"], (k) =>
    `<path d="M50 10 66 94H60L50 34 40 94H34Z" fill="${k.f}"/><path d="M45 46H55M43 62H57M41 78H59M45 46 57 62M55 46 43 62M43 62 59 78M57 62 41 78" stroke="${k.f}" stroke-width="1.6"/><circle cx="50" cy="9" r="3.5" fill="${k.g}"/><path d="M38 0A16 16 0 0 0 38 18M62 0A16 16 0 0 1 62 18M30-6A26 26 0 0 0 30 24M70-6A26 26 0 0 1 70 24" fill="none" stroke="${k.g}" stroke-width="2" opacity=".7"/>`),
  m("radio", 6, ["radio", "wireless"], (k) =>
    `<path d="M30 26 68 6" stroke="${k.f}" stroke-width="2"/><rect x="10" y="26" width="80" height="62" rx="10" fill="${k.f}"/><circle cx="36" cy="57" r="18" fill="${k.d}" opacity=".35"/><path d="M22 51H50M20 57H52M22 63H50M26 45H46M26 69H46" stroke="${k.f}" stroke-width="2"/><rect x="60" y="38" width="22" height="12" rx="2" fill="${k.g}"/><circle cx="66" cy="68" r="5" fill="${k.g}"/><circle cx="78" cy="68" r="5" fill="${k.g}" opacity=".6"/>`),
  m("mask", 6, ["understudy", "mask", "masks", "players", "stage"], (k) =>
    `<path d="M20 18Q50 8 80 18 84 52 70 72 60 87 50 87 40 87 30 72 16 52 20 18Z" fill="${k.f}"/><path d="M29 38Q37 30 45 38 37 43 29 38ZM55 38Q63 30 71 38 63 43 55 38ZM33 60Q50 76 67 60 50 67 33 60Z" fill="${k.d}"/><path d="M21 22Q9 30 5 46" fill="none" stroke="${k.g}" stroke-width="2.5"/>`),
  m("house", 6, ["house", "home", "millbank", "hearth", "cottage"], (k) =>
    `<rect x="64" y="22" width="9" height="20" fill="${k.f}"/><path d="M12 95V48L50 17 88 48V95Z" fill="${k.f}"/><rect x="26" y="54" width="15" height="17" fill="${k.g}"/><path d="M33.5 54V71M26 62.5H41" stroke="${k.f}" stroke-width="1.6"/><rect x="57" y="62" width="15" height="33" fill="${k.d}" opacity=".45"/>`),
  m("cassette", 8, ["tape", "tapes", "recorded", "cassette"], (k) =>
    `<rect x="5" y="22" width="90" height="58" rx="5" fill="${k.f}"/><rect x="13" y="29" width="74" height="30" rx="2" fill="${k.g}"/><rect x="29" y="38" width="42" height="13" rx="6.5" fill="${k.f}"/><circle cx="37" cy="44.5" r="4.5" fill="${k.d}"/><circle cx="63" cy="44.5" r="4.5" fill="${k.d}"/><path d="M24 80 30 68H70L76 80Z" fill="${k.d}" opacity=".35"/>`),
  m("anchor", 5, ["anchor", "ironwake", "wake", "harbour master"], (k) =>
    `<circle cx="50" cy="12" r="7" fill="none" stroke="${k.f}" stroke-width="4.5"/><rect x="46.5" y="18" width="7" height="68" fill="${k.f}"/><rect x="31" y="26" width="38" height="7" rx="2" fill="${k.f}"/><path d="M13 58Q17 88 50 90 83 88 87 58L78 62Q76 81 50 81 24 81 22 62Z" fill="${k.f}"/><path d="M8 55 23 50 19 66ZM92 55 77 50 81 66Z" fill="${k.f}"/>`),
  m("disco", 4, ["disco", "all night", "club", "dancefloor"], (k) => {
    let grid = "";
    for (let y = 30; y <= 84; y += 9) grid += `M14 ${y}H86`;
    for (const rx of [8, 20, 31]) grid += `M${50 - rx} 24Q${50 - rx * 1.25} 56 ${50 - rx} 90M${50 + rx} 24Q${50 + rx * 1.25} 56 ${50 + rx} 90`;
    return `<path d="M50 0V20" stroke="${k.f}" stroke-width="2"/><circle cx="50" cy="57" r="36" fill="${k.f}"/><path d="${grid}" stroke="${k.d}" stroke-width="1.2" opacity=".45"/><path d="M36 36h8v8h-8zM58 54h8v8h-8zM44 66h8v8h-8z" fill="${k.g}"/><polygon points="${starPoints(84, 20, 9, 2.5, 4)}" fill="${k.g}"/><polygon points="${starPoints(14, 84, 7, 2, 4)}" fill="${k.g}"/>`;
  }),
  m("bus", 7, ["bus", "coach"], (k) =>
    `<rect x="6" y="16" width="88" height="66" rx="7" fill="${k.f}"/><path d="M13 24h13v13H13zM30 24h13v13H30zM47 24h13v13H47zM64 24h13v13H64zM13 49h13v13H13zM30 49h13v13H30zM47 49h13v13H47z" fill="${k.g}"/><rect x="66" y="49" width="20" height="33" fill="${k.d}" opacity=".45"/><rect x="6" y="42" width="88" height="3" fill="${k.d}" opacity=".5"/><circle cx="26" cy="83" r="9" fill="${k.f}"/><circle cx="76" cy="83" r="9" fill="${k.f}"/><circle cx="26" cy="83" r="3.5" fill="${k.d}"/><circle cx="76" cy="83" r="3.5" fill="${k.d}"/>`),
  m("book", 6, ["book", "books", "librarian", "library", "ledger", "guide"], (k) =>
    `<path d="M50 30Q34 18 6 22V80Q34 76 50 88 66 76 94 80V22Q66 18 50 30Z" fill="${k.f}"/><path d="M50 30V88" stroke="${k.d}" stroke-width="1.6"/><path d="M14 34Q30 31 42 37M14 44Q30 41 42 47M14 54Q30 51 42 57M14 64Q30 61 42 67M58 37Q70 31 86 34M58 47Q70 41 86 44M58 57Q70 51 86 54" fill="none" stroke="${k.g}" stroke-width="1.6" opacity=".7"/>`),
  m("scales", 6, ["measure", "scales", "balance", "justice"], (k) =>
    `<circle cx="50" cy="12" r="4" fill="${k.f}"/><rect x="48" y="14" width="4" height="72" fill="${k.f}"/><rect x="33" y="86" width="34" height="6" rx="2" fill="${k.f}"/><path d="M12 26 88 18" stroke="${k.f}" stroke-width="3"/><path d="M13 26 4 56M13 26 22 56M87 18 78 48M87 18 96 48" stroke="${k.f}" stroke-width="1"/><path d="M2 56Q13 68 24 56ZM76 48Q87 60 98 48Z" fill="${k.f}"/><path d="M8 54Q13 50 18 54Z" fill="${k.g}"/>`),
  m("bolt", 7, ["thunder", "lightning", "storm", "thunderhead", "electric"], (k) => `<path d="M60 3 20 56H46L36 97 80 38H54L68 3Z" fill="${k.g}"/>`),
  m("balloon", 2, ["balloon", "voyage up", "giants", "pocket"], (k) =>
    `<path d="M50 6C25 6 15 27 17 44 19 59 34 69 42 77H58C66 69 81 59 83 44 85 27 75 6 50 6Z" fill="${k.g}"/><path d="M50 6C40 20 38 52 46 77M50 6C60 20 62 52 54 77M50 6C30 16 26 44 42 77M50 6C70 16 74 44 58 77" fill="none" stroke="${k.f}" stroke-width="1.6" opacity=".55"/><path d="M42 77 44 86M58 77 56 86" stroke="${k.f}" stroke-width="1.4"/><rect x="42" y="86" width="16" height="10" rx="1.5" fill="${k.f}"/>`),
  m("compass", 6, ["cartographer", "map", "compass", "north", "atlas"], (k) =>
    `<circle cx="50" cy="50" r="41" fill="none" stroke="${k.f}" stroke-width="2.5"/><circle cx="50" cy="50" r="34" fill="none" stroke="${k.f}" stroke-width="1" opacity=".6"/><polygon points="${starPoints(50, 50, 30, 7, 4, -Math.PI / 4)}" fill="${k.f}" opacity=".55"/><polygon points="${starPoints(50, 50, 47, 9, 4)}" fill="${k.f}"/><path d="M50 3 59 41 50 50ZM97 50 59 59 50 50ZM50 97 41 59 50 50ZM3 50 41 41 50 50Z" fill="${k.g}"/>`),
  m("gear", 4, ["engine", "machine", "machines", "protocol", "clockwork"], (k) => `<path d="${gearPath(50, 50, 46, 37, 13, 12)}" fill="${k.f}" fill-rule="evenodd"/><circle cx="50" cy="50" r="24" fill="none" stroke="${k.d}" stroke-width="2" opacity=".35"/>`),
  m("teacup", 7, ["death", "tea", "poison", "understated"], (k) =>
    `<path d="M38 34C34 26 42 22 38 12M50 34C46 26 54 22 50 12M62 34C58 26 66 22 62 12" fill="none" stroke="${k.g}" stroke-width="2.4" stroke-linecap="round" opacity=".75"/><path d="M18 42H74V54C74 72 62 82 46 82 30 82 18 72 18 54Z" fill="${k.f}"/><path d="M74 48C88 48 88 66 72 66" fill="none" stroke="${k.f}" stroke-width="5"/><ellipse cx="46" cy="86" rx="36" ry="5.5" fill="${k.f}"/>`),
  m("wave", 3, ["coast", "tide", "tides", "salt", "sea", "weir", "river"], (k) =>
    `<path d="M2 82C20 82 30 62 40 48 52 30 74 24 86 34 92 40 90 50 82 52 76 54 70 48 72 42 64 42 58 52 60 64 62 74 72 80 98 82V97H2Z" fill="${k.f}"/><path d="M40 48C52 30 74 24 86 34 80 30 66 30 56 40 48 48 44 60 46 72 40 66 38 56 40 48Z" fill="${k.g}" opacity=".55"/>`),
  m("roulette", 8, ["roulette", "wheel", "gamble"], (k) => {
    let wedges = "";
    for (let i = 0; i < 16; i += 2) {
      const a1 = (i * Math.PI) / 8;
      const a2 = ((i + 1) * Math.PI) / 8;
      wedges += `M50 50L${(50 + 40 * Math.cos(a1)).toFixed(1)},${(50 + 40 * Math.sin(a1)).toFixed(1)}A40 40 0 0 1 ${(50 + 40 * Math.cos(a2)).toFixed(1)},${(50 + 40 * Math.sin(a2)).toFixed(1)}Z`;
    }
    return `<circle cx="50" cy="50" r="46" fill="${k.f}"/><circle cx="50" cy="50" r="40" fill="${k.d}"/><path d="${wedges}" fill="${k.g}"/><circle cx="50" cy="50" r="13" fill="${k.f}"/><circle cx="76" cy="27" r="3.5" fill="${k.d}"/>`;
  }),
  m("ladder", 5, ["deep", "dug", "shaft", "harrow", "mine"], (k) =>
    `<path d="M34 0V100M66 0V100" stroke="${k.f}" stroke-width="5"/><path d="M34 12H66M34 30H66M34 48H66M34 66H66M34 84H66" stroke="${k.f}" stroke-width="4"/>`),
  m("match", 7, ["tinderbox", "match", "spark", "fire"], (k) =>
    `<path d="M50 4C58 18 64 26 58 38 55 44 45 44 42 38 36 26 42 18 50 4Z" fill="${k.g}"/><path d="M50 18C53 26 55 30 52 36 51 38 49 38 48 36 45 30 47 26 50 18Z" fill="${k.d}" opacity=".35"/><ellipse cx="50" cy="44" rx="7" ry="8" fill="${k.f}"/><rect x="47" y="48" width="6" height="50" fill="${k.f}"/>`),
  m("washer", 8, ["laundromat", "laundry", "wash"], (k) =>
    `<rect x="12" y="6" width="76" height="90" rx="6" fill="${k.f}"/><rect x="18" y="12" width="64" height="10" rx="2" fill="${k.d}" opacity=".35"/><circle cx="72" cy="17" r="3" fill="${k.g}"/><circle cx="50" cy="58" r="28" fill="${k.d}" opacity=".5"/><circle cx="50" cy="58" r="22" fill="${k.g}"/><polygon points="${starPoints(50, 58, 11, 4.5, 5)}" fill="${k.f}"/>`),
  m("rose", 6, ["rose", "thorn", "thorns", "bloom"], (k) =>
    `<path d="M50 44C50 62 46 80 52 98" fill="none" stroke="${k.f}" stroke-width="3"/><path d="M49 62 42 58M51 76 58 72M50 86 44 84" stroke="${k.f}" stroke-width="2.4"/><path d="M48 70C36 70 30 62 28 56 38 56 46 60 48 70ZM53 80C64 78 70 70 72 64 62 64 55 70 53 80Z" fill="${k.f}"/><path d="M50 6C36 6 26 16 28 30 30 42 40 48 50 48 60 48 70 42 72 30 74 16 64 6 50 6Z" fill="${k.g}"/><path d="M50 14C42 16 38 24 42 32 46 38 56 38 58 30 60 22 54 18 50 22M36 22Q40 40 52 42M64 22Q64 40 50 42" fill="none" stroke="${k.f}" stroke-width="1.6" opacity=".55"/>`),
  m("flower", 5, ["marigold", "flower", "garden", "gardens", "daisy"], (k) => {
    let petals = "";
    for (let i = 0; i < 12; i++) petals += `<ellipse cx="50" cy="20" rx="7" ry="17" transform="rotate(${i * 30} 50 40)" fill="${k.g}"/>`;
    return `<path d="M50 56V98" stroke="${k.f}" stroke-width="3"/><path d="M50 82C40 82 34 76 32 70 42 70 48 74 50 82Z" fill="${k.f}"/>${petals}<circle cx="50" cy="40" r="11" fill="${k.f}"/>`;
  }),
  m("mill", 5, ["mill", "moorside", "factory", "chimney"], (k) =>
    `<path d="M14 26H22V58H14ZM30 14H38V58H30Z" fill="${k.f}"/><path d="M4 96V58L22 46V58L40 46V58L58 46V58L76 46V58L96 46V96Z" fill="${k.f}"/><path d="M14 66h8v10h-8zM32 66h8v10h-8zM50 66h8v10h-8zM68 66h8v10h-8zM86 66h6v10h-6z" fill="${k.g}"/><circle cx="34" cy="7" r="5" fill="${k.g}" opacity=".35"/><circle cx="43" cy="3" r="3.5" fill="${k.g}" opacity=".25"/>`),
  m("satellite", 6, ["kestrel", "probe", "satellite", "orbit", "station"], (k) =>
    `<rect x="40" y="38" width="20" height="24" rx="2" fill="${k.f}"/><path d="M4 40H34V60H4ZM66 40H96V60H66Z" fill="${k.g}"/><path d="M14 40V60M24 40V60M76 40V60M86 40V60M4 50H34M66 50H96" stroke="${k.f}" stroke-width="1.4"/><path d="M34 50H40M60 50H66" stroke="${k.f}" stroke-width="3"/><path d="M50 38V24M42 24Q50 14 58 24" fill="none" stroke="${k.f}" stroke-width="2.4"/><circle cx="50" cy="70" r="4" fill="${k.g}"/>`),
  m("glove", 6, ["featherweight", "boxer", "boxing", "glove", "title fight"], (k) =>
    `<path d="M30 30C30 14 44 8 58 10 74 12 82 26 80 44 78 58 70 66 62 68V80H34V70C26 64 24 54 28 46 24 42 24 34 30 30Z" fill="${k.f}"/><path d="M30 46C36 40 44 42 46 50" fill="none" stroke="${k.d}" stroke-width="2" opacity=".5"/><rect x="32" y="80" width="32" height="14" rx="2" fill="${k.g}"/><path d="M40 80V94M48 80V94M56 80V94" stroke="${k.f}" stroke-width="1.4" opacity=".5"/>`),
];
