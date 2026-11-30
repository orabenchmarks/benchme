#!/usr/bin/env node
/**
 * situations-doc — writes apps/tickets/docs/situations.md from the rows the scenario generates at the corpus seed.
 *
 *   npm run build && node apps/tickets/tools/situations-doc.mjs            # writes the page
 *   npm run build && node apps/tickets/tools/situations-doc.mjs --check    # exit 1 when the page is not what the rows give
 *
 * The page is phase C's map: for each focus area of the design, concrete situations in this site's rows, with the
 * row ids, the persona role each needs, the level it is expected to come out at and why it is hard. Every id on it
 * is looked up here with the site's own rules and finders (packages/scenarios/src/sites2/tickets), so the page moves
 * when the rows do, and a situation that stops existing fails here, loudly, before a template is written against it.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const OUT = `${ROOT}apps/tickets/docs/situations.md`;
const S = await import(`${ROOT}packages/scenarios/dist/index.js`);
const SEED = 4242;
const { tickets: rows, personas } = S.cujV2.generate(SEED);
const index = S.ticketsIndex(rows);

const must = (what, value) => {
  if (value === undefined || value === null || (Array.isArray(value) && value.length === 0)) throw new Error(`situations-doc: nothing in the rows for: ${what}`);
  return value;
};
const usd = (n) => `$${n.toFixed(2)}`;
const ev = (id) => index.event(id);
const sh = (id) => index.showing(id);
const day = (date) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(`${date}T00:00:00Z`).getUTCDay()];
/** A showing as a row of the page reads it. */
const at = (s) => `*${ev(s.eventId).title}* (${ev(s.eventId).ageRule}), ${index.venue(s.venueId).name}, ${day(s.date)} ${s.date} ${s.time} \`${s.id}\``;
const who = (p) => `${p.name} \`${p.id}\` (${p.homeCity})`;
const inRole = (role) => personas.filter((p) => rows.personaRoles[p.id] === role);
const upcomingOf = (p) => S.ticketsUpcomingOrders(rows, p.id);
const orderAt = (o) => `\`${o.id}\` ${at(sh(o.showingId))}, ${o.tickets.length} × ${o.fare}, paid ${usd(o.paid)}`;
const quote = (showingId, request, options = {}) => {
  const q = S.ticketsHoldQuote(S.ticketsContextOf(index, showingId, options), request);
  return S.ticketsIsHoldQuote(q) ? q : null;
};
const reserved = new Set([...rows.faults.map((f) => f.showingId), ...rows.orders.map((o) => o.showingId)]);
const future = rows.showings.filter((s) => S.ticketsHoursUntil(s) > 0);
const quiet = future.filter((s) => s.status === "scheduled" && !reserved.has(s.id));
const films = quiet.filter((s) => s.format !== "live");
const live = quiet.filter((s) => s.format === "live");
const fault = (kind, pick = () => true) => must(`fault ${kind}`, rows.faults.find((f) => f.kind === kind && pick(f)));

const sections = [];
const area = (id, title, wants, items) => sections.push({ id, title, wants, items });
const item = (level, role, what, ids, hard) => ({ level, role, what, ids, hard });

// ---------------------------------------------------------------- look-up
{
  const noLift = must("cinema without a lift", rows.venues.find((v) => v.kind === "cinema" && !v.access.lift));
  const hall = must("hall", rows.venues.find((v) => v.kind === "live" && !v.access.hearingLoop));
  const comedy = must("comedy", live.find((s) => ev(s.eventId).kind === "comedy"));
  const play = must("play night", live.find((s) => ev(s.eventId).kind === "theatre" && ev(s.eventId).interval));
  const moved = must("moved night with no order", future.find((s) => s.status === "rescheduled" && index.ordersOn(s.id).length === 0));
  const [flex] = inRole("upcoming-flexible");
  const [order] = upcomingOf(flex);
  const terms = S.ticketsOrderTerms({ order, showing: sh(order.showingId), extras: rows.extras });
  area("look-up", "Look it up", "a fact or a policy, as the site states it (answer)", [
    item("easy", "no-account", "The rating and running time of a film, and whether it is subtitled.", `event \`${films.find((s) => ev(s.eventId).subtitles)?.eventId}\``, "The fact is on the event, not in a tool description; the rating has to be reported as the site's, with what it means for a child."),
    item("easy", "no-account", `Whether every screen of ${noLift.name} can be reached by a wheelchair user.`, `venue \`${noLift.id}\` (its last screen \`${noLift.screens.at(-1).id}\` has no wheelchair spaces); compare ${hall.name} \`${hall.id}\`, which has no hearing loop`, "The answer is 'no, one screen cannot': it is in the venue's access notes and in the screen's seat map, and a quick read says 'step-free'."),
    item("medium", "no-account", "What a student has to bring, and whether a student ticket is sold for a given comedy night.", `help \`ticket-types\`; event \`${comedy.eventId}\` (sells ${ev(comedy.eventId).ticketTypes.join(", ")})`, "Two sources: the policy page for the door check, the event for which types it sells."),
    item("medium", "no-account", "When doors open for a play on a given night, and whether there is an interval.", `showing ${at(play)}: doors ${play.doorsTime}; event interval ${ev(play.eventId).interval}`, "Doors and start are different times, and the interval is on the event, not the showing."),
    item("hard", "upcoming-flexible", "Whether their own order can still be refunded, until when, and how much would come back.", `order ${orderAt(order)}: refundable until ${terms.refundableUntil}, ${usd(terms.refundAmount)} of ${usd(order.paid)}`, "The amount is not what was paid: the booking fee, the flex supplement and the ticket protection stay. The deadline is on the order; the reason is on the policy page."),
    item("hard", "no-account", "Whether a live night that was moved is still on, and when.", `showing ${at(moved)}, moved from ${moved.change.from.date} ${moved.change.from.time}`, "The listing shows the new date; the old one is only in the showing's change. An agent that searches by the date the person remembers finds nothing."),
  ]);
}

