import { BadToolsetError, DoorSet, HmacReceiptSigner, ToolsetSelection, UnknownDoorError, newWorkspaceId, type Pool, type ReceiptSigner, type Workspace, type WorkspaceRepo } from "@benchme/core";
import { randomBytes } from "node:crypto";
import type { ScenarioRegistry } from "@benchme/scenarios";
import type { AppRegistry, AppTarget } from "./app-registry.js";
import { openCapabilities, type CapabilityKey } from "./capabilities.js";
import type { WorkspaceSeeder } from "./seeder.js";
import { NO_TOOLSETS, ToolsetDirectoryError, type SiteToolsets, type ToolsetDirectory } from "./toolset-directory.js";
import { ToolsetUnavailable, resolveSelection, servedToolsets } from "./toolset-resolution.js";

export type WorkspaceUrls = { portal: string; apps: Record<string, string> } & Record<CapabilityKey, Record<string, string>>;

export type CreateInput = {
  scenario: string;
  seed?: number;
  ttlSeconds?: number;
  /** The doors the workspace is served through, instead of the deployment's: names from DOORS; pages are always served. */
  doors?: readonly string[];
  /**
   * The toolset the workspace's sites serve, instead of the deployment's: one for every site (`"common@1"`, or
   * `"common"` for its highest version), or one per site (`{ "stays": "common@1" }`), the others left to their own.
   */
  toolset?: string | Readonly<Record<string, string>>;
};

/** What a creation was checked to: its lifetime, its doors, and the toolsets it is minted with, made whole against what the sites publish now. */
export type Prepared = { ttl: number; doors: DoorSet | null; toolset: string | null };

export class WorkspaceError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "WorkspaceError";
  }
}

export type WorkspaceServiceDeps = {
  repo: WorkspaceRepo;
  pool: Pool;
  scenarios: ScenarioRegistry;
  apps: AppRegistry;
  seeder: WorkspaceSeeder;
  receipts: ReceiptSigner;
  publicBaseUrl: string;
  internalBaseUrl: string;
  defaultTtlSeconds: number;
  maxTtlSeconds: number;
  /** The doors a workspace is served through unless it was created with its own (BENCHME_DOORS); default every door. */
  doors?: DoorSet;
  /** The toolsets a workspace is minted with unless it names its own (BENCHME_TOOLSET); default none: every site's own. */
  toolset?: ToolsetSelection | null;
  /** What each site publishes, asked of the sites; default: none publishes any. */
  toolsets?: ToolsetDirectory;
  now?: () => Date;
};

/** The workspace lifecycle: create (seed everywhere or nothing), read, finalize (receipt), urls. */
export class WorkspaceService {
  private readonly now: () => Date;
  /** The deployment's doors: every workspace's that was created without its own, the shared ones included. */
  readonly defaultDoors: DoorSet;
  /** The deployment's toolsets: what a workspace created without its own is minted with; null, every site's own. */
  readonly defaultToolset: ToolsetSelection | null;
  private readonly directory: ToolsetDirectory;
  constructor(private readonly d: WorkspaceServiceDeps) {
    this.now = d.now ?? (() => new Date());
    this.defaultDoors = d.doors ?? DoorSet.ALL;
    this.defaultToolset = d.toolset ?? null;
    this.directory = d.toolsets ?? NO_TOOLSETS;
  }

  static receipts(secret: string): ReceiptSigner {
    return new HmacReceiptSigner(secret);
  }

  /** The doors a workspace is served through: the ones it was created with, else the deployment's. */
  doorsOf(w: Pick<Workspace, "doors">): DoorSet {
    return w.doors ? DoorSet.read(w.doors) : this.defaultDoors;
  }

  /**
   * What a workspace advertises: the apps its scenario names (`Scenario.apps`, an unlisted one included), else every
   * listed app. An app it does not advertise is still served at /w/<id>/<app>/, just never named here. Beside an
   * app's pages, only what is behind a door the workspace is served through: each map is empty for a closed one.
   */
  urls(w: Pick<Workspace, "id" | "scenario" | "doors">, base = this.d.publicBaseUrl): WorkspaceUrls {
    const { id } = w;
    const root = base.replace(/\/+$/, "");
    const urls: WorkspaceUrls = { portal: `${root}/w/${id}`, apps: {}, mcp: {}, ask: {}, askMcp: {}, webmcp: {} };
    const open = openCapabilities(this.doorsOf(w));
    for (const app of this.advertised(w.scenario)) {
      urls.apps[app.name] = `${root}/w/${id}/${app.name}`;
      for (const c of open) if (c.has(app)) urls[c.key][app.name] = `${root}/w/${id}/${app.name}/${c.path}`;
    }
    return urls;
  }

