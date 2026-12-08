/**
 * A site's reference solutions in another toolset (./toolsets.mjs), proven on the test-only site of
 * ./testing/fixture.mjs with a small other toolset written here: the same places to stay under other names, where
 * one offer id stands for a stay on given nights, a reservation takes an offer whether or not it was priced first,
 * and nobody signs up or types a card through a tool. Each case varies ONE thing.
 *
 *   node --test tools/intent-corpus/cuj2/
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { z } from "zod";
import { concreteArgs } from "../calls.mjs";
import { buildCuj2Corpus } from "./build.mjs";
import { call, defineSite, free, from, pattern } from "./kit.mjs";
import { again, analyse, newRun, refOf } from "./solution.mjs";
import { fixtureModule, fixtureRows, methodId } from "./testing/fixture.mjs";
import { NONE, defineTranslation, paymentAs, translateSolutions, translatedToolsets, translationOf } from "./toolsets.mjs";
import { toolsFromRegistry } from "./tools.mjs";

const SITE = "stays";
const OTHER_TOOLS = [
  { name: "search_lodging", effect: "read", input: { location: z.string() } },
  { name: "get_lodging", effect: "read", input: { lodgingId: z.string() } },
  { name: "get_lodging_quote", effect: "quote", input: { offerId: z.string() } },
  { name: "reserve_lodging", effect: "commit", input: { offerId: z.string(), paymentMethodId: z.string().optional() } },
  { name: "list_reservations", effect: "read", input: {} },
  { name: "get_reservation", effect: "read", input: { reservationId: z.string() } },
  { name: "cancel_reservation", effect: "undo", input: { reservationId: z.string() } },
  { name: "list_payment_methods", effect: "read", input: {} },
];
const otherTools = () => toolsFromRegistry({ list: () => OTHER_TOOLS }, { site: SITE });
const offerOf = (a) => `of_${a.stayId}_${a.checkIn}_${a.nights}`;

/** The fixture site's own calls, each as the other toolset makes it. `over` replaces entries, for one case's mistake. */
const translation = (over = {}, more = {}) =>
  defineTranslation({
    toolset: "common@1",
    same: ["common-per-page@1"],
    tools: otherTools(),
    calls: {
      search_stays: (a) => [call("search_lodging", { location: a.city })],
      get_stay: (a) => [call("get_lodging", { lodgingId: a.stayId })],
      // A quote is a call a run may make and need not: the reservation takes the offer either way.
      quote_stay: (a) => [call("get_lodging_quote", { offerId: offerOf(a) }, { expected: false })],
      book_stay: (a, c, { persona }) => [
        call("reserve_lodging", { offerId: again(a.quoteId, (quote) => quote.offerId, pattern("^ofq?_")), paymentMethodId: a.payment.methodId }, { as: paymentAs(a.payment.methodId, persona) }),
      ],
      list_bookings: () => [call("list_reservations", {})],
      get_booking: (a) => [call("get_reservation", { reservationId: a.bookingId })],
      cancel_booking: (a) => [call("cancel_reservation", { reservationId: a.bookingId })],
      list_payment_methods: () => [call("list_payment_methods", {})],
      add_payment_method: NONE,
      sign_up: NONE,
      verify_email: NONE,
      sign_in: NONE,
      ...over,
    },
    ...more,
  });
const moduleWith = (t = translation()) => defineSite({ ...fixtureModule, toolsets: [t] });

const SEED = 4242;
const rows = fixtureRows(SEED);
const build = (module) => buildCuj2Corpus(rows, { seed: SEED, modules: [module] });
const corpus = build(moduleWith());
const journey = (key, from_ = corpus) => from_.corpus.find((r) => r.id === `cuj2-stays-${key}-01`);
const plain = build(fixtureModule);