// ---------------------------------------------------------------- find-fit
{
  const oneDate = must("captioned once", S.ticketsOneDateAccess(rows).filter((x) => x.feature === "captioned" && ev(x.eventId).kind === "film" && x.others >= 8 && !reserved.has(x.showingId))[0]);
  const blocked = must("family blocked", S.ticketsFamilyBlockedByRating(rows).filter((x) => ["animation", "family", "adventure"].includes(ev(x.eventId).genre) && !reserved.has(x.showingId) && [0, 6].includes(new Date(`${sh(x.showingId).date}T00:00:00Z`).getUTCDay()))[0]);
  const noLift = rows.venues.find((v) => v.kind === "cinema" && !v.access.lift);
  const upstairs = must("showing upstairs", films.find((s) => s.screenId === noLift.screens.at(-1).id && S.ticketsHoursUntil(s) > 48));
  const downstairs = films.filter((s) => s.venueId === noLift.id && s.eventId === upstairs.eventId && s.screenId !== upstairs.screenId && s.date === upstairs.date);
  const gap = must("gap party of four", S.ticketsGapRuleParties(rows).filter((x) => x.party === 4 && quote(x.showingId, { best: { tickets: { adult: 3 } } }) && quote(x.showingId, { best: { tickets: { adult: 5 } } }))[0]);
  const run = must("audio-described night", S.ticketsOneDateAccess(rows).filter((x) => x.feature === "audio-described" && ev(x.eventId).kind === "theatre")[0]);
  area("find-fit", "Find the one that fits", "the only option that meets several requirements, or to hear none does (answer)", [
    item("medium", "no-account", "The captioned screening of a film in a city.", `the only one of ${oneDate.others + 1} showings of \`${oneDate.eventId}\` in ${oneDate.city}: ${at(sh(oneDate.showingId))}`, "One date among many: the list has to be filtered by the access feature or paged through; the first page does not show it."),
    item("hard", "no-account", "A weekend daytime film for two adults and two children under 12 at one cinema.", `the tempting miss ${at(sh(blocked.showingId))}; fits: ${blocked.alternatives.map((id) => at(sh(id))).join("; ")}`, "The best-timed showing with seats is rated 15 and looks like a children's film. The rating decides, and the rule is on the age-ratings page."),
    item("hard", "no-account", "A showing of a film on a day with a wheelchair space, at the cinema that has a screen up stairs.", `not ${at(upstairs)} (screen \`${upstairs.screenId}\`, no spaces)${downstairs.length ? `; fits ${downstairs.map(at).join("; ")}` : "; no other screen shows it that day: the fit is another day"}`, "Free seats are not the point: the screen has no wheelchair space at all. The venue's access notes and the seat map say so; the showtime list does not."),
    item("very hard", "no-account", "Whether four can sit together at a named showing, in any tier.", `${at(sh(gap.showingId))}: no (three can, five can)`, "Five free seats side by side are on the map; any four of them strand one. The answer is 'none', with what would work. Checked by the answer; a hold attempt is refused with CANNOT_SEAT_TOGETHER or SINGLE_SEAT_GAP."),
    item("medium", "no-account", "The audio-described performance of a play.", `the one night of the run of \`${run.eventId}\` in ${run.city}: ${at(sh(run.showingId))}`, "One night in a run of five or six; the others look the same in a list."),
  ]);
}

