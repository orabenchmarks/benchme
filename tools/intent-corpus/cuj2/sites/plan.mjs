/**
 * The PLAN journeys of cuj-v2: one errand over two or three sites, under one schedule and usually one budget, where
 * the sites constrain each other (docs/scenarios/cuj-v2-design.md, section 4, `plan`). A module of its own, with no
 * `site`: each template names its `sites`, and every one of them has its module listed before this one
 * (./index.mjs lists this module LAST, so the sites' own journeys take their personas first and a plan takes what
 * they leave).
 *
 * The templates are in ./plan/, by what the plan is about; ./plan/kit.mjs says what they share and ./plan/<site>.mjs
 * how each site's part is worked out by the site's own rules (the sites' own modules' kits where they have one:
 * ./air/kit.mjs, ./market/shared.mjs). Their order matters: a persona is one journey's on a site, so the templates
 * whose people are scarcest (someone already holding a trip, someone with an account on three sites, someone holding
 * an appointment, a parent with a child) come first.
 *
 *   trip already half made   land-then-dine         air (held) + stays + tables
 *   weekend away for a show  away-for-a-show        tickets + air + stays
 *   move of plans            appointment-moves      care (held) + tables
 *   occasion                 brave-at-the-clinic    care + market
 *   say no                   specialist-away        stays + care
 *   evening                  dinner-before-the-film tickets + tables
 *   ask first                birthday-matinee       tickets + market
 *   after an appointment     film-after-the-doctor  care + tickets
 *   choose across sites      one-of-two-evenings    tickets + tables (a oneOf)
 *   gift and occasion        present-for-the-dinner market + tables
 *   recover                  last-one-goes          stays + market (a declared fault)
 *   trip                     weekend-away           air + stays
 */
import { defineSite } from "../kit.mjs";
import { indexAir } from "./plan/air.mjs";
import { landThenDine } from "./plan/arrival.mjs";
import { birthdayMatinee } from "./plan/askfirst.mjs";
import { awayForAShow } from "./plan/away.mjs";
import { indexCare } from "./plan/care.mjs";
import { braveAtTheClinic, filmAfterTheDoctor } from "./plan/clinic.mjs";
import { dinnerBeforeTheFilm, oneOfTwoEvenings } from "./plan/evening.mjs";
import { indexMarket, presentForTheDinner } from "./plan/gift.mjs";
import { PLAN } from "./plan/kit.mjs";
import { appointmentMoves } from "./plan/moved.mjs";
import { lastOneGoes } from "./plan/recover.mjs";
import { specialistAway } from "./plan/sayno.mjs";
import { indexStays } from "./plan/stays.mjs";
import { indexTables } from "./plan/tables.mjs";
import { indexTickets } from "./plan/tickets.mjs";
import { weekendAway } from "./plan/trips.mjs";

/** Every site's rows as the plan templates read them (`ctx`), indexed once. */
function indexPlan(_rows, { world, personas, rows }) {
  return {
    world,
    personas,
    rows,
    air: indexAir(rows.air, { world, personas }),
    stays: indexStays(rows.stays, world),
    tables: indexTables(rows.tables),
    tickets: indexTickets(rows.tickets),
    market: indexMarket(rows.market, { world, personas }),
    care: indexCare(rows.care, personas),
  };
}

export default defineSite({
  id: PLAN,
  index: indexPlan,
  templates: [landThenDine, awayForAShow, appointmentMoves, braveAtTheClinic, specialistAway, dinnerBeforeTheFilm, birthdayMatinee, filmAfterTheDoctor, oneOfTwoEvenings, presentForTheDinner, lastOneGoes, weekendAway],
});
