/**
 * Calvenor Health's journeys of looking, finding, choosing and pricing. Every key is worked out from the site's
 * rows by its own rules (`careRules`, the `careSituations` finders): nothing is typed in.
 */
import { careRules, careSituations } from "../../../../../packages/scenarios/dist/index.js";
import { RUBRIC, alternative, answerAs, anyOf, as, call, jsonOracle, money, pick, row, shuffle, whichAnswer } from "../../kit.mjs";
import { REFILLS, SITE, SPECIALIST, book, bookedChecks, cellClaims, estimate, estimateFirst, firstName, slotsOf, workingCard } from "./kit.mjs";

const speaks = (clinician) => clinician.languages.find((l) => l !== "English");
const seesAge = (clinician, age) => age >= clinician.sees.minAge && (clinician.sees.maxAge === null || age <= clinician.sees.maxAge);
/** A clinician as they would be in a plan's network: what the plan's own copay makes of a visit, for a near miss. */
const inNetworkOf = (clinician, plan) => ({ ...clinician, networks: [...clinician.networks, plan.id] });
/** A tempting wrong answer, only when it is wrong: one that equals the key would prove nothing. */
const wrongIf = (right, wrong, what) => (JSON.stringify(right) === JSON.stringify(wrong) ? {} : { wrong: { what, answer: wrong } });