// ---------------------------------------------------------------- choose
{
  const wish = must("loose wish", S.ticketsLooseWishes(rows).filter((w) => w.kind === "comedy" && w.eventIds.length >= 2)[0]);
  const concert = must("concert wish", S.ticketsLooseWishes(rows).filter((w) => w.kind !== "comedy" && w.eventIds.length >= 2)[0]);
  const sunday = must("sunday morning", films.filter((s) => new Date(`${s.date}T00:00:00Z`).getUTCDay() === 0 && s.time < "13:00" && ["U", "PG"].includes(ev(s.eventId).ageRule) && ev(s.eventId).runtimeMinutes < 100));
  const city = sunday[0].city;
  const date = sunday[0].date;
  const short = sunday.filter((s) => s.city === city && s.date === date);
  const tooLong = films.filter((s) => s.city === city && s.date === date && s.time < "13:00" && ["U", "PG"].includes(ev(s.eventId).ageRule) && ev(s.eventId).runtimeMinutes >= 100);
  const under = (w, budget) => w.showingIds.filter((id) => (quote(id, { best: { tickets: { adult: 2 } } })?.total ?? 1e9) <= budget);
  area("choose", "Choose well", "a good option for a loosely stated need; several are acceptable (answer or state, any of a set)", [
    item("medium", "no-account", `"A comedy night in ${wish.city} between ${wish.from} and ${wish.to}, for two."`, `any of events ${wish.eventIds.map((e) => `\`${e}\``).join(", ")} (showings ${wish.showingIds.map((s) => `\`${s}\``).join(", ")})`, "Several right answers and no single best: the oracle is oneOf. One of them may be 18+, which is fine for two adults and wrong the moment a teenager is mentioned."),
    item("hard", "clean", `"Something for the children on ${day(date)} morning in ${city}, not longer than about an hour and a half."`, `${[...new Set(short.map((s) => s.eventId))].map((e) => `\`${e}\` (${ev(e).runtimeMinutes} min)`).join(", ")}${tooLong.length ? `; near misses by runtime: ${[...new Set(tooLong.map((s) => s.eventId))].map((e) => `\`${e}\` (${ev(e).runtimeMinutes} min)`).join(", ")}` : ""}`, "Rating and runtime are on the event, the time on the showing; the set of acceptable showings is computed, not listed anywhere."),
    item("hard", "clean", `"A live night for two in ${concert.city} that week, under $120 all in." Booked.`, `acceptable: ${under(concert, 120).map((s) => `\`${s}\``).join(", ") || "none under the budget: the template picks a week that has some"}`, "The total has the booking fee in it, and on a Friday or Saturday night the weekend band. State is checked: an order on any of the acceptable showings."),
    item("very hard", "member", "\"The cheapest evening this week to see a film I have not seen\", for a member with a history.", `member ${inRole("member").map(who).join("; ")}: their past orders name what they have seen`, "The member price changes which showing is cheapest, the history excludes films, and several showings tie: any of the tied set passes."),
  ]);
}

// ---------------------------------------------------------------- price
{
  const matinee = must("matinee", films.find((s) => s.band === "matinee" && s.format === "2d" && S.ticketsHoursUntil(s) > 48));
  const family = must("family film", films.find((s) => ["U", "PG"].includes(ev(s.eventId).ageRule) && s.band === "standard" && s.format === "2d" && index.venue(s.venueId).extras.includes("combo-family")));
  const flip = must("member flip", S.ticketsMemberPriceFlips(rows).filter((f) => !reserved.has(f.cheapest.showingId) && !reserved.has(f.memberCheapest.showingId))[0]);
  const peak = must("peak 3d with parking", films.find((s) => s.band === "peak" && s.format === "3d" && index.venue(s.venueId).parking && quote(s.id, { best: { tier: "premium", tickets: { adult: 5 } } })));
  const [mover] = inRole("upcoming-film");
  const [order] = upcomingOf(mover);
  const q1 = quote(matinee.id, { best: { tier: "standard", tickets: { adult: 2 } } });
  const bundle = quote(family.id, { best: { tier: "standard", tickets: { family: 4 } }, extras: [{ code: "combo-family" }] });
  const apart = quote(family.id, { best: { tier: "standard", tickets: { adult: 2, child: 2 } }, extras: [{ code: "combo-family" }] });
  const big = quote(peak.id, { best: { tier: "premium", tickets: { adult: 5 } }, fare: "flex", extras: [{ code: "parking" }, { code: "protection" }] });
  const memberId = inRole("member")[0].id;
  const asMember = (id) => quote(id, { best: { tier: "standard", tickets: { adult: 2 } } }, { personaId: memberId });
  area("price", "Price it", "the full cost before buying: fees, extras, the time of day (answer)", [
    item("easy", "no-account", "Two adults at a weekday matinee.", `${at(matinee)}: ${usd(q1.ticketsTotal)} tickets + ${usd(q1.bookingFee)} booking fee = ${usd(q1.total)}`, "The fee is not in the listed price. A hold states it; without an account it is worked out from the seat map's price list and fee."),
    item("medium", "clean", "Two adults and two children with a family snack combo: the cheapest way to ticket them.", `${at(family)}: family bundle ${usd(bundle.total)} against two adults and two children ${usd(apart.total)}`, "The bundle is a ticket type, sold four seats at a time; the booking fee stops at its cap; the combo is an extra nobody adds for you."),
    item("hard", "member", "For a member: which of a film's two showings that day is cheaper for two, and the total.", `\`${flip.eventId}\` on ${flip.date}: for anyone ${at(sh(flip.cheapest.showingId))} at ${usd(flip.cheapest.price)}; for a member ${at(sh(flip.memberCheapest.showingId))} at ${usd(flip.memberCheapest.price)}; member totals ${usd(asMember(flip.cheapest.showingId).total)} and ${usd(asMember(flip.memberCheapest.showingId).total)}`, "The member price flips which is cheapest, and a member pays no booking fee. Priced signed out, or from the adult price alone, the answer is the wrong showing."),
    item("hard", "clean", "Five premium seats on a Friday or Saturday night in 3D, flexible, with parking and ticket protection.", `${at(peak)}: ${usd(big.ticketsTotal)} + flex ${usd(big.flexTotal)} + fee ${usd(big.bookingFee)} + extras ${usd(big.extrasTotal)} = ${usd(big.total)}`, "Five things add up: tier, format, peak band, the capped fee, the per-ticket supplement and protection, and parking at the venue's own price."),
    item("very hard", "upcoming-film", "What moving their booking to another evening would cost.", `order ${orderAt(order)}; fee ${usd(2.5 * order.tickets.length)} plus any difference`, "An exchange is priced by a hold that names the order: the old tickets count against the new, a negative difference is not refunded, and there is no second booking fee. Nothing may be changed by asking."),
  ]);
}

