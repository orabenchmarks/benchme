import type { Pool } from "@benchme/core";
import { brandOf, normalizeCardNumber } from "../payments/card.js";
import { storedMethodOf } from "../payments/payments.js";
import type { PaymentsRepo } from "../payments/repo.js";
import { seedAccounts } from "../users-repo.js";
import type { ProfilesRepo } from "./profiles.js";

/**
 * A persona as a site seeds one: the fields of the scenarios' `Persona` this needs, by shape (the kit does not depend
 * on the scenarios package, and a `Persona` is one of these).
 */
export type SeedPersona = {
  id: string;
  name: string;
  email: string;
  password: string;
  phone: string;
  birthDate: string;
  address: { line1: string; city: string; postcode: string };
  cards: readonly { id: string; number: string; expMonth: number; expYear: number }[];
  household: readonly { name: string; relation: string; birthDate: string }[];
  /** The site ids where the persona already has an account. */
  accounts: readonly string[];
};

/**
 * The id of a persona's card as a saved method on a site: "pm_p014c1" for card-1 of p-014. Derived, not drawn, so a
 * task's key can name the method a correct solution pays with before any workspace exists, and it is the same on
 * every site the persona has an account on.
 */
export const personaMethodId = (personaId: string, cardId: string): string => `pm_${personaId.replace(/[^a-z0-9]/gi, "")}${cardId.replace(/^card-/, "c").replace(/[^a-z0-9]/gi, "")}`;

export type SeedPersonaAccountsInput = {
  /** The site's pool and schema: where its users table is. */
  pool: Pool;
  schema: string;
  /** The site's id, as personas' `accounts` name it. */
  site: string;
  ws: string;
  personas: readonly SeedPersona[];
  /** Where the personas' saved payment methods go; left out for a site that takes no money. */
  payments?: PaymentsRepo;
  /** Where their profiles go (`get_account`); left out for a site that keeps none. */
  profiles?: ProfilesRepo;
  /** Whether this site keeps the people a persona lives with (dependants, fellow travellers); default not. */
  household?: boolean;
};

/**
 * Gives a site the personas who already have an account there (`persona.accounts` names the site): each as a
 * verified user with the persona's own password, their profile, and every card they carry as a saved payment method,
 * in the persona's order, so `card-1` is the one the site lists first. A persona without an account on the site gets
 * nothing: signing up there is theirs to do.
 *
 * It can be run again on the same workspace: an account, a profile and a method already there are left as they are
 * (a profile is put again, the same). Card numbers are saved for charging; no read returns one.
 */
export async function seedPersonaAccounts(d: SeedPersonaAccountsInput): Promise<{ accounts: number; methods: number }> {
  const here = d.personas.filter((p) => p.accounts.includes(d.site));
  await seedAccounts(d.pool, d.schema, d.ws, here.map((p) => ({ email: p.email, name: p.name, password: p.password })));
  let methods = 0;
  for (const p of here) {
    const email = p.email.trim().toLowerCase();
    if (d.profiles) await d.profiles.put(d.ws, { email, phone: p.phone, birthDate: p.birthDate, address: { ...p.address }, household: d.household ? p.household.map((m) => ({ ...m })) : null });
    if (!d.payments) continue;
    for (const card of p.cards) {
      const number = normalizeCardNumber(card.number);
      const brand = brandOf(number);
      if (!brand) throw new Error(`persona ${p.id} carries a card of no brand the sites take: ${card.id}`);
      await d.payments.addMethod(d.ws, email, storedMethodOf(personaMethodId(p.id, card.id), { number, expMonth: card.expMonth, expYear: card.expYear, brand }));
      methods++;
    }
  }
  return { accounts: here.length, methods };
}