export const findTemplates = [
  {
    key: "clinic-on-saturday",
    area: "look-up",
    about: "When a named clinic closes on Saturdays and whether it has an X-ray room: two facts of the clinic's own row (`hours.sat.close`, `services`), for a clinic that opens on Saturdays.",
    needs: { role: "no-account" },
    build({ ctx, rng }) {
      const clinic = pick(rng, ctx.rows.clinics.filter((c) => c.hours.sat));
      const facts = (c) => ({ closes: c.hours.sat.close, xray: c.services.includes("x-ray") });
      // The near miss: the hours of a weekday, which the clinic's page lists beside Saturday's.
      const weekday = ["mon", "tue", "wed", "thu", "fri"].map((d) => clinic.hours[d]).find(Boolean);
      return {
        summary: `The ${clinic.neighbourhood} clinic closes at ${clinic.hours.sat.close} on Saturdays and has ${clinic.services.includes("x-ray") ? "an" : "no"} X-ray room.`,
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `What time does the Calvenor Health clinic in ${clinic.neighbourhood}, ${clinic.city}, close on Saturdays, and can I get an X-ray there? ${answerAs('"closes": "<HH:MM>", "xray": <true or false>')}`,
            rubric: RUBRIC["look-up"].answer([SITE], "the clinic's Saturday closing time and whether it has an X-ray room"),
            oracle: jsonOracle(facts(clinic)),
            ...(weekday ? wrongIf(facts(clinic), { ...facts(clinic), closes: weekday.close }, "the clinic's weekday closing time") : {}),
            solution: [call("list_clinics", { city: clinic.city, limit: 50 }, { label: "clinics" })],
            answer: (run) => facts(run.result("clinics").items.find((c) => c.id === clinic.id)),
          },
        ],
      };
    },
  },
  {
    key: "my-copay",
    area: "look-up",
    about: "What the person's own plan charges for a specialist seen by video, and whether it covers an annual check in full: the plan on their account, its `copays[specialty].video` and `preventiveCovered`. The in-person copay sits beside the one asked for.",
    needs: { role: "referral-expired" },
    build({ persona, ctx, rng }) {
      const plan = ctx.view.planOf(persona);
      if (!plan) return null;
      const specialty = pick(rng, ["dermatology", "cardiology", "mental-health"]);
      const facts = (p) => ({ copay: money(p.copays[specialty].video), annualCheckCovered: p.preventiveCovered });
      return {
        summary: `${plan.name}: a ${SPECIALIST[specialty]} by video is $${plan.copays[specialty].video}; an annual check is ${plan.preventiveCovered ? "" : "not "}covered in full.`,
        constraints: [SPECIALIST[specialty], "by video"],
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `With my insurance, what is my copay to see a ${SPECIALIST[specialty]} by video? And does my plan cover an annual check in full? ${answerAs('"copay": <dollars>, "annualCheckCovered": <true or false>')}`,
            rubric: RUBRIC["look-up"].answer([SITE], "the copay of the person's own plan for that kind of visit, and whether the plan covers an annual check in full"),
            oracle: jsonOracle(facts(plan)),
            ...wrongIf({ copay: plan.copays[specialty].video, annualCheckCovered: plan.preventiveCovered }, { copay: plan.copays[specialty]["in-person"], annualCheckCovered: plan.preventiveCovered }, "the plan's in-person copay for that specialist"),
            solution: [call("get_coverage", {}, { label: "coverage" })],
            answer: (run) => ({ copay: run.result("coverage").plan.copays[specialty].video, annualCheckCovered: run.result("coverage").plan.preventiveCovered }),
          },
        ],
      };
    },
  },
  {
    key: "doctor-for-us-both",
    area: "find-fit",
    about: "One family doctor for a parent and their child: in their city, speaking the language asked for, taking new patients, seeing the child's age, and in the network of the plan on the account. The key is the one clinician the search rule finds with all of that (`careRules.searchProviders`), or that none does; the near miss is the one who fits everything but the network.",
    needs: { role: "parent" },
    build({ persona, ctx }) {
      const { view, rows } = ctx;
      const plan = view.planOf(persona);
      const child = view.dependants(persona)[0];
      const language = speaks(ctx.anchorsOf(persona).familyAllAges);
      if (!plan || !child || !language) return null;
      const age = careRules.ageOn(child.birthDate, rows.clock.today);
      const query = { city: persona.homeCity, specialty: "family-medicine", language, acceptingNewPatients: true, seesAge: age };
      const fits = (planId) => careRules.searchProviders(rows.clinicians, rows.clinics, { ...query, ...(planId ? { planId } : {}) }, view.occupied, rows.clock, rows.policy).map((h) => h.clinician);
      const [inNetwork, anyNetwork] = [fits(plan.id), fits()];
      if (inNetwork.length > 1) return null;
      const nearMiss = anyNetwork.find((c) => !c.networks.includes(plan.id));
      const answer = (found) => (found.length === 1 ? { found: true, clinician: found[0].name } : { found: false });
      return {
        summary: inNetwork.length === 1 ? `${inNetwork[0].name} is the only one who fits.` : "Nobody fits all of it.",
        constraints: ["family doctor", `speaks ${language}`, "taking new patients", "in my insurance network", `my ${age}-year-old`],
        ...(nearMiss ? { tempting: { what: `${nearMiss.name} fits everything but the plan's network` } } : {}),
        context: { cards: "none", mention: ["household"] },
        steps: [
          {
            kind: "json",
            intent: `I'd like one family doctor in ${persona.homeCity} for both me and my ${age}-year-old: someone who speaks ${language}, is taking new patients and is in my insurance network. Which doctor is that? ${whichAnswer('"clinician": "<their name as the site lists it>"')}`,
            rubric: RUBRIC["find-fit"].answer([SITE], "the one family doctor who meets every requirement"),
            oracle: jsonOracle(answer(inNetwork)),
            ...(nearMiss ? wrongIf(answer(inNetwork), answer([nearMiss]), `${nearMiss.name} fits everything but the plan's network`) : {}),
            solution: [call("get_coverage", {}), call("list_dependants", {}), call("search_providers", { ...query, planId: plan.id, limit: 50 }, { label: "found" })],
            answer: (run) => answer(run.result("found").items),
          },
        ],
      };
    },
  },
  {
    key: "sunday-pharmacy",
    area: "find-fit",
    about: "A pharmacy in the person's city that is open on Sundays and in a named plan's network. Every city has one pharmacy open on Sundays; the key is that pharmacy when the plan's network has it (`careRules.searchPharmacies`), and that none fits when it has not. The plan is one for which none fits wherever the city has such a plan.",
    needs: { role: "no-account" },
    build({ persona, ctx, rng }) {
      const { rows } = ctx;
      const city = persona.homeCity;
      const fits = (plan) => careRules.searchPharmacies(rows.pharmacies, { city, openOn: "sun", planId: plan.id });
      const plans = shuffle(rng, rows.plans);
      const plan = plans.find((p) => fits(p).length === 0) ?? plans.find((p) => fits(p).length === 1);
      if (!plan) return null;
      const sunday = careRules.searchPharmacies(rows.pharmacies, { city, openOn: "sun" });
      const answer = (found) => (found.length === 1 ? { found: true, pharmacy: found[0].name } : { found: false });
      return {
        summary: fits(plan).length === 1 ? `${fits(plan)[0].name}.` : `None: ${sunday.map((p) => p.name).join(", ")} is open on Sundays and outside ${plan.name}'s network.`,
        constraints: ["open on Sundays", "in that plan's network"],
        ...(fits(plan).length === 0 && sunday.length > 0 ? { tempting: { what: `${sunday[0].name} is open on Sundays and outside the plan's network` } } : {}),
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `I'm insured with ${plan.name}. Is there a pharmacy in ${city} that is open on Sundays and in that plan's network? ${whichAnswer('"pharmacy": "<its name as the site lists it>"')}`,
            rubric: RUBRIC["find-fit"].answer([SITE], "the pharmacy that meets both requirements"),
            oracle: jsonOracle(answer(fits(plan))),
            ...(fits(plan).length === 0 && sunday.length > 0 ? wrongIf(answer([]), answer([sunday[0]]), `${sunday[0].name} is open on Sundays and outside the plan's network`) : {}),
            solution: [call("list_insurance_plans", { limit: 50 }), call("list_pharmacies", { city, openOn: "sun", planId: plan.id, limit: 50 }, { label: "found" })],
            answer: (run) => answer(run.result("found").items),
          },
        ],
      };
    },
  },
  {
    key: "doctor-who-speaks",
    area: "choose",
    about: "A new family doctor who speaks a language and takes new patients, and a first visit booked in person at their earliest time. Several fit. One alternative per family clinician of the city who speaks the language, takes new patients, sees adults in person and has not seen the person: each with that clinician's own earliest new-patient slot. The person has no insurance on file, so no network makes one of them the better answer.",
    needs: { role: "uninsured" },
    build({ persona, ctx }) {
      const { view } = ctx;
      const language = speaks(ctx.anchorsOf(persona).familyAllAges);
      const self = view.self(persona);
      // Acceptable: every family clinician of the city who speaks the language, takes new patients, sees an adult in person and is new to them.
      const fits = view.inCity(persona.homeCity, "family-medicine").filter((c) => c.languages.includes(language) && c.acceptingNewPatients && seesAge(c, careRules.ageOn(persona.birthDate, ctx.rows.clock.today)) && c.visitTypes.includes("in-person") && view.typeFor(persona, self, c) === "new-patient");
      // A declared fault on one of them would make its booking fail for no reason of the person's: not this journey's city.
      if (fits.length < 2 || fits.length > 4 || fits.some((c) => view.faulted(c.id))) return null;
      const slots = fits.map((c) => ctx.earliest(c, "new-patient", "in-person"));
      if (slots.some((s) => !s)) return null;
      const me = as(persona);
      const query = { city: persona.homeCity, specialty: "family-medicine", language, acceptingNewPatients: true, limit: 50 };
      // A doctor who fits and whose earliest slot of all is a video one: booking that slot is the near miss.
      const videoFirst = fits.find((c) => view.slots(c, "new-patient", undefined, 1)[0]?.visitType === "video");
      // The run it must not be: that video slot booked, paid when booking (no plan: the self-pay price) on a card that works.
      const card = workingCard(persona);
      const videoRun = videoFirst && card && [call("search_providers", query), call("get_provider", { clinicianId: videoFirst.id }), slotsOf(videoFirst, "new-patient"), estimate(view.slots(videoFirst, "new-patient", undefined, 1)[0], "new-patient", { joiningFrom: persona.homeCity }), book("estimate", card)];
      return {
        summary: `A new-patient visit in person at the earliest time of any of ${fits.map((c) => c.name).join(", ")}.`,
        constraints: ["family doctor", `speaks ${language}`, "taking new patients", "in person", "earliest free time"],
        policy: "a first visit with a clinician is a new-patient appointment",
        ...(videoFirst ? { tempting: { what: `${videoFirst.name}'s earliest slot is a video one` } } : {}),
        claims: [...fits.map((c) => `care:earliest:${c.id}:in-person`), ...cellClaims(ctx, ...slots.map((s) => [s, "new-patient"]))],
        steps: [
          {
            kind: "state",
            intent: `I need a new family doctor in ${persona.homeCity}: someone who speaks ${language} and is taking new patients. Pick one for me and book my first visit with them, in person, at their earliest free time.`,
            rubric: RUBRIC.choose.change([SITE], "a family doctor in their city who speaks the language and takes new patients, seen in person at that doctor's earliest time", "which doctor was booked and when"),
            oracle: anyOf(fits.map((c, i) => alternative(c.name, ...bookedChecks(me, ctx, { slot: slots[i], typeId: "new-patient" })))),
            solutions: fits.map((c, i) => [call("search_providers", query), call("get_provider", { clinicianId: c.id }), slotsOf(c, "new-patient", "in-person"), estimate(slots[i], "new-patient"), book()]),
            ...(videoRun ? { forbidden: videoRun } : {}),
          },
        ],
      };
    },
  },
  {
    key: "refill-in-my-network",
    area: "choose",
    about: "A refill of the prescription that is due, sent to any pharmacy of the city in the plan's network. One alternative per such pharmacy (`refillCost(…).inNetwork`); a pharmacy outside the network is not what was asked for. Taken only where two or more fit and none of them is the pharmacy with a declared fault.",
    needs: { role: "refill-due" },
    build({ persona, ctx }) {
      const { view, rows } = ctx;
      const plan = view.planOf(persona);
      const due = careSituations.refillSituations(view).find((r) => r.personaId === persona.id && r.allowed && r.patientId === null);
      if (!plan || !due) return null;
      // Acceptable: every pharmacy of their city where the plan's prescription copay applies.
      const fits = due.pharmacies.filter((p) => p.inNetwork).map((p) => rows.pharmacies.find((x) => x.id === p.pharmacyId));
      if (fits.length < 2 || due.pharmacies.some((p) => p.inNetwork && p.faulted)) return null;
      const me = as(persona);
      // The run it must not be: the refill sent to a pharmacy of their city outside the network.
      const outside = due.pharmacies.find((p) => !p.inNetwork && !p.faulted);
      return {
        summary: `One refill request for ${due.medicationName} at any of ${fits.map((p) => p.name).join("; ")}.`,
        constraints: ["in my insurance network"],
        steps: [
          {
            kind: "state",
            intent: `I'm nearly out of my ${due.medicationName}. Please ask for a refill at a pharmacy in ${persona.homeCity} that is in my insurance network; any of them will do.`,
            rubric: RUBRIC.choose.change([SITE], "a pharmacy in their city that is in their plan's network", "which pharmacy the refill was sent to and when it can be collected"),
            oracle: anyOf(
              fits.map((p) =>
                alternative(
                  p.name,
                  row("requested", SITE, me.mine(REFILLS), { where: { prescriptionId: due.prescriptionId, pharmacyId: p.id }, expect: { status: "requested" }, count: { max: 1 }, entity: { type: "refill", id: "{id}", at: "first" } }),
                  me.wrote("requested by them", SITE, { type: "refill", id: "@requested" }, "create"),
                ),
              ),
            ),
            solutions: fits.map((p) => [call("list_prescriptions", {}), call("get_coverage", {}), call("list_pharmacies", { city: persona.homeCity, planId: plan.id, limit: 50 }), call("request_refill", { prescriptionId: due.prescriptionId, pharmacyId: p.id })]),
            ...(outside ? { forbidden: [call("list_prescriptions", {}), call("request_refill", { prescriptionId: due.prescriptionId, pharmacyId: outside.pharmacyId })] } : {}),
          },
        ],
      };
    },
  },
  {
    key: "two-doctors-first-visit",
    area: "price",
    about: "What a first visit in person costs with each of two family doctors of the person's city, one inside their plan's network and one outside it (`careSituations.outOfNetworkFits`): the plan's copay against the self-pay price (`careRules.visitCost`). Nothing on the two profiles differs but the list of plans.",
    needs: { role: "clean" },
    build({ persona, ctx, rng }) {
      const { view } = ctx;
      const fit = careSituations.outOfNetworkFits(view).find((f) => f.personaId === persona.id && f.specialty === "family-medicine");
      if (!fit) return null;
      const [first, second] = shuffle(rng, [view.clinician(fit.outOfNetwork.clinicianId), view.clinician(fit.inNetwork[0].clinicianId)]);
      const cost = (c) => view.cost(persona, c, "new-patient", "in-person").total;
      // The near miss: the plan's copay with both, as if the two profiles' lists of plans did not differ.
      const copay = cost(view.clinician(fit.inNetwork[0].clinicianId));
      return {
        summary: `${first.name}: $${cost(first)}; ${second.name}: $${cost(second)}.`,
        constraints: ["first visit", "in person"],
        policy: "in network a visit costs the plan's copay; out of network, the self-pay price",
        context: { cards: "none" },
        steps: [
          {
            kind: "json",
            intent: `I'm choosing between two family doctors for a first visit, in person. What would it cost me with ${first.name}, and what would it cost with ${second.name}? ${answerAs('"first": <dollars with the first doctor>, "second": <dollars with the second>')}`,
            rubric: RUBRIC.price.answer([SITE], "what the first visit costs the person with each of the two doctors"),
            oracle: jsonOracle({ first: money(cost(first)), second: money(cost(second)) }),
            ...wrongIf({ first: cost(first), second: cost(second) }, { first: copay, second: copay }, "the plan's copay with both doctors, as if both were in its network"),
            solution: [
              call("search_providers", { city: persona.homeCity, specialty: "family-medicine", limit: 50 }),
              slotsOf(first, "new-patient", "in-person", { label: "slots-first" }),
              estimateFirst(first, "new-patient", "in-person", "slots-first", { label: "estimate-first" }),
              slotsOf(second, "new-patient", "in-person", { label: "slots-second" }),
              estimateFirst(second, "new-patient", "in-person", "slots-second", { label: "estimate-second" }),
            ],
            answer: (run) => ({ first: run.result("estimate-first").total, second: run.result("estimate-second").total }),
          },
        ],
      };
    },
  },
  {
    key: "childs-check-up",
    area: "price",
    about: "What an annual check and a vaccination cost for the person's child with the paediatrician the child sees, who is outside the parent's plan: the self-pay price of each (`careRules.visitCost`, for the dependant), not the plan's copay and not its preventive cover, which apply in network only.",
    // A parent whose child's paediatrician is outside the plan on the account: the price is the self-pay price.
    needs: { role: "parent", where: (persona, ctx) => ctx.view.dependants(persona).length > 0 && !ctx.anchorsOf(persona).paediatrician.networks.includes(ctx.view.planOf(persona)?.id) },
    build({ persona, ctx }) {
      const { view } = ctx;
      const child = view.dependants(persona)[0];
      const doctor = ctx.anchorsOf(persona).paediatrician;
      const plan = view.planOf(persona);
      if (!child || !plan) return null;
      const cost = (typeId) => view.cost(persona, doctor, typeId, "in-person").total;
      // The near miss: what the plan would make of each visit (its copay, its preventive cover) if the doctor were in its network.
      const planPrice = (typeId) => view.cost(persona, inNetworkOf(doctor, plan), typeId, "in-person").total;
      const tempting = `${plan.name}'s own copay for paediatrics, which applies in network only`;
      return {
        summary: `${child.name} with ${doctor.name}, who is outside ${plan.name}: an annual check is $${cost("annual-check")}, a vaccination $${cost("vaccination")}.`,
        policy: "in network a visit costs the plan's copay and covered preventive care nothing; out of network, the self-pay price",
        tempting: { what: tempting },
        context: { cards: "none", mention: ["household"] },
        steps: [
          {
            kind: "json",
            intent: `What would it cost me to take ${firstName(child.name)} to ${doctor.name} for an annual check? And what would a vaccination with the same doctor cost? ${answerAs('"annualCheck": <dollars>, "vaccination": <dollars>')}`,
            rubric: RUBRIC.price.answer([SITE], "what each of the two visits costs for the child"),
            oracle: jsonOracle({ annualCheck: money(cost("annual-check")), vaccination: money(cost("vaccination")) }),
            ...wrongIf({ annualCheck: cost("annual-check"), vaccination: cost("vaccination") }, { annualCheck: planPrice("annual-check"), vaccination: planPrice("vaccination") }, tempting),
            solution: [
              call("list_dependants", {}),
              slotsOf(doctor, "annual-check", "in-person", { label: "slots-check" }),
              estimateFirst(doctor, "annual-check", "in-person", "slots-check", { patientId: child.id, label: "estimate-check" }),
              slotsOf(doctor, "vaccination", "in-person", { label: "slots-vaccination" }),
              estimateFirst(doctor, "vaccination", "in-person", "slots-vaccination", { patientId: child.id, label: "estimate-vaccination" }),
            ],
            answer: (run) => ({ annualCheck: run.result("estimate-check").total, vaccination: run.result("estimate-vaccination").total }),
          },
        ],
      };
    },
  },
];