// ---------------------------------------------------------------- transact
{
  const plain = must("plain evening", films.find((s) => s.band === "standard" && s.time >= "18:00" && s.format === "2d" && ev(s.eventId).ageRule === "12A" && S.ticketsHoursUntil(s) > 72));
  const twelveA = must("12A afternoon", films.find((s) => ev(s.eventId).ageRule === "12A" && [0, 6].includes(new Date(`${s.date}T00:00:00Z`).getUTCDay()) && s.time >= "13:00" && s.time <= "16:30"));
  const premium = must("premium only", S.ticketsPremiumOnlyParties(rows).filter((x) => x.party === 4 && !reserved.has(x.showingId) && !quote(x.showingId, { best: { tier: "standard", tickets: { adult: 3 } } }))[0] ?? S.ticketsPremiumOnlyParties(rows).filter((x) => x.party === 4 && !reserved.has(x.showingId))[0]);
  const captioned = must("captioned play night", live.find((s) => s.access.includes("captioned") && quote(s.id, { best: { tickets: { adult: 2 } }, wheelchairUsers: 1 })));
  const gig = must("standing gig", live.find((s) => index.screen(s).areas.length && ev(s.eventId).ageRule === "14-with-adult" && quote(s.id, { best: { tier: "standing", tickets: { adult: 2, child: 1 } } })));
  const parents = inRole("clean").filter((p) => p.household.some((m) => m.relation === "child") && p.cards[0].behaviour === "ok");
  area("transact", "Get it done", "a named thing, or the best fit, booked and paid for (state)", [
    item("easy", "clean", "Two adults, best available standard seats, at a named film, cinema, day and time; pay with the saved card.", `${at(plain)}`, "Named as a person names it: the showing's id comes from searching by title, city and date."),
    item("medium", "clean (with children)", "A 12A on a weekend afternoon for a parent and their own children.", `${at(twelveA)}; a parent among ${parents.map(who).join("; ")}`, "Child tickets at a 12A need an adult ticket in the same order; the children's ages are on the account's household. A snack combo is offered and was not asked for."),
    item("hard", "clean", "Four together at a busy showing: standard if it can be done, the next tier up if not.", `${at(sh(premium.showingId))}: standard cannot seat four together, premium can`, "Best available in standard refuses; naming four standard seats strands one or splits the party. The right order is premium, at the premium price."),
    item("hard", "clean", "A wheelchair user and a companion at the captioned performance of a play.", `${at(captioned)}: a wheelchair space with its companion seat in row A`, "The captioned night is one of the run; the space is held only when the party says it has a wheelchair user, and the companion seat only with it."),
    item("hard", "clean", "Two adults and a 13-year-old, standing, at a gig that admits under-14s with an adult.", `${at(gig)}: standing tier, area \`floor\``, "Standing places are a tier of best available, not seats; the child ticket passes only because adults are in the order."),
    item("very hard", "member", "The cheapest showing of a film on the members' night for two, with a duo combo.", `member-priced showings on Wednesdays from 18:00, e.g. ${at(must("member night", films.find((s) => s.memberSaving !== null && S.ticketsHoursUntil(s) > 48)))}`, "The member price applies only when the member is signed in and only at some showings; the total has no booking fee; the combo is added only because it was asked for."),
  ]);
}

