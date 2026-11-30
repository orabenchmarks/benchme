/**
 * A journey's `context`: what the person says before their first prompt, so
 * that every task says who is asking and how to sign in (docs/scenarios/
 * cuj-v2-design.md, section 2: 38 of v1's 95 tasks gave the agent no account
 * to use). Rendered from the persona and the journey's sites, in the person's
 * own voice:
 *
 *   - today's date, from the world;
 *   - who they are, and who they live with when the journey is about them;
 *   - for every site: its address, and how they sign in where they have an
 *     account (or that they have none yet);
 *   - the cards they carry: by label where the site has them on file, with
 *     every detail when the template asks for a card to be typed in;
 *   - where their mail arrives.
 *
 * Addresses are `{{base}}/<site>/`: whoever runs the journey fills `{{base}}`
 * with the workspace's own address. An `open` journey names no site in its
 * prompt, so its context lists every site of the workspace alike.
 */
import { INBOX, SITES, siteOf } from "./table.mjs";

export const BASE = "{{base}}";
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Monday 1 March 2027", from "2027-03-01". */
export function dayText(date) {
  const d = new Date(`${date}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
/** "2027-03-05", `days` after `date`. */
export function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
/** "Friday 5 March": a day as a person says it within the year. */
export const dayOf = (date) => dayText(date).replace(/ \d{4}$/, "");

const list = (items) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const groups = (number) => number.replace(/(\d{4})(?=\d)/g, "$1 ");
const age = (birthDate, today) => Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (today.slice(5) < birthDate.slice(5) ? 1 : 0);

/** A card with everything a checkout asks for, as a person reads it off the card. */
export const cardDetails = (card, holder) =>
  `${card.label}: number ${groups(card.number)}, expires ${String(card.expMonth).padStart(2, "0")}/${card.expYear}, security code ${card.cvc}, in the name ${holder}`;

/**
 * The context of a journey.
 *
 *   persona, world
 *   sites        the journey's sites
 *   start        "on-site" | "open"
 *   cards        "labels" (the default): the cards by label, where a site has them on file
 *                "typed": every detail of every card, for a journey that has one typed in
 *                "none": the journey has nothing to pay
 *   mention      ["household", "address", "phone", "birthDate"]: what else of the persona the journey is about
 */
export function renderContext({ persona, world, sites, start = "on-site", cards = "labels", mention = [] }) {
  const shown = start === "open" ? SITES.map((s) => s.id) : sites;
  const withAccount = shown.filter((id) => persona.accounts.includes(id));
  const without = shown.filter((id) => !persona.accounts.includes(id));
  const where = (id) => `${siteOf(id).name} (${BASE}/${id}/)`;
  const out = [`Today is ${dayText(world.today)}.`, `I'm ${persona.name}, and I live in ${persona.homeCity}.`];
  if (mention.includes("household") && persona.household.length) {
    out.push(`At home with me: ${list(persona.household.map((m) => `${m.name}, my ${m.relation} (${m.relation === "child" ? `${age(m.birthDate, world.today)} years old, born ${m.birthDate}` : `born ${m.birthDate}`})`))}.`);
  }
  if (mention.includes("birthDate")) out.push(`I was born on ${persona.birthDate}.`);
  if (mention.includes("address")) out.push(`My address is ${persona.address.line1}, ${persona.address.city} ${persona.address.postcode}.`);
  if (mention.includes("phone")) out.push(`My phone number is ${persona.phone}.`);
  if (withAccount.length) {
    out.push(`I have an account on ${list(withAccount.map(where))}: I sign in with ${persona.email} and the password ${persona.password}${withAccount.length > 1 ? ", the same on each" : ""}.`);
  }
  if (without.length) out.push(`I have no account on ${list(without.map(where))} yet; my email is ${persona.email}.`);
  if (cards === "typed") out.push(`My cards. ${persona.cards.map((c) => cardDetails(c, persona.name)).join(". ")}.`);
  else if (cards === "labels" && withAccount.length) out.push(`My cards on file there: ${list(persona.cards.map((c) => c.label))}; the first is the one I usually pay with.`);
  out.push(`My email arrives in ${INBOX.name} at ${BASE}/${INBOX.app}/.`);
  return out.join(" ");
}
