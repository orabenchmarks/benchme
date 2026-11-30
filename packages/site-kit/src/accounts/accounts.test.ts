import { createPool, migrate, newWorkspaceId, type Pool } from "@benchme/core";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuthService } from "../auth-service.js";
import { CallerScope } from "../doors/caller.js";
import { SIGN_IN_TOOLS, registerSignInTools } from "../doors/sign-in-tools.js";
import { MemoryPaymentsRepo } from "../payments/repo.js";
import { ToolRegistry, isDescribed, missingToolMetadata } from "../tool-registry.js";
import { toolInputJsonSchema } from "../tool-schema.js";
import { MemoryUsersRepo, PgUsersRepo } from "../users-repo.js";
import { ACCOUNT_TOOLS, registerAccountTools } from "./account-tools.js";
import { Accounts, MemoryProfilesRepo, PROFILE_MIGRATIONS, PgProfilesRepo, profilesSql, type Profile, type ProfilesRepo } from "./profiles.js";
import { personaMethodId, seedPersonaAccounts, type SeedPersona } from "./seed-personas.js";

const DB = process.env.DATABASE_URL;
const SCHEMA = "sitekit_accounts_test";
const MAREN: SeedPersona = {
  id: "p-014", name: "Maren Okafor", email: "Maren.Okafor@inbox.example", password: "ember-4821-hazel", phone: "555-0114", birthDate: "1988-05-17",
  address: { line1: "12 Alder Street", city: "Ostrand", postcode: "20417" },
  cards: [{ id: "card-1", number: "4242424242424242", expMonth: 8, expYear: 2029 }, { id: "card-2", number: "378282246310005", expMonth: 1, expYear: 2030 }],
  household: [{ name: "Theo Okafor", relation: "child", birthDate: "2018-09-02" }, { name: "Dario Brandt", relation: "partner", birthDate: "1987-01-20" }],
  accounts: ["care", "stays"],
};
const PROFILE: Profile = { email: "maren.okafor@inbox.example", phone: "555-0114", birthDate: "1988-05-17", address: { line1: "12 Alder Street", city: "Ostrand", postcode: "20417" }, household: [...MAREN.household] };