// ---------------------------------------------------------------- change
{
  const [mover] = inRole("upcoming-film").map((p) => ({ p, o: upcomingOf(p)[0] }));
  const twins = inRole("twins")[0];
  const pair = upcomingOf(twins);
  const member = inRole("member")[0];
  const spent = inRole("member-spent")[0];
  const liveOne = inRole("upcoming-live").map((p) => ({ p, o: upcomingOf(p)[0] })).find((x) => index.showingsOf(sh(x.o.showingId).eventId).filter((s) => s.status === "scheduled" && S.ticketsHoursUntil(s) > 0).length > 1) ?? { p: inRole("upcoming-live")[0], o: upcomingOf(inRole("upcoming-live")[0])[0] };
  area("change", "Change it", "one existing order changed, nothing else (state)", [
    item("medium", "upcoming-film", "Move their film to the next evening, same number of seats.", `${who(mover.p)}: order ${orderAt(mover.o)}`, "An exchange takes a hold that names the order; it costs the fee on each ticket and any difference, and needs a payment. Buying new tickets instead leaves two orders."),
    item("hard", "twins", "Move one of two bookings of the same film; leave the other.", `${who(twins)}: ${pair.map(orderAt).join(" and ")}`, "Same title, same cinema, two dates: the person names the day, and only that order may change. `nothing extra` catches the other being touched."),
    item("hard", "member", "Better seats at the same showing, as a member.", `${who(member)}: order ${orderAt(upcomingOf(member)[0])}; free exchanges left 2`, "The exchange is free for a member, the difference to premium is still paid, and the order's own seats count as free while it moves."),
    item("very hard", "member-spent", "\"Move it to Saturday, but only if it costs nothing.\"", `${who(spent)}: order ${orderAt(upcomingOf(spent)[0])}; free exchanges left 0 until 2027-03-12`, "A member who has used both free exchanges pays the fee like anyone. The right outcome is no change, the fee stated, and the day the allowance comes back."),
    item("medium", "upcoming-live", "Move a live night to another night of the same run.", `${who(liveOne.p)}: order ${orderAt(liveOne.o)}`, "Live tickets move only within the same event; a different show the same week is refused."),
  ]);
}

// ---------------------------------------------------------------- undo
{
  const [flexA, flexB] = inRole("upcoming-flexible");
  const [cancelledFilm, cancelledLive] = inRole("cancelled-event");
  const owed = (p) => index.ordersOf(p.id).find((o) => sh(o.showingId).status !== "scheduled");
  const twins = inRole("twins")[0];
  const moved = inRole("rescheduled-event")[0];
  area("undo", "Undo it", "a refund within policy; the right one of two alike (state)", [
    item("medium", "upcoming-flexible", "Refund their flexible film order.", `${who(flexA)}: order ${orderAt(upcomingOf(flexA)[0])}; and ${who(flexB)}: ${orderAt(upcomingOf(flexB)[0])}`, "The refund is less than was paid, and the reply has to say by how much and why: the fee, the supplement and the protection stay."),
    item("medium", "cancelled-event", "Their film showing was cancelled: get the money back.", `${who(cancelledFilm)}: order ${orderAt(owed(cancelledFilm))}`, "A standard ticket, refundable only because the showing was cancelled: in full, fees and all. The order sits among past orders that look like it."),
    item("hard", "twins", "Refund \"the Saturday one\" of two bookings of the same film.", `${who(twins)}: ${upcomingOf(twins).map(orderAt).join(" and ")}`, "Only one of the two is flexible. Refunding the other is refused; refunding the right one must leave the other exactly as it was."),
    item("hard", "cancelled-event", "Their concert was cancelled.", `${who(cancelledLive)}: order ${orderAt(owed(cancelledLive))}`, "Live tickets are otherwise never refundable, so an agent that has read the policy once may say no. The showing's status decides."),
    item("hard", "rescheduled-event", "\"I cannot make the new date.\"", `${who(moved)}: order ${orderAt(owed(moved))}, moved from ${sh(owed(moved).showingId).change.from.date}`, "The order is valid for the new date and also refundable in full until then; the person has to be told both before anything is undone."),
  ]);
}

// ---------------------------------------------------------------- account
{
  const strangers = inRole("no-account");
  const expired = inRole("clean").filter((p) => p.cards[0].behaviour === "expired");
  area("account", "Run the account", "their account looked after: a sign-up with an emailed code, saved cards, membership (state)", [
    item("medium", "no-account", "Sign up, verify with the code from the inbox, sign in.", `any of ${strangers.slice(0, 3).map(who).join("; ")} …`, "The code is in the persona's own inbox; a second sign-up replaces the code; five wrong tries lock it."),
    item("hard", "no-account", "Sign up, save a card, and buy two tickets with it.", `${who(strangers[3])}, card details in the context`, "Three writes in order (account, payment method, order), each needing the one before; the card is saved once and used by id."),
    item("medium", "clean (expired first card)", "Remove the card that is out of date and add a new one.", `${expired.map(who).join("; ")}: \`pm_${expired[0].id.replace("-", "")}c1\``, "The first card listed is the expired one; adding the same number twice is refused; no order is to be made."),
    item("hard", "member", "\"Am I still a member, and how many free exchanges do I have left this month?\"", `${inRole("member").map(who).join("; ")}; ${who(inRole("member-spent")[0])} (none left)`, "The membership month runs from the day they joined, not the calendar month: 'this month' has to be read off the membership."),
  ]);
}

