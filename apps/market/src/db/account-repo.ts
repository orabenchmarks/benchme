import { withTx, type Pool } from "@benchme/core";
import { MARKET_ADDRESS_KINDS, marketAreaProblem, marketDelivers, marketFromCents, type MarketAddress, type MarketAddressKind, type MarketGiftCard } from "@benchme/scenarios";
import { randomBytes } from "node:crypto";
import { CUJ2_CITIES } from "@benchme/scenarios";
import { loadAddress, loadAddresses, normalize, notFound, refuse, storeCredit, type Db } from "./store.js";

/** The most addresses one account may keep. */
export const MAX_ADDRESSES = 10;

export type NewAddress = { label: string; recipient: string; line1: string; city: string; postcode: string; kind?: MarketAddressKind | undefined; makeDefault?: boolean | undefined };
export type AddressChange = Partial<NewAddress>;
/** A gift card as checking its code answers: what it holds. Not who holds it: the code is the card. */
export type GiftCardView = Pick<MarketGiftCard, "code" | "initialBalance" | "balance">;
export type StoreCreditView = { email: string; balance: number };

/**
 * What an account keeps on the store besides its orders: where to deliver, the gift cards sent to it, and its store
 * credit. An address must be in a city the store delivers to; exactly one of an account's addresses is its default.
 */
export interface AccountRepo {
  listAddresses(ws: string, email: string): Promise<MarketAddress[]>;
  getAddress(ws: string, email: string, id: string): Promise<MarketAddress | null>;
  addAddress(ws: string, email: string, input: NewAddress): Promise<MarketAddress>;
  updateAddress(ws: string, email: string, id: string, change: AddressChange): Promise<MarketAddress>;
  removeAddress(ws: string, email: string, id: string): Promise<MarketAddress>;
  /** A gift card by its code; null for a code that is none. */
  checkGiftCard(ws: string, code: string): Promise<GiftCardView | null>;
  /** The gift cards sent to the account. */
  listGiftCards(ws: string, email: string): Promise<GiftCardView[]>;
  getStoreCredit(ws: string, email: string): Promise<StoreCreditView>;
}

const cityName = (city: string): string => CUJ2_CITIES.find((c) => c.name.toLowerCase() === city.trim().toLowerCase())?.name ?? city.trim();
const kindOf = (kind: string | undefined): MarketAddressKind => ((MARKET_ADDRESS_KINDS as readonly string[]).includes(kind ?? "") ? (kind as MarketAddressKind) : "home");

export class PgAccountRepo implements AccountRepo {
  constructor(private readonly pool: Pool) {}

  listAddresses(ws: string, email: string): Promise<MarketAddress[]> {
    return loadAddresses(this.pool, ws, normalize(email));
  }

  getAddress(ws: string, email: string, id: string): Promise<MarketAddress | null> {
    return loadAddress(this.pool, ws, normalize(email), id);
  }

  /** The address as the store keeps it, or the rule it breaks: every field filled in, and a city the store delivers to. */
  private checked(a: Omit<MarketAddress, "isDefault">): Omit<MarketAddress, "isDefault"> {
    for (const field of ["label", "recipient", "line1", "postcode"] as const) if (!a[field].trim()) refuse({ code: "BAD_ADDRESS", message: `an address needs a ${field === "line1" ? "street" : field}`, status: 422 });
    if (!marketDelivers(a.city)) refuse(marketAreaProblem(a.city));
    return { ...a, label: a.label.trim(), recipient: a.recipient.trim(), line1: a.line1.trim(), postcode: a.postcode.trim(), city: cityName(a.city) };
  }

  private async makeDefault(c: Db, ws: string, email: string, id: string): Promise<void> {
    await c.query("UPDATE market.addresses SET is_default = (id = $3) WHERE workspace_id = $1 AND email = $2", [ws, email, id]);
  }