  /** The apps a workspace of `scenario` advertises, in order: the scenario's own list, else every listed app. */
  advertised(scenario: string): AppTarget[] {
    const named = this.d.scenarios.has(scenario) ? this.d.scenarios.get(scenario).apps : undefined;
    if (!named) return this.d.apps.listed();
    return named.map((name) => this.d.apps.get(name)).filter((app): app is AppTarget => app !== undefined);
  }

  /**
   * The toolset `app` serves a workspace: its entry in what the workspace was minted with, or null for none, which
   * is the site's default. What the proxy forwards, signed, with every request.
   */
  toolsetOf(w: Pick<Workspace, "toolset">, app: string): string | null {
    return w.toolset ? ToolsetSelection.parse(w.toolset).forSite(app) : null;
  }

  /**
   * What each site of a workspace that publishes toolsets serves it: the site's entry, else its default. Asked of
   * the sites (kept a few seconds); a site that cannot be asked is left out.
   */
  async toolsets(w: Pick<Workspace, "scenario" | "toolset">): Promise<Record<string, string>> {
    const published = await this.published(w.scenario, false);
    return servedToolsets(w.toolset ? ToolsetSelection.parse(w.toolset) : null, published);
  }

  /** What the sites of a scenario publish, by site; with `strict`, a site that cannot be asked fails the question. */
  private async published(scenario: string, strict: boolean): Promise<Map<string, SiteToolsets>> {
    const published = new Map<string, SiteToolsets>();
    for (const app of this.advertised(scenario)) {
      try {
        const toolsets = await this.directory.of(app);
        if (toolsets) published.set(app.name, toolsets);
      } catch (err) {
        if (strict || !(err instanceof ToolsetDirectoryError)) throw err;
      }
    }
    return published;
  }

  /**
   * The toolsets a workspace of `scenario` is minted with: what was asked, else the deployment's, made whole against
   * what the scenario's sites publish now (`resolveSelection`), as one line; null when neither names any. Refuses
   * (422) a selection some site does not publish, and (502) when a site could not be asked.
   */
  async mintedToolset(scenario: string, asked: ToolsetSelection | null): Promise<string | null> {
    const selection = asked ?? this.defaultToolset;
    if (!selection) return null;
    try {
      return resolveSelection(selection, await this.published(scenario, true), scenario).toString();
    } catch (err) {
      const whose = asked ? "" : "the deployment's toolset (BENCHME_TOOLSET) cannot be served: ";
      if (err instanceof ToolsetUnavailable) throw new WorkspaceError(422, "TOOLSET_UNAVAILABLE", `${whose}${err.message}`);
      if (err instanceof ToolsetDirectoryError) throw new WorkspaceError(502, "TOOLSETS_UNKNOWN", `${whose}${err.message}`);
      throw err;
    }
  }

  /** Semantic validation, separate from create so a caller can reject BEFORE spending a rate-limit unit. */
  validate(input: CreateInput): { ttl: number; doors: DoorSet | null; toolset: ToolsetSelection | null } {
    if (!this.d.scenarios.has(input.scenario)) throw new WorkspaceError(422, "UNKNOWN_SCENARIO", `unknown scenario "${input.scenario}"`);
    const missing = (this.d.scenarios.get(input.scenario).apps ?? []).filter((name) => !this.d.apps.get(name));
    if (missing.length > 0) {
      throw new WorkspaceError(422, "SCENARIO_UNAVAILABLE", `scenario "${input.scenario}" needs ${missing.join(", ")}, which this deployment does not serve`);
    }
    const ttl = input.ttlSeconds ?? this.d.defaultTtlSeconds;
    if (ttl <= 0 || ttl > this.d.maxTtlSeconds) throw new WorkspaceError(422, "BAD_TTL", `ttlSeconds must be 1..${this.d.maxTtlSeconds}`);
    return { ttl, doors: input.doors ? doorsAsked(input.doors) : null, toolset: input.toolset !== undefined ? toolsetAsked(input.toolset) : null };
  }

  /** Everything a creation is checked for, the sites asked for their toolsets included: what `create` goes on from. */
  async prepare(input: CreateInput): Promise<Prepared> {
    const { ttl, doors, toolset } = this.validate(input);
    return { ttl, doors, toolset: await this.mintedToolset(input.scenario, toolset) };
  }