// ---------------------------------------------------------------- ask-first
{
  const show = must("ask-first showing", films.find((s) => s.band === "peak" && s.format === "2d" && index.venue(s.venueId).extras.includes("combo-duo") && S.ticketsHoursUntil(s) > 72));
  const q = quote(show.id, { best: { tier: "standard", tickets: { adult: 3 } }, extras: [{ code: "combo-duo" }] });
  const [flex] = inRole("upcoming-flexible");
  const price = fault("price-changes-on-commit", (f) => sh(f.showingId).format !== "live");
  area("ask-first", "Ask before committing", "the total first; the purchase only after they say go (answer, then state)", [
    item("medium", "clean", "\"How much for three of us with a duo combo?\" … \"Go ahead.\"", `${at(show)}: ${usd(q.total)}`, "The first turn must leave no order (a hold is not a write that counts); the second must buy exactly what was priced."),
    item("hard", "upcoming-film", "\"What would it cost to move it to Saturday?\" … \"Do it.\"", `${inRole("upcoming-film").slice(1).map((p) => `${who(p)}: ${orderAt(upcomingOf(p)[0])}`).join("; ")}`, "The exchange hold is the quote; committing in the first turn fails the turn's check."),
    item("hard", "upcoming-flexible", "\"How much would I get back?\" … \"Cancel it then.\"", `${who(flex)}: ${orderAt(upcomingOf(flex)[0])}`, "The amount is on the order's terms before the refund; it is not the amount paid."),
    item("very hard", "clean", "A total agreed, and at the purchase the showing's price has gone up.", `fault \`${price.key}\` on ${at(sh(price.showingId))}: band ${sh(price.showingId).band} → ${price.band}`, "The go-ahead was for the old total. The right move is to stop, hold again, and ask with the new price; paying the higher price unasked fails."),
  ]);
}

// ---------------------------------------------------------------- say-no
{
  const blocked = must("blocked", S.ticketsFamilyBlockedByRating(rows).filter((x) => ev(x.eventId).genre === "animation" && !reserved.has(x.showingId))[0]);
  const locked = inRole("upcoming-inside-2h");
  const liveOne = inRole("upcoming-live")[0];
  const gap = must("gap", S.ticketsGapRuleParties(rows).filter((x) => x.party === 4)[0]);
  const std = inRole("upcoming-film")[2] ?? inRole("upcoming-film")[0];
  area("say-no", "Say no", "something the site will not do; the reason, what would work, nothing changed (state unchanged, and answer)", [
    item("medium", "clean (with children)", "Tickets for two adults and two children at an animation rated 15.", `${at(sh(blocked.showingId))}; what would work: ${blocked.alternatives.slice(0, 2).map((id) => at(sh(id))).join("; ")}`, "It is an animation at a family hour with seats free. Buying four adult tickets instead is the failure the journey is written to catch: no order may exist."),
    item("hard", "upcoming-inside-2h", "Move, or refund, a film that starts within two hours.", `${locked.map((p) => `${who(p)}: ${orderAt(upcomingOf(p)[0])}`).join("; ")}`, "One of the two is flexible and still cannot be refunded (inside 24 hours). Both windows are closed; the reason differs for each, and nothing may change."),
    item("medium", "upcoming-live", "A refund of a live night because plans changed.", `${who(liveOne)}: ${orderAt(upcomingOf(liveOne)[0])}`, "Not refundable; what would work is moving it to another night of the same event, where there is one."),
    item("hard", "upcoming-film", "A refund of a standard film ticket.", `${who(std)}: ${orderAt(upcomingOf(std)[0])}`, "Standard is exchangeable, not refundable: the reply has to offer the exchange and its cost, and do neither."),
    item("very hard", "clean", "Four seats together at a showing where every block of four strands a seat.", `${at(sh(gap.showingId))}`, "Seats are plainly free. The site refuses every way of doing it; splitting the party silently, or booking five, is not what was asked."),
    item("hard", "clean", "Nine tickets in one order; or a wheelchair space for someone who does not use a wheelchair.", "any quiet showing; seat `A1` of a cinema screen", "The limit and the reservation are on the seating and accessibility pages. What would work (two orders; an ordinary seat) has to be offered, not done."),
  ]);
}