let pool: Pool;
beforeAll(async () => {
  if (!DB) return;
  pool = createPool(DB, 4);
  await migrate(pool, "core", join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "apps", "gateway", "migrations"));
  await pool.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`);
  await pool.query(`CREATE TABLE IF NOT EXISTS ${SCHEMA}.users (workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE, email TEXT NOT NULL, password_hash TEXT NOT NULL, display_name TEXT NOT NULL, verified_at TIMESTAMPTZ, api_token TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (workspace_id, email));
CREATE TABLE IF NOT EXISTS ${SCHEMA}.sessions (workspace_id TEXT NOT NULL, token TEXT NOT NULL, email TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, PRIMARY KEY (workspace_id, token));`);
  await pool.query(profilesSql(SCHEMA));
});
afterAll(async () => {
  await pool?.end();
});
async function workspace(kind: string): Promise<string> {
  const ws = newWorkspaceId();
  if (kind === "postgres") await pool.query("INSERT INTO core.workspaces (id, scenario, seed, expires_at) VALUES ($1, 'test', 1, now() + interval '1 hour')", [ws]);
  return ws;
}

const REPOS: [string, () => ProfilesRepo][] = [
  ["memory", () => new MemoryProfilesRepo()],
  ["postgres", () => new PgProfilesRepo(pool, SCHEMA)],
];

describe.each(REPOS)("profiles (%s)", (kind, make) => {
  const skip = kind === "postgres" && !DB;

  it.skipIf(skip)("keeps a profile by its account, replaces it when put again, and has none for anyone else", async () => {
    const profiles = make();
    const ws = await workspace(kind);
    expect(await profiles.get(ws, PROFILE.email)).toBeNull();
    await profiles.put(ws, PROFILE);
    expect(await profiles.get(ws, PROFILE.email)).toEqual(PROFILE);
    await profiles.put(ws, { ...PROFILE, phone: null, address: null, household: null, birthDate: null });
    expect(await profiles.get(ws, PROFILE.email)).toEqual({ email: PROFILE.email, phone: null, birthDate: null, address: null, household: null });
    expect(await profiles.get(ws, "someone.else@inbox.example")).toBeNull();
    expect(await profiles.get(await workspace(kind), PROFILE.email)).toBeNull();
  });

  // A date of birth is a day, not a moment: it comes back as the text it went in as, whatever the zone.
  it.skipIf(skip)("gives a date of birth back as it was given", async () => {
    const profiles = make();
    const ws = await workspace(kind);
    await profiles.put(ws, { ...PROFILE, birthDate: "2018-01-01", household: [{ name: "T", relation: "child", birthDate: "2018-12-31" }] });
    const read = await profiles.get(ws, PROFILE.email);
    expect([read?.birthDate, read?.household?.[0]?.birthDate]).toEqual(["2018-01-01", "2018-12-31"]);
  });
});

describe("an account as its owner reads it", () => {
  const accountsWith = async (profile: Profile | null) => {
    const users = new MemoryUsersRepo();
    await users.createUser("ws", "maren.okafor@inbox.example", "x:y", "Maren Okafor");
    const profiles = new MemoryProfilesRepo();
    if (profile) await profiles.put("ws", profile);
    return new Accounts({ users, profiles });
  };

  it("is the sign-in's name and the profile's rest; someone who signed up themselves has the name alone", async () => {
    expect(await (await accountsWith(PROFILE)).getAccount("ws", " MAREN.Okafor@inbox.example ")).toEqual({ email: PROFILE.email, name: "Maren Okafor", phone: "555-0114", birthDate: "1988-05-17", address: PROFILE.address, household: PROFILE.household });
    expect(await (await accountsWith(null)).getAccount("ws", PROFILE.email)).toEqual({ email: PROFILE.email, name: "Maren Okafor", phone: null, birthDate: null, address: null });
    expect(await (await accountsWith(PROFILE)).getAccount("ws", "nobody@inbox.example")).toBeNull();
  });

  // One profile, one field varied: whether the site keeps a household.
  it("carries a household only where the site keeps one: kept and empty is an empty list, not kept is no field", async () => {
    expect(await (await accountsWith({ ...PROFILE, household: [] })).getAccount("ws", PROFILE.email)).toHaveProperty("household", []);
    expect(await (await accountsWith({ ...PROFILE, household: null })).getAccount("ws", PROFILE.email)).not.toHaveProperty("household");
  });
});

describe("the account tools of a cuj-v2 site", () => {
  const auth = new AuthService({ users: new MemoryUsersRepo(), mailer: { deliver: async () => undefined }, sessionTtlSeconds: 60, tokenPrefix: "t", verification: { subject: "s", body: (code) => code } });
  const deps = { auth, callers: new CallerScope(), account: new Accounts({ users: new MemoryUsersRepo(), profiles: new MemoryProfilesRepo() }) };
  const tools = registerAccountTools(new ToolRegistry<{ workspaceId: string }>({ vertical: "health" }), deps);
  const old = registerSignInTools(new ToolRegistry<{ workspaceId: string }>(), deps);

  it("are the five sign-in tools and get_account, each with its full metadata, on every page", () => {
    expect(tools.list().map((t) => t.name)).toEqual([...ACCOUNT_TOOLS]);
    expect(ACCOUNT_TOOLS).toEqual([...SIGN_IN_TOOLS, "get_account"]);
    for (const t of tools.list()) {
      expect([t.name, missingToolMetadata(t), t.pages, t.vertical]).toEqual([t.name, [], ["*"], "health"]);
      expect([t.name, JSON.stringify(toolInputJsonSchema(t)).includes("$ref")]).toEqual([t.name, false]);
      // Every field of every input says what it is.
      for (const [field, schema] of Object.entries(t.input)) expect([t.name, field, typeof schema.description]).toEqual([t.name, field, "string"]);
    }
    expect(tools.list().map((t) => [t.name, t.effect])).toEqual([["sign_up", "account"], ["verify_email", "account"], ["sign_in", "account"], ["sign_out", "account"], ["whoami", "read"], ["get_account", "read"]]);
    expect(tools.list().filter((t) => t.hints?.readOnly).map((t) => t.name)).toEqual(["whoami", "get_account"]);
  });

  it("may be put on some pages only", () => {
    const some = registerAccountTools(new ToolRegistry<{ workspaceId: string }>(), { ...deps, pages: ["account", "sign-in"] });
    expect(some.forPage("account").map((t) => t.name)).toEqual([...ACCOUNT_TOOLS]);
    expect(some.forPage("home")).toEqual([]);
  });

  it("leave the older sites' sign-in tools as they were: the same five, with no metadata at all", () => {
    expect(old.list().map((t) => t.name)).toEqual([...SIGN_IN_TOOLS]);
    for (const t of old.list()) {
      expect([t.name, isDescribed(t), Object.keys(t).sort()]).toEqual([t.name, false, ["description", "handler", "input", "name"]]);
    }
  });

  it("take the same arguments as the older ones, and none that says who is asking", () => {
    for (const name of SIGN_IN_TOOLS) expect([name, Object.keys(tools.get(name)!.input)]).toEqual([name, Object.keys(old.get(name)!.input)]);
    expect(Object.keys(tools.get("get_account")!.input)).toEqual([]);
  });

  it("say that the inbox shows a person's own mail, which is what a persona signing up needs to know", () => {
    expect(tools.get("sign_up")!.description).toMatch(/the workspace inbox shows your own mail and mail to any address new to the workspace/);
  });
});

describe("personaMethodId", () => {
  it("is derived from the persona and the card, so a key can name it before any workspace exists", () => {
    expect([personaMethodId("p-014", "card-1"), personaMethodId("p-001", "card-3")]).toEqual(["pm_p014c1", "pm_p001c3"]);
  });
});

describe.skipIf(!DB)("seedPersonaAccounts (real Postgres)", () => {
  const seed = async (over: { site?: string; household?: boolean; profiles?: boolean; payments?: boolean } = {}) => {
    const ws = await workspace("postgres");
    const payments = new MemoryPaymentsRepo();
    const profiles = new PgProfilesRepo(pool, SCHEMA);
    const seeded = await seedPersonaAccounts({
      pool, schema: SCHEMA, site: over.site ?? "care", ws, personas: [MAREN],
      ...(over.payments === false ? {} : { payments }), ...(over.profiles === false ? {} : { profiles }), ...(over.household === undefined ? {} : { household: over.household }),
    });
    const users = new PgUsersRepo(pool, SCHEMA);
    return { ws, seeded, payments, profiles, users, account: new Accounts({ users, profiles }), auth: new AuthService({ users, mailer: { deliver: async () => undefined }, sessionTtlSeconds: 60, tokenPrefix: "t", verification: { subject: "s", body: (c) => c } }) };
  };

  it("makes the persona a verified user who signs in with their own password, by their email in lower case", async () => {
    const { ws, seeded, auth, users } = await seed();
    expect(seeded).toEqual({ accounts: 1, methods: 2 });
    expect(await users.getUser(ws, "maren.okafor@inbox.example")).toMatchObject({ email: "maren.okafor@inbox.example", displayName: "Maren Okafor", verifiedAt: expect.any(Date) });
    expect((await auth.login(ws, MAREN.email, MAREN.password)).token).toMatch(/^[0-9a-f]{48}$/);
    await expect(auth.login(ws, MAREN.email, "ember-4821-hazeL")).rejects.toThrow(/wrong email or password/);
  });

  // The persona is the same each time; only the site asked about differs.
  it("gives a persona nothing on a site they have no account on", async () => {
    const { ws, seeded, users, payments, profiles } = await seed({ site: "market" });
    expect(seeded).toEqual({ accounts: 0, methods: 0 });
    expect(await users.getUser(ws, "maren.okafor@inbox.example")).toBeNull();
    expect(await payments.listMethods(ws, "maren.okafor@inbox.example")).toEqual([]);
    expect(await profiles.get(ws, "maren.okafor@inbox.example")).toBeNull();
  });

  it("saves their cards in their order, under the ids a key can name, with the numbers kept for charging and out of every read", async () => {
    const { ws, payments } = await seed();
    const listed = await payments.listMethods(ws, "maren.okafor@inbox.example");
    expect(listed).toEqual([
      { id: "pm_p014c1", brand: "visa", last4: "4242", expMonth: 8, expYear: 2029, label: "Visa ending 4242" },
      { id: "pm_p014c2", brand: "amex", last4: "0005", expMonth: 1, expYear: 2030, label: "Amex ending 0005" },
    ]);
    expect((await payments.storedMethod(ws, "maren.okafor@inbox.example", "pm_p014c2"))?.number).toBe("378282246310005");
  });

  // One field varied: whether the site keeps households.
  it("keeps the household only on a site that keeps one, and the rest of the profile either way", async () => {
    const kept = await seed({ household: true });
    const notKept = await seed({ household: false });
    const byDefault = await seed();
    expect(await kept.account.getAccount(kept.ws, MAREN.email)).toEqual({ email: "maren.okafor@inbox.example", name: "Maren Okafor", phone: "555-0114", birthDate: "1988-05-17", address: MAREN.address, household: MAREN.household });
    for (const site of [notKept, byDefault]) expect(await site.account.getAccount(site.ws, MAREN.email)).toEqual({ email: "maren.okafor@inbox.example", name: "Maren Okafor", phone: "555-0114", birthDate: "1988-05-17", address: MAREN.address });
  });

  it("seeds a site that takes no money, or keeps no profiles, with what it does keep", async () => {
    const noMoney = await seed({ payments: false });
    expect(noMoney.seeded).toEqual({ accounts: 1, methods: 0 });
    const noProfiles = await seed({ profiles: false });
    expect(await noProfiles.profiles.get(noProfiles.ws, "maren.okafor@inbox.example")).toBeNull();
    expect(await noProfiles.account.getAccount(noProfiles.ws, MAREN.email)).toMatchObject({ name: "Maren Okafor", phone: null });
  });

  it("refuses a persona whose card is of no brand the sites take, rather than seed a method nothing can charge", async () => {
    const ws = await workspace("postgres");
    const odd = { ...MAREN, cards: [{ id: "card-1", number: "6011111111111117", expMonth: 1, expYear: 2030 }] };
    await expect(seedPersonaAccounts({ pool, schema: SCHEMA, site: "care", ws, personas: [odd], payments: new MemoryPaymentsRepo() })).rejects.toThrow(/p-014 carries a card of no brand/);
  });

  it("has its table from the kit's one migration", () => {
    expect(PROFILE_MIGRATIONS.map((m) => m.suffix)).toEqual(["profiles"]);
  });
});
