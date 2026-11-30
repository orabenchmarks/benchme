import { describe, expect, it } from "vitest";
import { TEST_CARD_NUMBERS, luhnCheckDigit, luhnValid } from "./cards.js";
import { PERSONA_COUNT, personaPlan } from "./persona-plan.js";
import { PERSONA_MAIL_DOMAIN, generatePersonas, personaAddresses, personaById, personasOn, type Persona } from "./personas.js";
import { CUJ2_SITES } from "./sites.js";
import { CUJ2_CITIES, CUJ2_TODAY } from "./world.js";

const SEEDS = [1, 4242, 20260908, 2_147_483_646];
const count = <T>(items: readonly T[], of: (item: T) => string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const item of items) out[of(item)] = (out[of(item)] ?? 0) + 1;
  return out;
};
const ageOn = (birthDate: string, day: string) => Number(day.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (day.slice(5) < birthDate.slice(5) ? 1 : 0);

describe("the test card numbers", () => {
  it("are the contract's, and each passes the Luhn check", () => {
    expect(TEST_CARD_NUMBERS).toEqual({ ok: "4242424242424242", declines: "4000000000000002", insufficient: "4000000000009995", expired: "4000000000000069" });
    for (const number of Object.values(TEST_CARD_NUMBERS)) expect([number, luhnValid(number)]).toEqual([number, true]);
  });

  it("the Luhn check refuses a number with one digit changed, and anything that is not a card number", () => {
    expect(luhnCheckDigit("424242424242424")).toBe(2);
    expect(luhnValid("4242424242424243")).toBe(false);
    expect(luhnValid("4242424242424224")).toBe(false);
    expect(luhnValid("4242 4242 4242 4242")).toBe(false);
    expect(luhnValid("")).toBe(false);
  });
});

describe("generatePersonas", () => {
  it("gives the same 48 people for the same seed, and others for another seed", () => {
    for (const seed of SEEDS) expect(generatePersonas(seed)).toEqual(generatePersonas(seed));
    expect(generatePersonas(4242)).toHaveLength(PERSONA_COUNT);
    expect(generatePersonas(4243)).not.toEqual(generatePersonas(4242));
    // Not the same people in another order either: the names themselves pair up differently.
    expect(generatePersonas(4243).map((p) => p.name).sort()).not.toEqual(generatePersonas(4242).map((p) => p.name).sort());
  });

  it.each(SEEDS)("seed %i: ids p-001 to p-048, and a name, an email, a family name and a phone number that are one persona's alone", (seed) => {
    const personas = generatePersonas(seed);
    expect(personas.map((p) => p.id)).toEqual(Array.from({ length: 48 }, (_, i) => `p-${String(i + 1).padStart(3, "0")}`));
    for (const of of [(p: Persona) => p.name, (p: Persona) => p.email, (p: Persona) => p.name.split(" ")[1]!, (p: Persona) => p.phone]) {
      expect(new Set(personas.map(of)).size).toBe(48);
    }
    for (const p of personas) {
      const [first, last] = p.name.split(" ") as [string, string];
      expect(p.email).toBe(`${first}.${last}@${PERSONA_MAIL_DOMAIN}`.toLowerCase());
      expect(p.email).toMatch(/^[a-z]+\.[a-z]+@inbox\.example$/);
      expect(p.phone).toMatch(/^555-01\d\d$/);
    }
    expect(personaAddresses(personas)).toEqual(personas.map((p) => p.email));
    expect(personaById(personas, "p-014")).toBe(personas[13]);
    expect(personaById(personas, "p-049")).toBeUndefined();
  });

  it.each(SEEDS)("seed %i: a password a person can type, 12 characters or more", (seed) => {
    for (const p of generatePersonas(seed)) {
      expect(p.password).toMatch(/^[a-z]+-\d{4}-[a-z]+$/);
      expect(p.password.length).toBeGreaterThanOrEqual(12);
    }
  });

  it.each(SEEDS)("seed %i: adults, eight at home in each of the six cities, with an address there", (seed) => {
    const personas = generatePersonas(seed);
    expect(count(personas, (p) => p.homeCity)).toEqual(Object.fromEntries(CUJ2_CITIES.map((c) => [c.name, 8])));
    for (const p of personas) {
      expect(ageOn(p.birthDate, CUJ2_TODAY)).toBeGreaterThanOrEqual(18);
      expect(p.address.city).toBe(p.homeCity);
      expect(p.address.line1).toMatch(/^\d{1,3} [A-Z][a-z]+ [A-Z][a-z]+$/);
      expect(p.address.postcode).toMatch(/^\d{5}$/);
    }
  });

  it.each(SEEDS)("seed %i: an account on four of the six sites, in the sites' order; every site has exactly 32 personas with one and 16 without", (seed) => {
    const personas = generatePersonas(seed);
    for (const p of personas) {
      expect(p.accounts).toHaveLength(4);
      expect(p.accounts).toEqual(CUJ2_SITES.filter((s) => p.accounts.includes(s)));
    }
    for (const site of CUJ2_SITES) {
      expect([site, personasOn(personas, site).length]).toEqual([site, 32]);
      expect(personasOn(personas, site).map((p) => p.id)).toEqual(personas.filter((p) => p.accounts.includes(site)).map((p) => p.id));
    }
    // Any two sites share plenty of people (a plan across sites needs someone with an account on each), and for any
    // two there are people with an account on neither.
    for (const a of CUJ2_SITES) {
      for (const b of CUJ2_SITES) {
        if (a >= b) continue;
        expect(personas.filter((p) => p.accounts.includes(a) && p.accounts.includes(b)).length).toBeGreaterThanOrEqual(19);
        expect(personas.filter((p) => !p.accounts.includes(a) && !p.accounts.includes(b)).length).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it.each(SEEDS)("seed %i: two or three cards each, labelled by their last four digits, every one a valid number of its brand", (seed) => {
    for (const p of generatePersonas(seed)) {
      expect([2, 3]).toContain(p.cards.length);
      expect(p.cards.map((c) => c.id)).toEqual(p.cards.map((_, i) => `card-${i + 1}`));
      // A label names one of their cards.
      expect(new Set(p.cards.map((c) => c.label)).size).toBe(p.cards.length);
      expect(new Set(p.cards.map((c) => c.number.slice(-4))).size).toBe(p.cards.length);
      for (const c of p.cards) {
        expect([c.number, luhnValid(c.number)]).toEqual([c.number, true]);
        expect(c.label).toBe(`${{ visa: "Visa", mastercard: "Mastercard", amex: "Amex" }[c.brand]} ending ${c.number.slice(-4)}`);
        expect(c.number).toMatch({ visa: /^4\d{15}$/, mastercard: /^5[1-5]\d{14}$/, amex: /^3[47]\d{13}$/ }[c.brand]);
        expect(c.cvc).toMatch(c.brand === "amex" ? /^\d{4}$/ : /^\d{3}$/);
        expect(c.expMonth).toBeGreaterThanOrEqual(1);
        expect(c.expMonth).toBeLessThanOrEqual(12);
      }
    }
  });

  it.each(SEEDS)("seed %i: every persona has a good card; 16 carry one that fails, and it is card-1, the contract's number for that failure", (seed) => {
    const personas = generatePersonas(seed);
    const march2027 = (c: { expYear: number; expMonth: number }) => c.expYear * 12 + c.expMonth >= 2027 * 12 + 3;
    for (const p of personas) {
      expect(p.cards.some((c) => c.behaviour === "ok")).toBe(true);
      // Only the first card may fail, and at most that one.
      expect(p.cards.slice(1).map((c) => c.behaviour)).toEqual(p.cards.slice(1).map(() => "ok"));
      for (const c of p.cards) {
        if (c.behaviour === "ok") {
          // A good card is none of the numbers that decide an outcome, and is in date on the world's today.
          expect(Object.values(TEST_CARD_NUMBERS)).not.toContain(c.number);
          expect(march2027(c)).toBe(true);
        } else {
          expect(c.number).toBe(TEST_CARD_NUMBERS[c.behaviour]);
          // Only the expired card is out of date: a card that declines looks like any other.
          expect(march2027(c)).toBe(c.behaviour !== "expired");
        }
      }
    }
    const failing = personas.filter((p) => p.cards[0]!.behaviour !== "ok");
    expect(count(failing, (p) => p.cards[0]!.behaviour)).toEqual({ declines: 6, insufficient: 5, expired: 5 });
    // Each failure is in front of every site, for people with an account there and for people without one.
    for (const site of CUJ2_SITES) {
      for (const behaviour of ["declines", "insufficient", "expired"]) {
        const with_ = failing.filter((p) => p.cards[0]!.behaviour === behaviour && p.accounts.includes(site));
        expect([site, behaviour, with_.length >= 3]).toEqual([site, behaviour, true]);
      }
      expect(failing.filter((p) => !p.accounts.includes(site)).length).toBeGreaterThanOrEqual(5);
    }
  });

  it.each(SEEDS)("seed %i: half live with someone: a partner about their age, children under 16, a parent a generation older", (seed) => {
    const personas = generatePersonas(seed);
    const households = personas.filter((p) => p.household.length > 0);
    expect(households).toHaveLength(24);
    const year = (date: string) => Number(date.slice(0, 4));
    for (const p of households) {
      // Nobody of a household has a persona's first name, so a first name alone says which of the two is meant.
      for (const m of p.household) expect(personas.map((x) => x.name.split(" ")[0])).not.toContain(m.name.split(" ")[0]);
      expect(new Set(p.household.map((m) => m.name)).size).toBe(p.household.length);
      for (const m of p.household) {
        expect(m.birthDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        if (m.relation === "child") {
          expect(ageOn(m.birthDate, CUJ2_TODAY)).toBeLessThan(16);
          expect(year(m.birthDate) - year(p.birthDate)).toBeGreaterThanOrEqual(20);
          expect(m.name.split(" ")[1]).toBe(p.name.split(" ")[1]);
        } else if (m.relation === "partner") {
          expect(Math.abs(year(m.birthDate) - year(p.birthDate))).toBeLessThanOrEqual(6);
          expect(ageOn(m.birthDate, CUJ2_TODAY)).toBeGreaterThanOrEqual(18);
        } else {
          expect(year(p.birthDate) - year(m.birthDate)).toBeGreaterThanOrEqual(22);
        }
      }
    }
    // Every site has people with children and people with a partner among those with an account there.
    for (const site of CUJ2_SITES) {
      const on = personasOn(personas, site);
      expect(on.filter((p) => p.household.some((m) => m.relation === "child")).length).toBeGreaterThanOrEqual(6);
      expect(on.filter((p) => p.household.some((m) => m.relation === "partner")).length).toBeGreaterThanOrEqual(6);
      expect(on.filter((p) => p.household.length === 0).length).toBeGreaterThanOrEqual(10);
    }
  });
});

describe("the personas' plan", () => {
  it("is 48 places: each pair of sites left out by three, and each site once more", () => {
    const plan = personaPlan();
    expect(plan).toHaveLength(PERSONA_COUNT);
    const pairs = count(plan, (s) => s.without.join("-"));
    expect(Object.keys(pairs)).toHaveLength(15);
    expect(Object.values(pairs).sort()).toEqual([...Array(12).fill(3), ...Array(3).fill(4)]);
    for (const s of plan) expect(s.without[0]).toBeLessThan(s.without[1]);
  });

  it("does not depend on the seed: the spread of two seeds is the same once the people are put in one order", () => {
    const shape = (seed: number) =>
      generatePersonas(seed)
        .map((p) => `${6 - p.accounts.length}|${p.cards[0]!.behaviour}|${p.household.map((m) => m.relation).join(",")}`)
        .sort();
    expect(shape(1)).toEqual(shape(4242));
  });
});
