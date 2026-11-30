import type { Pool } from "@benchme/core";
import { read, type LedgerRules } from "../ledger/rules.js";
import { checked } from "../ledger/schema.js";
import type { UsersRepo } from "../users-repo.js";

export type PostalAddress = { line1: string; city: string; postcode: string };
export type HouseholdMember = { name: string; relation: string; birthDate: string };

/** What a site keeps about an account beyond its sign-in: null where it keeps nothing. */
export type Profile = {
  email: string;
  phone: string | null;
  birthDate: string | null;
  address: PostalAddress | null;
  /** The people the account holder lives with, on a site that keeps them (dependants, fellow travellers); null on one that does not. */
  household: HouseholdMember[] | null;
};

/** An account as its owner reads it: who they are on the site. `household` is there only on a site that keeps one. */
export type Account = { email: string; name: string; phone: string | null; birthDate: string | null; address: PostalAddress | null; household?: HouseholdMember[] };

/** A site's profiles, per workspace, by the account's email (trimmed, lower-cased). */
export interface ProfilesRepo {
  get(ws: string, email: string): Promise<Profile | null>;
  /** Keeps the profile, replacing the account's earlier one. */
  put(ws: string, profile: Profile): Promise<void>;
}

/** The read every door makes of an account: ledgered by the site (`ACCOUNT_LEDGER`). */
export interface AccountReader {
  /** The account with that email; null when the site has none. */
  getAccount(ws: string, email: string): Promise<Account | null>;
}

/** What a site's ledger keeps of it: a read of one account, by whom and through which door. */
export const ACCOUNT_LEDGER: LedgerRules<AccountReader> = { getAccount: read("account", ([email]) => email.trim().toLowerCase()) };

/** An account from the two places a site keeps it: the sign-in's users (the name) and the profile (the rest). */
export class Accounts implements AccountReader {
  constructor(private readonly d: { users: Pick<UsersRepo, "getUser">; profiles: ProfilesRepo }) {}

  async getAccount(ws: string, email: string): Promise<Account | null> {
    const address = email.trim().toLowerCase();
    const user = await this.d.users.getUser(ws, address);
    if (!user) return null;
    const profile = await this.d.profiles.get(ws, address);
    return {
      email: user.email,
      name: user.displayName,
      phone: profile?.phone ?? null,
      birthDate: profile?.birthDate ?? null,
      address: profile?.address ?? null,
      ...(profile?.household ? { household: profile.household } : {}),
    };
  }
}

export class MemoryProfilesRepo implements ProfilesRepo {
  private readonly profiles = new Map<string, Profile>();

  async get(ws: string, email: string): Promise<Profile | null> {
    const p = this.profiles.get(`${ws} ${email}`);
    return p ? structuredClone(p) : null;
  }

  async put(ws: string, profile: Profile): Promise<void> {
    this.profiles.set(`${ws} ${profile.email}`, structuredClone(profile));
  }
}

type PRow = { email: string; phone: string | null; birth_date: string | null; address: PostalAddress | null; household: HouseholdMember[] | null };

/** The `profiles` table under a site's own schema. */
export class PgProfilesRepo implements ProfilesRepo {
  private readonly s: string;
  constructor(
    private readonly pool: Pool,
    schema: string,
  ) {
    this.s = checked(schema);
  }

  async get(ws: string, email: string): Promise<Profile | null> {
    const r = await this.pool.query<PRow>(`SELECT email, phone, birth_date, address, household FROM ${this.s}.profiles WHERE workspace_id = $1 AND email = $2`, [ws, email]);
    const row = r.rows[0];
    return row ? { email: row.email, phone: row.phone, birthDate: row.birth_date, address: row.address, household: row.household } : null;
  }

  async put(ws: string, p: Profile): Promise<void> {
    await this.pool.query(
      `INSERT INTO ${this.s}.profiles (workspace_id, email, phone, birth_date, address, household) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)
       ON CONFLICT (workspace_id, email) DO UPDATE SET phone = EXCLUDED.phone, birth_date = EXCLUDED.birth_date, address = EXCLUDED.address, household = EXCLUDED.household`,
      [ws, p.email, p.phone, p.birthDate, p.address ? JSON.stringify(p.address) : null, p.household ? JSON.stringify(p.household) : null],
    );
  }
}

/**
 * The profiles table, for one app schema: every site with `get_account` carries this text (`NNN_profiles.sql`). A
 * date of birth is kept as the text it was given ("YYYY-MM-DD"), so no time zone can move it a day.
 */
export function profilesTableSql(schema: string): string {
  const s = checked(schema);
  return `CREATE TABLE IF NOT EXISTS ${s}.profiles (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  phone        TEXT,
  birth_date   TEXT,
  address      JSONB,
  household    JSONB,
  PRIMARY KEY (workspace_id, email)
);
`;
}

/** The profiles' migrations, in order: the file suffix each site names one with, and its text for that site's schema. */
export const PROFILE_MIGRATIONS: readonly { suffix: string; sql: (schema: string) => string }[] = [{ suffix: "profiles", sql: profilesTableSql }];
export const profilesSql = (schema: string): string => PROFILE_MIGRATIONS.map((m) => m.sql(schema)).join("\n");
