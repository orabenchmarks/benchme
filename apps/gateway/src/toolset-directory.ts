import { isToolsetId } from "@benchme/core";
import { z } from "zod";
import type { AppTarget } from "./app-registry.js";

/** The toolsets one site publishes: its ids, and the one it serves a workspace minted with none. */
export type SiteToolsets = { default: string; ids: string[] };

/**
 * What the sites of a deployment publish, asked of the sites themselves: a workspace is minted with a toolset only
 * when every site it is for serves that toolset now, whatever any file says.
 */
export interface ToolsetDirectory {
  /** What `app` publishes; null for an app that publishes no toolsets (a site older than toolsets, the inbox, the verifier). */
  of(app: AppTarget): Promise<SiteToolsets | null>;
}

/** No site publishes a toolset: every workspace is served every site's own tools, as before toolsets. */
export const NO_TOOLSETS: ToolsetDirectory = { of: async () => null };

export class ToolsetDirectoryError extends Error {
  constructor(
    readonly app: string,
    message: string,
  ) {
    super(message);
    this.name = "ToolsetDirectoryError";
  }
}

/** The path a site answers the question at (site-kit's TOOLSETS_PATH): outside any workspace, on the site's own address. */
export const TOOLSETS_PATH = "/internal/toolsets";

const answer = z.object({ default: z.string().refine(isToolsetId), toolsets: z.array(z.object({ id: z.string().refine(isToolsetId) })).min(1) });

/**
 * Asks each site at `<its address>/internal/toolsets`, and keeps an answer for a few seconds: minting a workspace
 * asks every site of its scenario, and a site's toolsets change only when it restarts. A site that answers 404 (it
 * has no such page) or 401 (it is older than the page) publishes none. Anything else is a site that could not be
 * asked, and the mint that needed it fails saying so: a workspace is never minted on a guess.
 */
export class HttpToolsetDirectory implements ToolsetDirectory {
  private readonly kept = new Map<string, { at: number; value: SiteToolsets | null }>();

  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly ttlMs = 10_000,
    private readonly now: () => number = Date.now,
  ) {}

  async of(app: AppTarget): Promise<SiteToolsets | null> {
    const kept = this.kept.get(app.name);
    if (kept && this.now() - kept.at < this.ttlMs) return kept.value;
    const value = await this.ask(app);
    this.kept.set(app.name, { at: this.now(), value });
    return value;
  }

  private async ask(app: AppTarget): Promise<SiteToolsets | null> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${app.baseUrl}${TOOLSETS_PATH}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(5000) });
    } catch (err) {
      throw new ToolsetDirectoryError(app.name, `${app.name} could not be asked for its toolsets: ${(err as Error).message}`);
    }
    if (res.status === 404 || res.status === 401) return null;
    const read = res.ok ? answer.safeParse(await res.json().catch(() => null)) : null;
    if (!read?.success) throw new ToolsetDirectoryError(app.name, `${app.name} answered ${res.status} when asked for its toolsets, and nothing that lists them`);
    return { default: read.data.default, ids: read.data.toolsets.map((t) => t.id) };
  }
}
