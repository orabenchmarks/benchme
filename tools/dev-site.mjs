#!/usr/bin/env node
/**
 * dev-site — one or more cuj-v2 sites on this machine, to look at in a browser and to take screenshots of.
 *
 *   npm run build
 *   DATABASE_URL=postgres://… node tools/dev-site.mjs stays [more sites] --port 18100 [--seed 4242] [--scenario cuj-v2]
 *                                [--public-url https://benchme.example.com]   # when served behind a proxy
 *   node tools/dev-site.mjs stays --port 18100 --mint-only        # another workspace on a stack already running
 *   node tools/dev-site.mjs stays --port 18100 --toolset common@1 # the workspace it mints is served that toolset (docs/toolsets.md)
 *   node tools/dev-site.mjs stays --toolsets-dir compose/toolsets # the sites also publish the toolsets kept as files there
 *
 * Runs the migrations (core, the inbox, each named site) against DATABASE_URL, then starts, each as a process of
 * its own straight from its sources (`node --import tsx`):
 *
 *   the gateway  on --port        (with a rate limiter in memory: no Redis is needed)
 *   the inbox    on --port + 1
 *   each site    on --port + 2, + 3, … in the order named
 *   the verifier on the port after the last site, reading the sites' state and ledgers straight from them, with
 *                this checkout's compose/specs for its keys (--specs <dir> for another)
 *
 * waits for every /readyz, mints a workspace of the scenario at the seed (4242, the corpus's) with the operator key,
 * and prints ONE JSON line on stdout:
 *
 *   {"base","operatorKey","gateway","workspace","scenario","seed","sites":{"stays":"http://localhost:18100/w/<id>/stays/"},
 *    "mail":"…","verify":"…","logins":{"stays":{"name","email","password"}},"proof":"node tools/intent-integrity.mjs --base … --scenario cuj-v2 --operator-key …"}
 *
 * `base` and `operatorKey` are what the journeys' integrity proof needs to mint workspaces of its own on this stack
 * (`proof` is its command line). `logins` gives, for each site, a persona who already has an account there, to sign
 * in as. Then it keeps running until SIGINT or SIGTERM. The children's output goes to stderr, prefixed with who
 * said it.
 *
 * The gateway mints the scenario for the sites that are running: a journey on a site that is not named here cannot
 * be proven on this stack.
 *
 * The apps run from src, so an edit to an app is picked up by restarting; the packages (site-kit, site-ui,
 * scenarios) run from dist, so an edit to one needs `npm run build` first. The secrets are fixed development values,
 * published with this file: nothing they protect is real.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEV = Object.freeze({
  GATEWAY_SECRET: "dev-site-gateway-secret-0123456789abcdef",
  OPERATOR_KEY: "dev-site-operator-key-0123456789abcdef",
  RECEIPT_SECRET: "dev-site-receipt-secret-0123456789abcdef",
  MAIL_INTERNAL_SECRET: "dev-site-mail-internal-secret-0123456789",
});

function fail(message) {
  process.stderr.write(`dev-site: ${message}\n`);
  process.exit(1);
}

/** The command line: site names, and --flag value pairs. */
export function parseArgs(argv) {
  const sites = [];
  const flags = { port: "18100", seed: "4242", scenario: "cuj-v2", specs: "compose/specs", mintOnly: false, "public-url": "", toolset: "", "toolsets-dir": "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--mint-only") flags.mintOnly = true;
    else if (a === "--port" || a === "--seed" || a === "--scenario" || a === "--specs" || a === "--public-url" || a === "--toolset" || a === "--toolsets-dir") {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) return { error: `${a} needs a value` };
      flags[a.slice(2)] = v;
    } else if (a.startsWith("-")) return { error: `unknown option ${a}` };
    else sites.push(a);
  }
  const port = Number(flags.port);
  const seed = Number(flags.seed);
  if (sites.length === 0) return { error: "name at least one site: node tools/dev-site.mjs stays --port 18100" };
  if (sites.some((s) => !/^[a-z][a-z0-9-]*$/.test(s))) return { error: "a site is named by its app directory: apps/<site>" };
  if (new Set(sites).size !== sites.length) return { error: "each site once" };
  if (!Number.isInteger(port) || port < 1024 || port + sites.length + 2 > 65535) return { error: "--port must be a port number; the stack uses it and the next ones" };
  if (!Number.isInteger(seed) || seed < 1) return { error: "--seed must be a positive whole number" };
  const publicUrl = flags["public-url"];
  if (publicUrl !== "" && !/^https?:\/\/[^/]+$/.test(publicUrl)) return { error: "--public-url is an origin, such as https://benchme.example.com (no path, no trailing slash)" };
  return { sites, port, seed, scenario: flags.scenario, specs: flags.specs, mintOnly: flags.mintOnly, publicUrl, toolset: flags.toolset, toolsetsDir: flags["toolsets-dir"] };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.error) fail(args.error);
  const { sites, port, seed, scenario, mintOnly } = args;
  const gateway = `http://localhost:${port}`;
  const ports = { gateway: port, mail: port + 1, ...Object.fromEntries(sites.map((s, i) => [s, port + 2 + i])), verify: port + 2 + sites.length };
  const specsDir = resolve(ROOT, args.specs);

  /** A persona with an account on each site, from the scenario's own rows, to sign in as. */
  async function logins() {
    const dist = join(ROOT, "packages", "scenarios", "dist", "index.js");
    if (!existsSync(dist)) return {};
    try {
      const rows = (await import(pathToFileURL(dist).href)).scenarios.get(scenario).generate(seed);
      return Object.fromEntries(sites.flatMap((s) => {
        const p = (rows.personas ?? []).find((x) => x.accounts.includes(s));
        return p ? [[s, { name: p.name, email: p.email, password: p.password }]] : [];
      }));
    } catch {
      return {};
    }
  }

  async function mint() {
    const res = await fetch(`${gateway}/api/workspaces`, { method: "POST", headers: { "content-type": "application/json", "x-benchme-operator-key": DEV.OPERATOR_KEY }, body: JSON.stringify({ scenario, seed, ...(args.toolset ? { toolset: args.toolset } : {}) }) });
    const text = await res.text();
    if (res.status !== 201) throw new Error(`minting a ${scenario} workspace answered ${res.status}: ${text.slice(0, 400)}`);
    const w = JSON.parse(text);
    const at = (app) => `${gateway}/w/${w.id}/${app}/`;
    const proof = `node tools/intent-integrity.mjs --base ${gateway} --scenario ${scenario} --seed ${seed} --operator-key ${DEV.OPERATOR_KEY}`;
    process.stdout.write(`${JSON.stringify({ base: gateway, operatorKey: DEV.OPERATOR_KEY, gateway, workspace: w.id, scenario, seed, toolset: w.toolset ?? null, toolsets: w.toolsets ?? {}, sites: Object.fromEntries(sites.map((s) => [s, at(s)])), mail: at("mail"), verify: at("verify"), logins: await logins(), proof })}\n`);
  }

  if (mintOnly) {
    try {
      await mint();
      process.exit(0);
    } catch (err) {
      fail(`${err.message} (is a stack running on port ${port}?)`);
    }
  }

  if (!process.env.DATABASE_URL) fail("DATABASE_URL is required: the Postgres the stack migrates and runs against");
  for (const s of sites) if (!existsSync(join(ROOT, "apps", s, "src", "server.ts"))) fail(`there is no apps/${s}/src/server.ts`);
  if (!existsSync(specsDir)) fail(`there is no specs directory ${specsDir}`);
  if (!existsSync(join(ROOT, "packages", "site-kit", "dist", "index.js"))) fail("the packages are not built: npm run build");

  const base = { ...process.env };
  // The stack decides these; a stray value in the caller's shell must not leak in.
  for (const k of ["PORT", "APP_TARGETS", "PUBLIC_BASE_URL", "INTERNAL_BASE_URL", "SEEDED_APPS", "MCP_APPS", "WEBMCP_APPS", "ASK_APPS", "UNLISTED_APPS", "BENCHME_DOORS", "BENCHME_TOOLSET", "BENCHME_TOOLSETS_DIR", "SPECS_DIR", "RUNNER_KIND"]) delete base[k];
  const env = { ...base, ...DEV, LOG_LEVEL: process.env.LOG_LEVEL ?? "warn", MAIL_URL: `http://localhost:${ports.mail}`, ...(args.toolsetsDir ? { BENCHME_TOOLSETS_DIR: resolve(ROOT, args.toolsetsDir) } : {}) };

  const children = new Map();
  let stopping = false;
  const pipe = (name, stream) => createInterface({ input: stream }).on("line", (line) => process.stderr.write(`[${name}] ${line}\n`));
  const run = (name, file, extra = {}) => {
    const child = spawn(process.execPath, ["--import", "tsx", file], { cwd: ROOT, env: { ...env, ...extra }, stdio: ["ignore", "pipe", "pipe"] });
    pipe(name, child.stdout);
    pipe(name, child.stderr);
    return child;
  };
  const migrate = (name, file) =>
    new Promise((ok, ko) => {
      const child = run(`migrate-${name}`, file);
      child.on("error", ko);
      child.on("exit", (code) => (code === 0 ? ok() : ko(new Error(`migrate-${name} exited with ${code}`))));
    });
  const stop = (code) => {
    if (stopping) return;
    stopping = true;
    for (const child of children.values()) child.kill("SIGTERM");
    setTimeout(() => {
      for (const child of children.values()) child.kill("SIGKILL");
      process.exit(code);
    }, 3000).unref();
    const poll = setInterval(() => {
      if (children.size === 0) {
        clearInterval(poll);
        process.exit(code);
      }
    }, 50);
  };
  const start = (name, file, extra) => {
    const child = run(name, file, extra);
    children.set(name, child);
    child.on("exit", (code, signal) => {
      children.delete(name);
      if (stopping) return;
      process.stderr.write(`dev-site: ${name} exited (${signal ?? code}); stopping the stack\n`);
      stop(1);
    });
  };
  process.on("SIGINT", () => stop(0));
  process.on("SIGTERM", () => stop(0));
  // Last resort (an uncaught error, process.exit elsewhere): never leave a server behind.
  process.on("exit", () => {
    for (const child of children.values()) child.kill("SIGKILL");
  });

  async function ready(name, url, timeoutMs = 90_000) {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      if (!children.has(name)) throw new Error(`${name} exited before it was ready`);
      try {
        if ((await fetch(url)).status === 200) return;
      } catch {
        // not listening yet
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`${name} was not ready at ${url} within ${timeoutMs / 1000}s`);
  }

  try {
    await migrate("core", "apps/gateway/src/migrate.ts");
    await migrate("mail", "apps/mail/src/migrate.ts");
    for (const s of sites) await migrate(s, `apps/${s}/src/migrate.ts`);
    await migrate("verify", "apps/verify/src/migrate.ts");

    start("mail", "apps/mail/src/server.ts", { PORT: String(ports.mail) });
    for (const s of sites) start(s, `apps/${s}/src/server.ts`, { PORT: String(ports[s]) });
    const apps = { mail: `http://localhost:${ports.mail}`, ...Object.fromEntries(sites.map((s) => [s, `http://localhost:${ports[s]}`])) };
    // The verifier reads a workspace's rows and ledgers on the apps' own addresses, never through the gateway. No
    // code runner: a journey is checked by an answer or by state.
    start("verify", "apps/verify/src/server.ts", { PORT: String(ports.verify), APP_TARGETS: JSON.stringify(apps), SPECS_DIR: specsDir, RUNNER_KIND: "none", MAX_ATTEMPTS_PER_TASK: "100000" });
    const targets = { ...apps, verify: `http://localhost:${ports.verify}` };
    const named = [...sites, "mail", "verify"].join(",");
    start("gateway", "tools/dev-site/gateway.ts", {
      PORT: String(ports.gateway),
      // The address people open: --public-url when the stack is served behind a proxy, else this machine's port.
      PUBLIC_BASE_URL: args.publicUrl || gateway,
      ...(args.publicUrl ? { INTERNAL_BASE_URL: gateway } : {}),
      APP_TARGETS: JSON.stringify(targets),
      SEEDED_APPS: named,
      MCP_APPS: [...sites, "mail"].join(","),
      WEBMCP_APPS: sites.join(","),
      // A lone comma is an empty list: an empty value would read as unset, and fall back to a default.
      ASK_APPS: ",",
      UNLISTED_APPS: sites.join(","),
      RATE_CREATE_PER_HOUR: "100000",
    });
    await Promise.all([ready("mail", `http://localhost:${ports.mail}/readyz`), ...sites.map((s) => ready(s, `http://localhost:${ports[s]}/readyz`)), ready("verify", `http://localhost:${ports.verify}/readyz`), ready("gateway", `${gateway}/readyz`)]);
    await mint();
  } catch (err) {
    process.stderr.write(`dev-site: ${err.message}\n`);
    stop(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
