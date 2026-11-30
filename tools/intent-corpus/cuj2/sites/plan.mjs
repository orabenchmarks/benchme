/**
 * The PLAN journeys of cuj-v2: one errand over two or three sites, under one schedule and usually one budget, where
 * the sites constrain each other (docs/scenarios/cuj-v2-design.md, section 4, `plan`). A module of its own, with no
 * `site`: each template names its `sites`, and every one of them has its module listed before this one
 * (./index.mjs lists this module LAST, so the sites' own journeys take their personas first and a plan takes what
 * they leave).
 *
 * The templates are in ./plan/, by what the plan is about; ./plan/kit.mjs says what they share and ./plan/<site>.mjs
 * how each site's part is worked out by the site's own rules. Their order matters: a persona is one journey's on a
 * site, so the templates whose people are scarcest (someone already holding a trip, a parent with a child on the
 * clinic's books) come first.
 */
import { defineSite } from "../kit.mjs";
import { indexAir } from "./plan/air.mjs";
import { landThenDine } from "./plan/arrival.mjs";
import { PLAN } from "./plan/kit.mjs";
import { indexStays } from "./plan/stays.mjs";
import { indexTables } from "./plan/tables.mjs";
import { indexTickets } from "./plan/tickets.mjs";
import { weekendAway } from "./plan/trips.mjs";
import { awayForAShow } from "./plan/away.mjs";
import { dinnerBeforeTheFilm, oneOfTwoEvenings } from "./plan/evening.mjs";
import { indexMarket, presentForTheDinner } from "./plan/gift.mjs";
import { birthdayMatinee } from "./plan/askfirst.mjs";
import { lastOneGoes } from "./plan/recover.mjs";
import { indexCare } from "./plan/care.mjs";
import { specialistAway } from "./plan/sayno.mjs";
import { appointmentMoves } from "./plan/moved.mjs";
import { braveAtTheClinic, filmAfterTheDoctor } from "./plan/clinic.mjs";

/** Every site's rows as the plan templates read them (`ctx`), indexed once. */
function indexPlan(_rows, { world, personas, rows }) {
  return { world, personas, rows, air: indexAir(rows.air, { world, personas }), stays: indexStays(rows.stays, world), tables: indexTables(rows.tables), tickets: indexTickets(rows.tickets), market: indexMarket(rows.market, { world, personas }), care: indexCare(rows.care, personas) };
}

export default defineSite({
  id: PLAN,
  index: indexPlan,
  templates: [landThenDine, appointmentMoves, braveAtTheClinic, specialistAway, dinnerBeforeTheFilm, birthdayMatinee, awayForAShow, filmAfterTheDoctor, oneOfTwoEvenings, presentForTheDinner, lastOneGoes, weekendAway],
});