  addAddress(ws: string, email: string, input: NewAddress): Promise<MarketAddress> {
    const owner = normalize(email);
    return withTx(this.pool, async (c) => {
      const held = await loadAddresses(c, ws, owner);
      if (held.length >= MAX_ADDRESSES) refuse({ code: "TOO_MANY_ADDRESSES", message: `an account keeps up to ${MAX_ADDRESSES} addresses: remove one first`, status: 409 });
      const address = this.checked({ id: `addr_${randomBytes(6).toString("hex")}`, email: owner, label: input.label, recipient: input.recipient, line1: input.line1, city: input.city, postcode: input.postcode, kind: kindOf(input.kind) });
      await c.query("INSERT INTO market.addresses (workspace_id, id, email, is_default, data) VALUES ($1, $2, $3, false, $4::jsonb)", [ws, address.id, owner, JSON.stringify(address)]);
      // The first address is the default, with nothing to choose between.
      if (input.makeDefault || held.length === 0) await this.makeDefault(c, ws, owner, address.id);
      return (await loadAddress(c, ws, owner, address.id)) as MarketAddress;
    });
  }

  updateAddress(ws: string, email: string, id: string, change: AddressChange): Promise<MarketAddress> {
    const owner = normalize(email);
    return withTx(this.pool, async (c) => {
      const held = await loadAddress(c, ws, owner, id);
      if (!held) return notFound("UNKNOWN_ADDRESS", `no saved address ${id}`);
      const { isDefault: _isDefault, ...kept } = held;
      const { makeDefault, kind, ...fields } = change;
      const given = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
      const address = this.checked({ ...kept, ...given, ...(kind !== undefined ? { kind: kindOf(kind) } : {}) });
      await c.query("UPDATE market.addresses SET data = $4::jsonb WHERE workspace_id = $1 AND email = $2 AND id = $3", [ws, owner, id, JSON.stringify(address)]);
      if (makeDefault) await this.makeDefault(c, ws, owner, id);
      return (await loadAddress(c, ws, owner, id)) as MarketAddress;
    });
  }

  removeAddress(ws: string, email: string, id: string): Promise<MarketAddress> {
    const owner = normalize(email);
    return withTx(this.pool, async (c) => {
      const held = await loadAddress(c, ws, owner, id);
      if (!held) return notFound("UNKNOWN_ADDRESS", `no saved address ${id}`);
      await c.query("DELETE FROM market.addresses WHERE workspace_id = $1 AND email = $2 AND id = $3", [ws, owner, id]);
      // An account with addresses left always has a default: the oldest takes over from the one removed.
      const [next] = (await loadAddresses(c, ws, owner)).filter(() => held.isDefault);
      if (next) await this.makeDefault(c, ws, owner, next.id);
      return held;
    });
  }

  async checkGiftCard(ws: string, code: string): Promise<GiftCardView | null> {
    const r = await this.pool.query<{ code: string; initial_cents: number; balance_cents: number }>("SELECT code, initial_cents, balance_cents FROM market.gift_cards WHERE workspace_id = $1 AND code = $2", [ws, code.trim().toUpperCase()]);
    const row = r.rows[0];
    return row ? { code: row.code, initialBalance: marketFromCents(row.initial_cents), balance: marketFromCents(row.balance_cents) } : null;
  }

  async listGiftCards(ws: string, email: string): Promise<GiftCardView[]> {
    const r = await this.pool.query<{ code: string; initial_cents: number; balance_cents: number }>("SELECT code, initial_cents, balance_cents FROM market.gift_cards WHERE workspace_id = $1 AND owner_email = $2 ORDER BY seq", [ws, normalize(email)]);
    return r.rows.map((row) => ({ code: row.code, initialBalance: marketFromCents(row.initial_cents), balance: marketFromCents(row.balance_cents) }));
  }

  async getStoreCredit(ws: string, email: string): Promise<StoreCreditView> {
    return { email: normalize(email), balance: await storeCredit(this.pool, ws, normalize(email)) };
  }
}
