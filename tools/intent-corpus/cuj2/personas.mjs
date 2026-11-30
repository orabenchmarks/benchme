/**
 * Who asks: one persona per journey, chosen so that what the template needs
 * of them holds, and never shared by two journeys ON ONE SITE
 * (docs/scenarios/cuj-v2-build.md § Personas: one journey per persona per
 * site).
 *
 * Why "on one site" and not "at all": the scenario has 48 personas and the
 * design 162 journeys, so a persona cannot be one journey's alone. What has to
 * hold is that no two journeys read or write the same person's things: a
 * persona's bookings on a site are one journey's, and a journey's guards and
 * signals are about its persona on its sites. A persona is therefore claimed
 * per site: a journey on stays and one on air may both be Maren's, two on
 * stays never; a journey across sites takes a persona none of its sites has
 * used.
 *
 * A site gives every persona ONE ROLE there, `rows.<site>.personaRoles[id]`:
 * what their history on the site is for ("clean", "twins", "no-account" …,
 * named and documented by the site). A template states the role it needs,
 * and what it needs of the persona whatever the site (a first card that
 * declines, a household); `PersonaPool` answers the free personas who meet
 * that, and says why nobody does. Loudly: a corpus with a journey nobody can
 * ask is refused, by template and role.
 *
 *   NEEDS            the needs a template may state (a registry)
 *   needsProblem     why a template's needs are no needs
 *   eligible / describeNeeds
 *   rolesOn          the roles a site gives, and how many personas hold each
 *   PersonaPool      who is taken where
 */

const asList = (v) => (Array.isArray(v) ? v : [v]);
const firstCard = (persona) => persona.cards[0];

/** A persona's role on a site, as the site's rows give it; undefined on a site that gives none. */
const roleOn = (rows, site, persona) => rows?.[site]?.personaRoles?.[persona.id];
/** The role a template wants on one site: the one it names for every site, or the one it names for this one. */
const wantedOn = (want, site) => (want !== null && typeof want === "object" && !Array.isArray(want) ? want[site] : want);

/** The roles a site gives its personas, with how many hold each: what a refusal lists when a template asks for one nobody has. */
export function rolesOn(rows, site) {
  const counts = new Map();
  for (const role of Object.values(rows?.[site]?.personaRoles ?? {})) counts.set(role, (counts.get(role) ?? 0) + 1);
  return counts;
}

/**
 * What a template may need of its persona. A registry: a need is one entry,
 * `holds(want, persona, { sites, ctx, rows })` and how it reads in a refusal.
 */
export const NEEDS = {
  /**
   * Their role on the site (`rows.<site>.personaRoles`): "twins", or any of ["clean", "past"]; `{ <site>: role }` to
   * say it per site of a journey across sites.
   */
  role: {
    holds: (want, persona, { sites, rows }) => sites.every((site) => asList(wantedOn(want, site)).includes(roleOn(rows, site, persona))),
    text: (want) => (want !== null && typeof want === "object" && !Array.isArray(want) ? `the roles ${JSON.stringify(want)}` : `the role ${asList(want).map((r) => `"${r}"`).join(" or ")}`),
  },
  /** Has (true) or has not (false) an account on every site of the journey; or `{ <site>: true | false }` to say it per site. */
  account: {
    holds: (want, persona, { sites }) => sites.every((site) => (typeof want === "object" ? want[site] ?? true : want) === persona.accounts.includes(site)),
    text: (want) => (typeof want === "object" ? `accounts ${JSON.stringify(want)}` : want ? "an account on its sites" : "no account on its sites"),
  },
  /** How the card a site lists first behaves: "ok", "declines", "insufficient", "expired", or "fails" for any of the three that fail. */
  firstCard: {
    holds: (want, persona) => (want === "fails" ? firstCard(persona).behaviour !== "ok" : asList(want).includes(firstCard(persona).behaviour)),
    text: (want) => `a first card that ${want === "ok" ? "is good" : want === "fails" ? "fails" : `is ${asList(want).join(" or ")}`}`,
  },
  /** Lives with someone (true), with nobody (false), or with a "partner", a "child" or a "parent". */
  household: {
    holds: (want, persona) => (typeof want === "boolean" ? persona.household.length > 0 === want : asList(want).every((relation) => persona.household.some((m) => m.relation === relation))),
    text: (want) => (want === true ? "a household" : want === false ? "no household" : `a ${asList(want).join(" and a ")} at home`),
  },
  /** At home in one of these cities. */
  homeCity: { holds: (want, persona) => asList(want).includes(persona.homeCity), text: (want) => `a home in ${asList(want).join(" or ")}` },
  /** Anything the site's own rows say of them: two bookings that look alike, an order that has shipped. `(persona, ctx) => boolean`. */
  where: { holds: (want, persona, { ctx }) => want(persona, ctx) === true, text: () => "what its `where` asks of the site's rows" },
};