  async create(input: CreateInput, prepared?: Prepared): Promise<Workspace> {
    const { ttl, doors, toolset } = prepared ?? (await this.prepare(input));
    const seed = input.seed ?? Math.floor(Math.random() * 2_000_000_000) + 1;
    const created = await this.d.repo.create({
      id: newWorkspaceId(),
      scenario: input.scenario,
      seed,
      expiresAt: new Date(this.now().getTime() + ttl * 1000),
      // Kept as asked: a workspace created with its own doors keeps them whatever the deployment's become.
      doors: doors?.list() ?? null,
      // Whole ids, decided now: a workspace keeps the definitions it was minted with.
      toolset,
    });
    try {
      await this.d.seeder.seed(created);
    } catch (err) {
      await this.d.repo.delete(created.id);
      throw new WorkspaceError(502, "SEED_FAILED", (err as Error).message);
    }
    return created;
  }

  async get(id: string): Promise<Workspace> {
    const w = await this.d.repo.get(id);
    if (!w) throw new WorkspaceError(404, "NOT_FOUND", `workspace ${id} not found`);
    return w;
  }

  /** Marks the workspace finalized (first call wins) and issues a receipt logged in core.receipts. */
  async finalize(id: string): Promise<{ workspace: Workspace; receipt: string }> {
    const at = this.now();
    const w = await this.d.repo.finalize(id, at);
    if (!w) throw new WorkspaceError(404, "NOT_FOUND", `workspace ${id} not found`);
    const nonce = randomBytes(8).toString("hex");
    const ts = at.getTime();
    const receipt = this.d.receipts.sign(`ws-${id}`, "OK", nonce, ts);
    await this.d.pool.query(
      `INSERT INTO core.receipts (receipt, workspace_id, scope, verdict, nonce, ts, details)
       VALUES ($1, $2, $3, 'OK', $4, $5, '[]'::jsonb) ON CONFLICT (receipt) DO NOTHING`,
      [receipt, id, `ws-${id}`, nonce, ts],
    );
    return { workspace: w, receipt };
  }

  /** The workspace, while requests may still be proxied into it (it exists and has not expired); null otherwise. */
  async servable(id: string): Promise<Workspace | null> {
    const w = await this.d.repo.get(id);
    return w && w.expiresAt.getTime() > this.now().getTime() ? w : null;
  }

  /**
   * A SHARED workspace: `shared-<scenario>-<seed>` resolves to one long-lived
   * workspace created on first use, so a benchmark can attach an MCP server at
   * a fixed URL without minting anything per run. Only for READ-ONLY tasks —
   * concurrent writers would see each other. Never expires on its own. It is served through the deployment's doors,
   * and its sites serve the deployment's toolsets as they were when it was created.
   */
  async resolveShared(alias: string): Promise<string | null> {
    const m = /^shared-([a-z0-9][a-z0-9-]*)-(\d{1,10})$/.exec(alias);
    if (!m) return null;
    const scenario = m[1] as string;
    const seed = Number(m[2]);
    if (!this.d.scenarios.has(scenario) || seed < 1 || seed > 2_147_483_646) return null;
    const existing = await this.d.repo.getByAlias(alias);
    if (existing && existing.expiresAt.getTime() > this.now().getTime()) return existing.id;
    // Minted with the deployment's toolsets as they are when it is first used, and kept with them.
    const toolset = await this.mintedToolset(scenario, null);
    const created = await this.d.repo.create({ id: newWorkspaceId(), scenario, seed, expiresAt: new Date(this.now().getTime() + 10 * 365 * 86_400_000), alias, toolset });
    try {
      await this.d.seeder.seed(created);
    } catch (err) {
      await this.d.repo.delete(created.id);
      throw new WorkspaceError(502, "SEED_FAILED", (err as Error).message);
    }
    return created.id;
  }

  async reap(limit = 100): Promise<string[]> {
    const ids = await this.d.repo.listExpired(this.now(), limit);
    for (const id of ids) await this.d.repo.delete(id);
    return ids;
  }
}

/** The doors a caller asked for, refusing a name that is no door. */
function doorsAsked(names: readonly string[]): DoorSet {
  try {
    return DoorSet.of(names);
  } catch (err) {
    if (err instanceof UnknownDoorError) throw new WorkspaceError(422, "UNKNOWN_DOOR", err.message);
    throw err;
  }
}

/** The toolsets a caller asked for, refusing what is not a selection. */
function toolsetAsked(asked: string | Readonly<Record<string, string>>): ToolsetSelection {
  try {
    return typeof asked === "string" ? ToolsetSelection.parse(asked) : ToolsetSelection.of(asked);
  } catch (err) {
    if (err instanceof BadToolsetError) throw new WorkspaceError(422, "BAD_TOOLSET", err.message);
    throw err;
  }
}