describe("a translation", () => {
  test("says, at load, what it is missing", () => {
    assert.throws(() => defineTranslation({ toolset: "common", tools: otherTools(), calls: {} }), /names its toolset as <name>@<version>/);
    assert.throws(() => defineTranslation({ toolset: "common@1", tools: [], calls: {} }), /tools is what toolsFromRegistry gives/);
    assert.throws(() => defineTranslation({ toolset: "common@1", tools: otherTools(), calls: { get_stay: "get_lodging" } }), /get_stay is a function of the call's arguments, or NONE/);
    assert.throws(() => defineTranslation({ toolset: "common@1", same: ["per page"], tools: otherTools(), calls: {} }), /per page is no toolset id/);
  });

  test("a site lists one translation per toolset, and a module's toolsets are found by either id", () => {
    assert.throws(() => defineSite({ ...fixtureModule, toolsets: [translation(), translation()] }), /a toolset is translated into once/);
    assert.throws(() => defineSite({ ...fixtureModule, toolsets: [{ toolset: "common@1" }] }), /toolsets is a list of what defineTranslation gives/);
    const module = moduleWith();
    assert.deepEqual(translatedToolsets([fixtureModule, module]), ["common@1", "common-per-page@1"]);
    assert.equal(translationOf(module, "common-per-page@1"), translationOf(module, "common@1"));
    assert.equal(translationOf(module, "native@1"), undefined);
    assert.equal(translationOf(fixtureModule, "common@1"), undefined);
  });
});

describe("a solution, translated call by call", () => {
  const persona = rows.personas.find((p) => p.accounts.includes(SITE));
  const about = { siteOf: () => SITE, translationFor: () => translation(), persona };
  const quote = call("quote_stay", { stayId: "stay_h4rb", checkIn: "2027-03-01", nights: 2 }, { label: "quote" });
  const book = (payment, more = {}) => call("book_stay", { quoteId: from("quote", (q) => q.id, pattern("^q_")), payment }, more);

  test("the call made in a call's place keeps its site, its label, its refusal, and answers to its tool's name", () => {
    const { steps, cut, problems } = translateSolutions([[quote, book({ methodId: "pm_other" }, { refused: "CARD_DECLINED" })]], about);
    assert.deepEqual(problems, []);
    assert.deepEqual(cut, [null]);
    const [priced, reserved] = steps[0];
    assert.deepEqual([priced.functionName, priced.site, priced.label, priced.stands, priced.expected], ["get_lodging_quote", SITE, "quote", ["quote_stay"], false]);
    assert.deepEqual([reserved.functionName, reserved.site, reserved.refused, reserved.stands], ["reserve_lodging", SITE, "CARD_DECLINED", ["book_stay"]]);
  });

  test("a value a later call takes is read off the OTHER toolset's answer, from the same earlier call", () => {
    const { steps } = translateSolutions([[quote, book({ methodId: "pm_other" })]], about);
    const offerId = steps[0][1].args.offerId;
    assert.equal(refOf(offerId), "quote");
    const run = newRun();
    run.record(steps[0][0], SITE, { offerId: "ofq_q_1", totalPrice: 300 });
    // By its label, and by the name of the site's own tool it stands for.
    assert.deepEqual([run.result("quote").offerId, run.result("quote_stay").offerId], ["ofq_q_1", "ofq_q_1"]);
    // And the solution holds together: the reservation depends on the priced offer.
    const read = analyse(steps, { sites: [SITE], toolsOf: () => otherTools() });
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.calls[0].map((c) => [c.call.functionName, c.publish, c.deps]), [["get_lodging_quote", false, []], ["reserve_lodging", true, [0]]]);
  });

  test("a template reads an answer as the site's own call would have given it; a translation reads it as given", () => {
    const t = translation({}, { answers: { book_stay: (answer) => ({ id: answer.confirmationNumber }) } });
    const cancel = call("cancel_booking", { bookingId: from("booked", (b) => b.id, pattern("^bk_")) });
    const { steps } = translateSolutions([[quote, book({ methodId: "pm_other" }, { label: "booked" })], [cancel]], { ...about, translationFor: () => t });
    const [priced, reserved] = steps[0];
    const run = newRun();
    run.record(priced, SITE, { offerId: "ofq_q_1" });
    run.record(reserved, SITE, { confirmationNumber: "bk_9", reservation: { reservationStatus: "ReservationConfirmed" } });
    // The template's own pick, written for the site's own answer, finds the booking's code.
    assert.deepEqual(concreteArgs(steps[1][0].args, run), { reservationId: "bk_9" });
    assert.deepEqual([run.result("booked"), run.raw("booked").confirmationNumber], [{ id: "bk_9" }, "bk_9"]);
    // The translation's own pick (`again`) reads what the toolset answered: the priced offer, which the site's own answer never held.
    assert.equal(concreteArgs(reserved.args, run).offerId, "ofq_q_1");
    // Only the call that does what the site's call did answers as it: the read on the way keeps its own answer.
    assert.deepEqual([typeof reserved.answerAs, priced.answerAs], ["function", undefined]);
  });

  test("an answer is said for a call the translation makes, as a function", () => {
    assert.throws(() => translation({}, { answers: { book_stay: { id: "x" } } }), /answers\.book_stay is a function of the other toolset's answer/);
    assert.throws(() => translation({}, { answers: { sign_up: () => ({}) } }), /answers\.sign_up is for a call the translation makes/);
  });

  test("the person's first card is left out of a key, any other is named, and a call that names none publishes nothing", () => {
    assert.deepEqual(paymentAs(methodId(persona), persona), { paymentMethodId: free });
    assert.deepEqual(paymentAs("pm_not_theirs", persona), {});
    assert.deepEqual(paymentAs(undefined, persona), {});
    assert.deepEqual(paymentAs(methodId(persona), persona, "methodId"), { methodId: free });
  });

  test("a value no call made is given back as it is", () => {
    assert.equal(again("stay_h4rb", (x) => x.id), "stay_h4rb");
    assert.equal(refOf("stay_h4rb"), undefined);
  });

  test("a tool the translation does not cover is its mistake, by name; a translation that throws says why", () => {
    const whole = translation();
    const { get_stay: _left, ...others } = whole.calls;
    const missing = { ...whole, calls: others };
    assert.deepEqual(translateSolutions([[call("get_stay", { stayId: "x" })]], { ...about, translationFor: () => missing }).problems, [
      "step 1, get_stay: stays's translation into common@1 does not say how it is made there (a list of calls, or NONE)",
    ]);
    const throwing = translation({ get_stay: () => { throw new Error("a place is read by its offer here"); } });
    assert.deepEqual(translateSolutions([[call("get_stay", { stayId: "x" })]], { ...about, translationFor: () => throwing }).problems, ["step 1, get_stay: a place is read by its offer here"]);
  });

  test("a call the toolset cannot make is left out, its step says why, and what it answered to is remembered", () => {
    const card = call("add_payment_method", { card: { number: "4242" } }, { label: "card" });
    const { steps, cut, dropped } = translateSolutions([[call("list_payment_methods", {}), card], [quote]], about);
    assert.deepEqual(steps.map((list) => list.map((c) => c.functionName)), [["list_payment_methods"], ["get_lodging_quote"]]);
    assert.deepEqual(cut, ["add_payment_method has no counterpart in common@1", null]);
    assert.deepEqual([...dropped], ["card", "add_payment_method"]);
  });

  test("a site with no translation keeps its own calls, beside a site that has one", () => {
    const elsewhere = call("search_flights", { to: "OSD" }, { site: "air" });
    const { steps } = translateSolutions([[elsewhere, call("get_stay", { stayId: "x" }, { site: SITE })]], { siteOf: (c) => c.site, translationFor: (site) => (site === SITE ? translation() : undefined), persona });
    assert.deepEqual(steps[0].map((c) => [c.functionName, c.site]), [["search_flights", "air"], ["get_lodging", SITE]]);
    assert.equal(steps[0][0], elsewhere);
  });

  test("a call that needs what a left-out call answered is not a mistake: it is marked, and so is whatever needs IT", () => {
    const card = call("add_payment_method", { card: { number: "4242" } }, { label: "card" });
    const pay = call("book_stay", { quoteId: from("quote", (q) => q.id), payment: { methodId: from("card", (m) => m.id) } });
    const made = translateSolutions([[card], [quote, pay]], { ...about, translationFor: () => translation({ book_stay: (a) => [call("reserve_lodging", { offerId: again(a.quoteId, (q) => q.offerId), paymentMethodId: again(a.payment.methodId, (m) => m.paymentMethodId) })] }) });
    const read = analyse(made.steps, { sites: [SITE], toolsOf: () => otherTools(), gone: made.dropped });
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.calls[1].map((c) => [c.call.functionName, c.gone]), [["get_lodging_quote", undefined], ["reserve_lodging", "card"]]);
    // Without the names the left-out call answered to, the same solution IS a mistake.
    assert.match(analyse(made.steps, { sites: [SITE], toolsOf: () => otherTools() }).problems[0], /takes a value from "card", which no earlier call of the journey is/);
  });
});