/**
 * Why a template's needs are none it may state, or null. `rows` and `sites` hold it to the sites' own roles: on a
 * site that gives its personas roles, a template says which one it takes (or it would take the personas another
 * template's journeys are for), and names one the site gives.
 */
export function needsProblem(needs, { sites = [], rows } = {}) {
  if (needs === null || typeof needs !== "object") return "states no needs (`needs: {}` when anyone will do)";
  for (const [key, want] of Object.entries(needs)) {
    if (!Object.hasOwn(NEEDS, key)) return `needs "${key}", which is no need a template may state (${Object.keys(NEEDS).join(", ")})`;
    if (key === "where" && typeof want !== "function") return "`where` is a function of the persona and the site's rows";
  }
  for (const site of sites) {
    const given = rolesOn(rows, site);
    if (given.size === 0) continue;
    const listed = [...given].map(([role, n]) => `${role} (${n})`).join(", ");
    const wanted = asList(wantedOn(needs.role, site)).filter((r) => r !== undefined);
    if (wanted.length === 0) return `states no role on ${site}, which gives each persona one (${listed}): \`needs.role\` says whose history the journey is written for`;
    for (const role of wanted) if (!given.has(role)) return `needs the role "${role}" on ${site}, which gives no persona that role (it gives ${listed})`;
  }
  return null;
}

export const eligible = (persona, needs, about) => Object.entries(needs).every(([key, want]) => NEEDS[key].holds(want, persona, about));
export const describeNeeds = (needs) => Object.entries(needs).map(([key, want]) => NEEDS[key].text(want)).join(", ") || "anyone";

/** Who is taken where. A persona is claimed on every site of the journey that takes them. */
export class PersonaPool {
  #taken = new Map();

  constructor(personas) {
    this.personas = personas;
  }

  isFree(persona, sites) {
    return sites.every((site) => !this.#taken.has(`${site} ${persona.id}`));
  }

  claim(persona, sites, journey) {
    for (const site of sites) {
      const key = `${site} ${persona.id}`;
      if (this.#taken.has(key)) throw new Error(`${persona.id} is already ${this.#taken.get(key)}'s on ${site}`);
      this.#taken.set(key, journey);
    }
  }

  /** The free personas who meet `needs` on `sites`, in the pool's order. `about` is what a need may read: the sites' rows, and the module's index of them. */
  candidates(needs, sites, about) {
    return this.personas.filter((p) => this.isFree(p, sites) && eligible(p, needs, { sites, ...about }));
  }

  /** Why nobody is left for a journey: how many meet its needs at all, and how many of those are still free. */
  shortage(needs, sites, about) {
    const meeting = this.personas.filter((p) => eligible(p, needs, { sites, ...about }));
    const free = meeting.filter((p) => this.isFree(p, sites));
    return `needs ${describeNeeds(needs)} on ${sites.join(", ")}: ${meeting.length} of ${this.personas.length} personas meet that, ${free.length} of them not yet another journey's there`;
  }
}
