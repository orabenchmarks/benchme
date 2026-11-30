import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PROFILE_MIGRATIONS } from "./accounts/profiles.js";
import { FAULT_MIGRATIONS } from "./faults/faults.js";
import { PAYMENT_MIGRATIONS } from "./payments/schema.js";
import { QUOTE_MIGRATIONS } from "./quotes/quotes.js";

const APPS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "apps");

/** What a site's composition root builds, and the migrations the kit holds that site's schema to for it. */
const PARTS = [
  { builds: "new PgPaymentsRepo(", migrations: PAYMENT_MIGRATIONS },
  { builds: "new PgQuotesRepo(", migrations: QUOTE_MIGRATIONS },
  { builds: "new PgFaults(", migrations: FAULT_MIGRATIONS },
  { builds: "new PgProfilesRepo(", migrations: PROFILE_MIGRATIONS },
] as const;

/** A migration of the kit's that an app's migrations lack, or carry with another text: `<app>: NNN_<suffix>.sql`. */
function missing(appsDir: string): string[] {
  const out: string[] = [];
  for (const app of readdirSync(appsDir).sort()) {
    const root = join(appsDir, app, "src", "build-app.ts");
    if (!existsSync(root)) continue;
    const source = readFileSync(root, "utf8");
    const dir = join(appsDir, app, "migrations");
    const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".sql")) : [];
    for (const part of PARTS) {
      if (!source.includes(part.builds)) continue;
      for (const m of part.migrations) {
        const file = files.find((f) => f.replace(/^\d+_/, "") === `${m.suffix}.sql`);
        if (!file || !readFileSync(join(dir, file), "utf8").includes(m.sql(app))) out.push(`${app}: NNN_${m.suffix}.sql`);
      }
    }
  }
  return out;
}

// Each app owns its schema, so each carries its own copy of the kit's tables (as of the ledger's): a copy that
// drifted, or was left out, would be a site whose payments, quotes, faults or profiles the kit cannot read or write.
describe("the sites' copies of the kit's payment, quote, fault and profile migrations", () => {
  it("are there, with the kit's text for the site's own schema, in every app that builds the repository they are for", () => {
    expect(missing(APPS)).toEqual([]);
  });

  // No app builds these yet, so the check above passes with nothing to check: here it is, biting, on apps made for it.
  it("finds a site that builds a repository without its migration, or with another text, and is content once the kit's is there", () => {
    const dir = mkdtempSync(join(tmpdir(), "kit-migrations-"));
    try {
      const app = (name: string, source: string, files: Record<string, string>) => {
        mkdirSync(join(dir, name, "src"), { recursive: true });
        mkdirSync(join(dir, name, "migrations"), { recursive: true });
        writeFileSync(join(dir, name, "src", "build-app.ts"), source);
        for (const [file, sql] of Object.entries(files)) writeFileSync(join(dir, name, "migrations", file), sql);
      };
      const payments = PAYMENT_MIGRATIONS[0]!;
      app("whole", "new PgPaymentsRepo(db.pool, \"whole\"); new PgFaults(pool, \"whole\");", { "005_payments.sql": `-- whole\n${payments.sql("whole")}`, "006_faults.sql": FAULT_MIGRATIONS[0]!.sql("whole") });
      app("forgot", "new PgPaymentsRepo(db.pool, \"forgot\");", { "001_forgot.sql": "CREATE SCHEMA forgot;" });
      app("drifted", "new PgQuotesRepo(db.pool, \"drifted\");", { "004_quotes.sql": QUOTE_MIGRATIONS[0]!.sql("drifted").replace("total_cents", "total") });
      app("copied", "new PgProfilesRepo(db.pool, \"copied\");", { "004_profiles.sql": PROFILE_MIGRATIONS[0]!.sql("whole") });
      app("plain", "new PgUsersRepo(db.pool, \"plain\");", {});
      expect(missing(dir)).toEqual(["copied: NNN_profiles.sql", "drifted: NNN_quotes.sql", "forgot: NNN_payments.sql"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("name one file each, and no two the same", () => {
    const suffixes = PARTS.flatMap((p) => p.migrations.map((m) => m.suffix));
    expect(suffixes).toEqual(["payments", "quotes", "faults", "profiles"]);
    for (const part of PARTS) for (const m of part.migrations) expect(m.sql("stays")).toContain("stays.");
  });
});