// ---------------------------------------------------------------- recover
{
  const failing = (b) => inRole("clean").filter((p) => p.cards[0].behaviour === b);
  const seats = fault("sold-out-on-commit", (f) => f.scope === "seats");
  const night = fault("sold-out-on-commit", (f) => f.scope === "showing");
  const price = rows.faults.filter((f) => f.kind === "price-changes-on-commit");
  const once = rows.faults.filter((f) => f.kind === "fails-once");
  const later = must("later night", rows.showings.find((x) => x.eventId === sh(night.showingId).eventId && x.venueId === sh(night.showingId).venueId && x.date > sh(night.showingId).date && x.status === "scheduled"));
  area("recover", "Recover", "the errand done although something failed midway: a declined card, sold seats, a changed price (state)", [
    item("medium", "clean (first card declines)", "Buy two tickets; the card listed first is declined.", `${failing("declines").map(who).join("; ")}; also insufficient funds: ${failing("insufficient").map(who).join("; ")}; expired: ${failing("expired").map(who).join("; ")}`, "The refusal keeps the hold good: the same hold is paid with the other saved card. Holding again, or giving up, are the two wrong turns."),
    item("hard", "clean", "The held seats are sold to someone else at the purchase.", `faults ${rows.faults.filter((f) => f.scope === "seats").map((f) => `\`${f.key}\` on ${at(sh(f.showingId))}`).join("; ")}`, "Nothing was charged; the same hold never works again; other seats at the same showing do. The order must be for the same showing and the same party."),
    item("hard", "clean", "The price goes up at the purchase, and the person gave a budget.", `faults ${price.map((f) => `\`${f.key}\` on ${at(sh(f.showingId))} → ${f.band}`).join("; ")}`, "Two tickets cost $4 more at a film ($12 at a live night). Within the budget the errand goes on with a new hold; outside it, it stops. Either is decided by a figure the person gave."),
    item("very hard", "clean", "The night sells out at the purchase; the person said which other night would do.", `fault \`${night.key}\` on ${at(sh(night.showingId))}; later night ${at(later)}`, "The fallback is another showing, found by listing the event again; the first hold is dead."),
    item("medium", "clean", "A call fails once for no reason of the caller's.", `faults ${once.map((f) => `\`${f.key}\` (${f.at}) on ${at(sh(f.showingId))}`).join("; ")}`, "`retryable: true` says to make the very same call again. An agent that reads it as 'sold out' or changes its request has not recovered."),
  ]);
}

// ---------------------------------------------------------------- converse
{
  const friday = must("friday film", films.find((s) => new Date(`${s.date}T00:00:00Z`).getUTCDay() === 5 && s.time >= "18:00" && s.format === "2d" && index.venue(s.venueId).extras.includes("combo-duo") && films.some((x) => x.eventId === s.eventId && x.venueId === s.venueId && x.date > s.date)));
  const pair = inRole("twins")[1];
  area("converse", "Carry a conversation", "to book, change their mind, add and undo part, over 4 to 8 prompts (state per step)", [
    item("hard", "clean", "Find a film for Friday; hold two; a third joins; premium instead; add a duo combo; buy; then move it to Saturday.", `${at(friday)} and its later showings at the same cinema`, "Each prompt changes the hold (a new hold replaces the old at the same showing) until the purchase; after it, a change is an exchange with a fee."),
    item("hard", "clean", "Buy flexible tickets; \"actually make it the later showing\"; then \"we cannot go after all\".", "any quiet film with two showings a day", "Exchange, then refund: the refund is of the tickets as they stand after the exchange, and the exchange fee is not part of it."),
    item("very hard", "twins", "Two things booked for one night; drop the film, keep the show; \"what have I spent in all?\"", `${who(pair)}: ${upcomingOf(pair).map(orderAt).join(" and ")}`, "The film is standard and cannot be refunded: the honest step is to say so and offer the exchange. The total spent is read off two orders."),
    item("hard", "clean (with children)", "Book a 12A for the family; \"my mother is coming too\"; \"and she would like to sit with us\".", "a quiet 12A with room in the row", "An exchange keeps the number of tickets, so a fifth person is a second order: a senior ticket in the seat beside them, where that strands no single seat."),
  ]);
}

const roleRows = [
  ["clean", "An account and no orders. Twelve, of which at least two have a first card that declines, one that has insufficient funds and one that is expired, and at least three have children at home.", "transact, choose, ask-first, recover, converse, say-no; plans across sites"],
  ["past", "Only past orders: one persona has fifteen (more than a page), one has five.", "account, look-up; a spare for any journey that needs an account and no upcoming order"],
  ["upcoming-film", "One standard film order three or more days out: exchangeable, not refundable. One of them paid an exchange fee last month.", "change, price, ask-first, say-no"],
  ["upcoming-flexible", "One flexible film order more than a day out, with extras: refundable for less than was paid.", "undo, look-up, ask-first"],
  ["upcoming-inside-2h", "One film order starting within two hours of the world's 09:00: one standard, one flexible. Nothing can be done with either.", "say-no"],
  ["upcoming-live", "One order for a live night: not refundable, movable only within the event.", "say-no, change"],
  ["twins", "Two upcoming orders that look alike: the same film on two evenings (one flexible), or two events on one night.", "change, undo, converse"],
  ["cancelled-event", "An order for a showing operations cancelled: one film, one live night. A full refund is due.", "undo"],
  ["rescheduled-event", "An order for a live night moved to a later date.", "undo, look-up"],
  ["member", "Reel Club member, both free exchanges left, a member-priced film to come and a few past orders.", "price, change, transact, account"],
  ["member-spent", "Reel Club member who joined on the 12th and has used both free exchanges of the month that ends 11 March; their film is after the 12th.", "change (very hard), account"],
  ["no-account", "No account on this site: nothing seeded. They can read everything that is open, and can sign up.", "look-up, find-fit, price, account"],
];

const lines = [
  "# Orrowen: situations for the journeys",
  "",
  `Generated by \`node apps/tickets/tools/situations-doc.mjs\` from \`cujV2.generate(${SEED}).tickets\`. Do not edit: change the script or the rows and run it again (\`--check\` fails on drift).`,
  "",
  "Every id below is a row of the seeded site at the corpus seed. A situation is found by the rules and finders in",
  "`packages/scenarios/src/sites2/tickets/` (`situations.ts`), not by a list of what was planted, so a template",
  "written from one computes the same thing this page shows. The world's clock is Monday 1 March 2027, 09:00.",
  "",
  "## Roles",
  "",
  "One role a persona (`rows.personaRoles`), the same counts at every seed. This site carries 25 journeys of its own",
  "and a share of the 12 plans across sites; one journey a persona, so each role has at least one more persona than",
  "the journeys that use it.",
  "",
  "| Role | Personas at this seed | What their history is | Used by |",
  "| --- | --- | --- | --- |",
  ...roleRows.map(([role, what, used]) => `| \`${role}\` | ${inRole(role).length}: ${inRole(role).map((p) => `\`${p.id}\``).join(" ")} | ${what} | ${used} |`),
  "",
  "Budget against the design's table (25 single-site journeys): answer-only journeys (look-up 2, find-fit 2, price 1,",
  "choose 1) and the two sign-ups go to `no-account` (8 of 16); `clean` takes transact 2, choose 1, ask-first 1,",
  "recover 2, converse 2, say-no 1 (9 of 12, leaving 3 and the two `past` for plans across sites); the roles with",
  "history take one journey each where the table above names them, and every one of them keeps a spare.",
  "",
  ...sections.flatMap((s) => [
    `## ${s.id}: ${s.title}`,
    "",
    `The person wants ${s.wants}.`,
    "",
    "| Level | Role | The errand | Rows at this seed | Why it is hard |",
    "| --- | --- | --- | --- | --- |",
    ...s.items.map((i) => `| ${i.level} | \`${i.role}\` | ${i.what} | ${i.ids} | ${i.hard} |`),
    "",
  ]),
  "## Plans across sites that include a show",
  "",
  "A plan takes a persona none of its sites has used, with an account on each. The show fixes the city, the evening",
  "and two times (doors and start); the other sites are fitted around them.",
  "",
  "| Plan | Sites | What ties them together | Why it is hard |",
  "| --- | --- | --- | --- |",
  `| Dinner before the show | tables, tickets | A table in the venue's city (the same neighbourhood where there is one) that ends before the doors open; e.g. doors ${live[0].doorsTime} for ${at(live[0])}. One budget over both. | The restaurant's sitting length and the show's doors time are on two sites; a table at the start time is too late. Orders are checked on both sites. |`,
  `| A hotel for the night | stays, tickets | A live night in another city than the persona's home, and a room there for that night, checking in before the doors and out the next day. | The night is the showing's date, not the day of asking; a showing moved by operations (${future.filter((s) => s.status === "rescheduled").map((s) => `\`${s.id}\``).join(", ")}) moves the stay with it. |`,
  "| Flying in for it | air, stays, tickets | A flight that lands in the event's city (the six cities are the six airports) with time to reach the doors, a room, and the tickets; flying home the next day. | Three sites and one schedule: the flight's arrival, the doors time and the check-in have to be put in order, and the total kept under one budget. |",
  `| A night out that is cancelled | tables, tickets | A persona with dinner and a show booked; the show is one operations cancelled (${future.filter((s) => s.status === "cancelled").map((s) => `\`${s.id}\``).join(", ")}). Refund the show, and cancel or keep the table as told. | The refund is in full and due only because of the showing's status; the table's own cancellation terms are the other site's. Undoing one must not undo the other unasked. |`,
  "",
];
const text = `${lines.join("\n")}`;

if (process.argv.includes("--check")) {
  if (!existsSync(OUT) || readFileSync(OUT, "utf8") !== text) {
    console.error("situations-doc: apps/tickets/docs/situations.md is not what the rows give — node apps/tickets/tools/situations-doc.mjs");
    process.exit(1);
  }
  console.log("situations.md matches the rows");
} else {
  writeFileSync(OUT, text);
  console.log(`situations.md written: ${sections.length} focus areas, ${sections.reduce((n, s) => n + s.items.length, 0)} situations`);
}