describe("the corpus of a site that translates its solutions", () => {
  const lists = (r) => [r.key, ...r.key.steps].map((k) => k.expectedCallByToolset ?? null);

  test("builds, and every key of the site's own tools is the key it was", () => {
    assert.deepEqual(corpus.problems, []);
    const strip = (r) => JSON.parse(JSON.stringify(r, (k, v) => (k === "expectedCallByToolset" ? undefined : v)));
    assert.deepEqual(corpus.corpus.map(strip), plain.corpus);
    assert.equal(plain.corpus.some((r) => JSON.stringify(r).includes("expectedCallByToolset")), false);
  });

  test("a booking: the reservation alone, by an offer priced or not, and no payment method named for the person's first card", () => {
    const own = journey("book-named").key.expectedCall.map((c) => c.functionName);
    assert.deepEqual(own, ["quote_stay", "book_stay"]);
    const expected = { functionName: "reserve_lodging", arguments: { offerId: { $pattern: "^ofq?_" } } };
    assert.deepEqual(lists(journey("book-named")), [{ "common@1": [expected], "common-per-page@1": [expected] }]);
  });

  test("another card than the first is named, as its prompt names it", () => {
    const [{ "common@1": calls }] = lists(journey("card-declines"));
    assert.deepEqual(calls.map((c) => [c.functionName, typeof c.arguments.paymentMethodId]), [["reserve_lodging", "string"]]);
  });

  test("a step that only prices expects no call there: a quote is not one every solution makes", () => {
    const r = journey("ask-then-book");
    assert.deepEqual([r.key.expectedCall.map((c) => c.functionName), r.key.steps[0].expectedCall.map((c) => c.functionName)], [["quote_stay"], ["book_stay"]]);
    assert.deepEqual(lists(r).map((l) => l?.["common@1"].map((c) => c.functionName) ?? null), [null, ["reserve_lodging"]]);
  });

  test("a cancellation is the other toolset's, on the same booking", () => {
    const r = journey("cancel-later");
    assert.deepEqual(lists(r)[0]["common@1"], [{ functionName: "cancel_reservation", arguments: { reservationId: r.key.expectedCall[0].arguments.bookingId } }]);
  });

  test("alternatives merge as the site's own do: one reservation, whichever place", () => {
    const [{ "common@1": calls }] = lists(journey("choose-quiet"));
    assert.deepEqual(calls.map((c) => c.functionName), ["reserve_lodging"]);
  });

  test("the plan keeps each toolset's solutions for the proof, and why a step was cut", () => {
    const plan = corpus.plans["cuj2-stays-book-named-01"].toolsets;
    assert.deepEqual(Object.keys(plan), ["common@1", "common-per-page@1"]);
    assert.equal(plan["common@1"].translated, true);
    assert.deepEqual(plan["common@1"].cut, [null]);
    assert.deepEqual(plan["common@1"].variants[0].calls[0].map((c) => c.call.functionName), ["get_lodging_quote", "reserve_lodging"]);
  });

  test("a translation's mistake refuses the corpus, naming the toolset", () => {
    const wrong = build(moduleWith(translation({ cancel_booking: (a) => [call("cancel_reservation", { bookingId: a.bookingId })] })));
    assert.equal(wrong.problems.length > 0, true);
    assert.match(wrong.problems[0], /^stays, template cancel-later: in common@1: step 1, on stays: cancel_reservation/);
  });

  test("a step with a call the toolset cannot make expects none there, and neither does a later step that needs it", () => {
    // The booking's quote has no counterpart: its own step is cut, and so is the step whose reservation takes its offer.
    const cut = build(moduleWith(translation({ quote_stay: NONE })));
    assert.deepEqual(cut.problems, []);
    assert.deepEqual(lists(journey("ask-then-book", cut)), [null, null]);
    assert.deepEqual(cut.plans["cuj2-stays-ask-then-book-01"].toolsets["common@1"].cut, [
      "quote_stay has no counterpart in common@1",
      'reserve_lodging needs what "quote" answered, and that call has no counterpart in common@1',
    ]);
    // A journey that never prices is untouched by it.
    assert.deepEqual(lists(journey("cancel-later", cut)), lists(journey("cancel-later")));
  });
});

// The corpus publishes a site's OWN calls under a toolset it has no translation into: right for a site that does not
// publish that toolset (a workspace minted with it is served that site's own tools), and wrong for one that does. So
// every toolset a listed site's app publishes, its own apart, must be one its module translates into.
describe("the sites of the shipped corpus", () => {
  test("every toolset a site publishes is one its module translates its solutions into", async () => {
    const { SITE_MODULES } = await import("./sites/index.mjs");
    const untranslated = [];
    for (const module of SITE_MODULES.filter((m) => m.site)) {
      const app = await import(`../../../apps/${module.site}/dist/mcp/tools.js`);
      const published = typeof app.toolsets === "function" ? app.toolsets().list().map((t) => t.id) : [];
      for (const id of published.filter((x) => x !== "native@1")) if (!translationOf(module, id)) untranslated.push(`${module.site} publishes ${id}`);
    }
    assert.deepEqual(untranslated, [], "a site that publishes a toolset says how its journeys are done in it (sites/<site>/common.mjs)");
  });
});
