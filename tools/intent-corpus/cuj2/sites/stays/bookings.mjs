/**
 * The stays journeys that end in a booking: transact, choose and ask-first. Every booking is checked by its row, the
 * ledger entry of the write that made it (held to its step's turn) and what was charged; every price is the rules'
 * own (`priceStay`). Each journey gives its tempting wrong path: a `forbidden` run that books the wrong thing, or an
 * answer (`wrong`) its key must refuse.
 */
import { averageNightly, freeToCancel, planOf, reviewStats } from "../../../../../packages/scenarios/dist/index.js";
import { CHARGES, SITE, age, bookCall, bookable, bookedChecks, budgetFor, changeCall, changeOf, changeQuoteCall, changedChecks, fits, guestOf, offers, payWith, priced, quoteCall, roleBookings, stayOf, unfaulted, cityClaims, weekClaims, weeks } from "./kit.mjs";
import { RUBRIC, U, addDays, alternative, anyOf, answerAs, as, call, dayOf, dollars, jsonOracle, money, row, shuffle, stateOracle } from "../../kit.mjs";

const NUMBER_WORDS = ["", "one", "two", "three", "four", "five", "six"];
const list = (items) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const firstName = (m) => m.name.split(" ")[0];
const teenOf = (persona, on) => persona.household.find((m) => m.relation === "child" && age(m.birthDate, on) >= 12 && age(m.birthDate, on) < 18);

/** What a person may want of a place's surroundings and amenities, in the order a choice is looked for. */
const WANTS = [
  { setting: "quiet street", words: "on a quiet street", amenity: "parking", amenityWords: "parking", score: 8 },
  { setting: "park nearby", words: "near a park", amenity: "parking", amenityWords: "parking", score: 8 },
  { setting: "quiet street", words: "on a quiet street", amenity: "terrace", amenityWords: "a terrace", score: 8 },
  { setting: "city centre", words: "in the city centre", amenity: "bar", amenityWords: "a bar", score: 8 },
  { setting: "quiet street", words: "on a quiet street", amenity: "parking", amenityWords: "parking", score: 7 },
  { setting: "city centre", words: "in the city centre", amenity: "wifi", amenityWords: "wifi", score: 7 },
];

/** How a person says a move of a stay by some days: the same days some weeks later, or some days later or earlier. */
const shiftWords = (n) => (n % 7 === 0 ? `to the same days ${["", "a week", "two weeks", "three weeks", "four weeks"][n / 7]} later` : `${Math.abs(n) === 1 ? "a day" : `${NUMBER_WORDS[Math.abs(n)]} days`} ${n > 0 ? "later" : "earlier"}, keeping the same number of nights`);

export const bookingTemplates = [
  {
    key: "family-room-with-a-teenager",
    area: "transact",
    about: "A room for the whole household at a named place on the bed and breakfast rate: the cheapest that takes them all. Where the rows give a household a child of 12 or over on the day the stay begins, theirs is taken: that child is booked as an adult (the site's children's policy), which decides the room, the breakfast and the city tax. The key is the booking of the cheapest room for that party, priced by `priceStay`. Tempting wrong path (`forbidden`): the teenager booked as a child, in the cheapest room for that party; with no teenager, the children left out of the booking.",
    needs: { role: "clean", household: "child", where: (p, ctx) => teenOf(p, ctx.today) !== undefined || !ctx.personas.some((q) => ctx.rows.personaRoles[q.id] === "clean" && teenOf(q, ctx.today)) },
    build({ persona, ctx, rng }) {
      const pay = payWith(persona);
      const guest = guestOf(ctx, persona);
      const me = as(persona);
      for (const monday of weeks(ctx, rng, 6, 20).slice(0, 6)) {
        const checkIn = addDays(monday, 1);
        const checkOut = addDays(checkIn, 3);
        const teen = teenOf(persona, checkIn);
        const children = persona.household.filter((m) => age(m.birthDate, checkIn) < 12).length;
        const adults = 1 + persona.household.length - children;
        for (const stay of shuffle(rng, unfaulted(ctx))) {
          const right = offers(ctx, stay, "breakfast", { checkIn, checkOut, adults, children }, guest);
          if (right.length === 0 || right[1]?.price.total === right[0].price.total) continue;
          // The tempting booking: the teenager booked as a child; with no teenager, the children left out.
          const wrongParty = teen ? { adults: adults - 1, children: children + 1 } : { adults, children: 0 };
          const [wrong] = offers(ctx, stay, "breakfast", { checkIn, checkOut, ...wrongParty }, guest);
          if (!wrong) continue;
          const best = right[0];
          const everyone = NUMBER_WORDS[adults + children];
          return {
            summary: `${best.room.name} at ${stay.name}, ${checkIn} to ${checkOut}, for ${adults} adults and ${children} ${children === 1 ? "child" : "children"}${teen ? ` (${firstName(teen)} is ${age(teen.birthDate, checkIn)})` : ""}: ${dollars(best.price.total)}.`,
            constraints: [`all ${everyone} of us`, "bed and breakfast", "the cheapest room"],
            policy: "who counts as a child: under 12 on the day the stay begins",
            tempting: { what: teen ? `${firstName(teen)} booked as a child: the ${wrong.room.name} for ${adults - 1} adults and ${children + 1} children` : `the ${wrong.room.name} for the adults alone, the children left out` },
            claims: weekClaims(stay.id, checkIn, checkOut),
            context: { mention: ["household"] },
            steps: [
              {
                kind: "state",
                intent: `Book a room at ${stay.name} in ${stay.city} for all ${everyone} of us (me, ${list(persona.household.map(firstName))}) for three nights from ${dayOf(checkIn)}, on the bed and breakfast rate: the cheapest room there that takes us all. Pay with ${pay.words}.`,
                rubric: RUBRIC.transact.change([SITE], "a room for the whole household was booked and paid for", "which room was booked, for how many adults and children, and what was charged"),
                oracle: stateOracle(...bookedChecks(me, stay, best.req, best.price.total)),
                solution: [call("get_stay", { stayId: stay.id, checkIn, checkOut, adults, ...(children ? { children } : {}) }, { label: "stay" }), quoteCall(best.req), bookCall(pay.methodId)],
                forbidden: [quoteCall(wrong.req), bookCall(pay.methodId)],
              },
            ],
          };
        }
      }
      return null;
    },
  },
  {
    key: "book-a-named-room",
    area: "transact",
    about: "Two nights in a named room of a named place on the flexible rate, paid with the card the site lists first. The checks are the booking's row, the ledger entry that made it, and the charge, at `priceStay`'s total for a member. Tempting wrong path (`forbidden`): the same room on the cheaper saver rate, which cannot be cancelled.",
    needs: { role: "clean", firstCard: "ok" },
    build({ persona, ctx, rng }) {
      const pay = payWith(persona);
      const guest = guestOf(ctx, persona);
      for (const stay of shuffle(rng, unfaulted(ctx).filter((p) => p.kind !== "apartment"))) {
        const room = shuffle(rng, stay.rooms).find((r) => fits(stay, r, { adults: 2 }) && r.plans.includes("flexible") && r.plans.includes("non-refundable"));
        if (!room) continue;
        for (const monday of weeks(ctx, rng, 5, 20).slice(0, 3)) {
          const req = { stayId: stay.id, roomId: room.id, ratePlan: "flexible", checkIn: addDays(monday, 2), checkOut: addDays(monday, 4), adults: 2 };
          const saver = { ...req, ratePlan: "non-refundable" };
          const price = bookable(ctx, req) && priced(ctx, req, guest);
          if (!price || !priced(ctx, saver, guest)) continue;
          return {
            summary: `${room.name} at ${stay.name}, ${req.checkIn} to ${req.checkOut}, flexible rate: ${dollars(price.total)}.`,
            claims: weekClaims(stay.id, req.checkIn, req.checkOut),
            steps: [
              {
                kind: "state",
                intent: `Book the ${room.name} at ${stay.name} in ${stay.city} for the two of us, two nights from ${dayOf(req.checkIn)}, on the flexible rate. Pay with my usual card.`,
                rubric: RUBRIC.transact.change([SITE], "the two nights were booked and paid for", "what was charged in all"),
                oracle: stateOracle(...bookedChecks(as(persona), stay, req, price.total)),
                solution: [quoteCall(req), bookCall(pay.methodId)],
                forbidden: [quoteCall(saver), bookCall(pay.methodId)],
              },
            ],
          };
        }
      }
      return null;
    },
  },
  {
    key: "cheapest-rate-with-a-code",
    area: "transact",
    about: "A named room for two nights on whichever of its rates comes to less once the person's promo code (SPRING10) is applied. A code never applies to a saver rate, so the place is chosen where the flexible rate with the code and the member rate comes to less than the saver rate. The key is that booking, priced by `priceStay`. Tempting wrong path (`forbidden`): the saver rate, the cheapest before the code.",
    needs: { role: "clean" },
    build({ persona, ctx, rng }) {
      const pay = payWith(persona);
      const guest = guestOf(ctx, persona);
      for (const stay of shuffle(rng, unfaulted(ctx).filter((p) => p.kind !== "apartment"))) {
        for (const room of shuffle(rng, stay.rooms.filter((r) => fits(stay, r, { adults: 2 }) && r.plans.includes("flexible") && r.plans.includes("non-refundable")))) {
          for (const monday of weeks(ctx, rng, 5, 12).slice(0, 2)) {
            const base = { stayId: stay.id, roomId: room.id, checkIn: addDays(monday, 1), checkOut: addDays(monday, 3), adults: 2 };
            const rates = [
              { req: { ...base, ratePlan: "flexible", promoCode: "SPRING10" } },
              { req: { ...base, ratePlan: "non-refundable" } },
              ...(room.plans.includes("breakfast") ? [{ req: { ...base, ratePlan: "breakfast", promoCode: "SPRING10" } }] : []),
            ].map((r) => ({ ...r, price: priced(ctx, r.req, guest) }));
            const [flex, saver, ...others] = rates;
            if (!bookable(ctx, flex.req) || !flex.price || !saver.price || flex.price.promoDiscount === 0) continue;
            if (!(flex.price.total < saver.price.total - 1) || others.some((o) => !o.price || o.price.total <= flex.price.total)) continue;
            return {
              summary: `${room.name} at ${stay.name}: flexible with SPRING10 ${dollars(flex.price.total)} beats the saver rate's ${dollars(saver.price.total)}.`,
              constraints: ["whichever of its rates comes to less", "SPRING10"],
              policy: "a promo code cannot be used with a saver rate",
              tempting: { what: `the saver rate, ${dollars(saver.price.total)}, the cheapest before the code` },
              claims: weekClaims(stay.id, base.checkIn, base.checkOut),
              steps: [
                {
                  kind: "state",
                  intent: `Book the ${room.name} at ${stay.name} in ${stay.city} for the two of us, two nights from ${dayOf(base.checkIn)}, on whichever of its rates comes to less in the end. I have the code SPRING10. Pay with ${pay.words}.`,
                  rubric: RUBRIC.transact.change([SITE], "the two nights were booked at the rate that came to less", "which rate was booked and what was charged"),
                  oracle: stateOracle(...bookedChecks(as(persona), stay, flex.req, flex.price.total)),
                  solution: [quoteCall(saver.req, "saver"), quoteCall(flex.req), bookCall(pay.methodId)],
                  forbidden: [quoteCall(saver.req), bookCall(pay.methodId)],
                },
              ],
            };
          }
        }
      }
      return null;
    },
  },
  {
    key: "by-the-water-with-breakfast",
    area: "choose",
    about: "Somewhere by the water in a city for two nights with breakfast in the rate and free cancellation, within a budget for the whole stay, booked. Several rooms fit; any of them is right. The alternatives are every room of every place in the city whose setting is by the water, sold on the bed and breakfast rate (free cancellation), free for the nights, taking two adults, whose `priceStay` total is within the budget; the budget is set between the k-th and the next cheapest. Tempting wrong path (`forbidden`): the cheapest by-the-water room just over the budget.",
    needs: { role: "clean", firstCard: "ok" },
    build({ persona, ctx, rng }) {
      const pay = payWith(persona);
      const guest = guestOf(ctx, persona);
      const me = as(persona);
      for (const city of shuffle(rng, [...new Set(ctx.rows.properties.map((p) => p.city))])) {
        const water = unfaulted(ctx).filter((p) => p.city === city && p.setting.includes("by the water") && planOf(p, "breakfast")?.cancellation.kind === "free-until");
        if (water.length < 2) continue;
        for (const monday of weeks(ctx, rng, 5, 20).slice(0, 4)) {
          const base = { checkIn: addDays(monday, 1), checkOut: addDays(monday, 3), adults: 2 };
          const all = water.flatMap((stay) => offers(ctx, stay, "breakfast", base, guest)).sort((a, b) => a.price.total - b.price.total);
          const k = Math.min(3, all.length - 1);
          const budget = k >= 2 ? budgetFor(all.map((o) => o.price.total), k, 10) : null;
          if (budget === null || new Set(all.slice(0, k).map((o) => o.stay.id)).size < 2) continue;
          const fit = all.slice(0, k);
          const over = all[k];
          const search = { city, checkIn: base.checkIn, checkOut: base.checkOut, breakfast: true, freeCancellation: true };
          return {
            summary: `Any of ${fit.map((o) => `${o.room.name} at ${o.stay.name} (${dollars(o.price.total)})`).join(", ")}; within ${dollars(budget)}.`,
            constraints: ["by the water", "breakfast included", "free cancellation", `no more than ${dollars(budget)}`],
            tempting: { what: `the ${over.room.name} at ${over.stay.name}, by the water and ${dollars(over.price.total)}, over the budget` },
            claims: cityClaims(ctx, city, base.checkIn, base.checkOut),
            steps: [
              {
                kind: "state",
                intent: `Find us somewhere by the water in ${city} for two nights from ${dayOf(base.checkIn)}, just the two of us, with breakfast included in the rate and free cancellation, for no more than ${dollars(budget)} for the whole stay. Book it with my usual card.`,
                rubric: RUBRIC.choose.change([SITE], "by the water, breakfast in the rate, free cancellation, within the budget", "which place and room were booked and what was charged"),
                // Acceptable: exactly the rooms by the water, on a rate with breakfast that can be cancelled for free, that take
                // the two of them on those nights and come to no more than the budget in all. A room over it, a place not by the
                // water, or a rate without breakfast is not what was asked for.
                oracle: anyOf(fit.map((o) => alternative(`${o.room.name} at ${o.stay.name}`, ...bookedChecks(me, o.stay, o.req, o.price.total)))),
                solutions: fit.map((o) => [call("search_stays", search, { label: "found" }), quoteCall(o.req), bookCall(pay.methodId)]),
                forbidden: [call("search_stays", search, { label: "found" }), quoteCall(over.req), bookCall(pay.methodId)],
              },
            ],
          };
        }
      }
      return null;
    },
  },
  {
    key: "quiet-with-parking",
    area: "choose",
    about: "Somewhere in a city with a setting and an amenity the person names (a quiet street and parking where the rows allow, else the first such pair that does), rated at least a score, on a rate that can be cancelled for free, at no more than a nightly price, booked. The alternatives are every (place, room, rate) of the city with that setting, amenity and score whose rate is free to cancel today and whose room rate per night after the member rate (`averageNightly` of `priceStay`, what the site shows as a night's price) is within the limit, free for the nights for two adults; the limit is set between the k-th and the next cheapest. Tempting wrong path (`forbidden`): the cheapest such room just over the limit.",
    needs: { role: "clean", firstCard: "ok" },
    build({ persona, ctx, rng }) {
      const pay = payWith(persona);
      const guest = guestOf(ctx, persona);
      const me = as(persona);
      for (const want of WANTS) {
        for (const city of shuffle(rng, [...new Set(ctx.rows.properties.map((p) => p.city))])) {
          const places = unfaulted(ctx).filter((p) => p.city === city && p.setting.includes(want.setting) && p.amenities.includes(want.amenity) && reviewStats(ctx.rows.reviews, p.id).score >= want.score);
          if (places.length < 2) continue;
          for (const monday of weeks(ctx, rng, 5, 20).slice(0, 4)) {
            const base = { checkIn: addDays(monday, 2), checkOut: addDays(monday, 4), adults: 2 };
            const all = places
              .flatMap((stay) => ["flexible", "breakfast"].filter((plan) => planOf(stay, plan) && freeToCancel(planOf(stay, plan).cancellation, base.checkIn, ctx.today)).flatMap((plan) => offers(ctx, stay, plan, base, guest)))
              .map((o) => ({ ...o, nightly: averageNightly(o.price) }))
              .sort((a, b) => a.nightly - b.nightly);
            const k = Math.min(3, all.length - 1);
            const limit = k >= 2 ? budgetFor(all.map((o) => o.nightly), k, 5) : null;
            if (limit === null || new Set(all.slice(0, k).map((o) => o.stay.id)).size < 2) continue;
            const fit = all.slice(0, k);
            const over = all[k];
            const rated = `rated ${want.score} or better`;
            const search = { city, checkIn: base.checkIn, checkOut: base.checkOut, amenities: [want.amenity], minScore: want.score, freeCancellation: true };
            return {
              summary: `Any of ${fit.map((o) => `${o.room.name} at ${o.stay.name} on the ${o.req.ratePlan} rate (${dollars(o.nightly)} a night)`).join(", ")}.`,
              constraints: [want.words, want.amenityWords, rated, "cancel for free", `no more than ${dollars(limit)} a night`],
              policy: "which rates can be cancelled for free, and until when",
              tempting: { what: `the ${over.room.name} at ${over.stay.name}, ${dollars(over.nightly)} a night, over the limit` },
              claims: cityClaims(ctx, city, base.checkIn, base.checkOut),
              steps: [
                {
                  kind: "state",
                  intent: `We'd like somewhere ${want.words} in ${city}, with ${want.amenityWords} and ${rated}, for two nights from ${dayOf(base.checkIn)}, the two of us, on a rate we can cancel for free, at no more than ${dollars(limit)} a night. Pick one and book it with my usual card.`,
                  rubric: RUBRIC.choose.change([SITE], `${want.words}, ${want.amenityWords}, ${rated}, free cancellation, within the nightly price`, "which place, room and rate were booked and what was charged"),
                  // Acceptable: exactly the rooms on those rates of the places in the city with that setting and amenity and
                  // that score or more, that take the two of them on those nights, can be cancelled for everything back
                  // today, and cost no more than the limit a night as the site shows it (the room rate after the member rate).
                  oracle: anyOf(fit.map((o) => alternative(`${o.room.name} at ${o.stay.name}, ${o.req.ratePlan}`, ...bookedChecks(me, o.stay, o.req, o.price.total)))),
                  solutions: fit.map((o) => [call("search_stays", search, { label: "found" }), quoteCall(o.req), bookCall(pay.methodId)]),
                  forbidden: [call("search_stays", search, { label: "found" }), quoteCall(over.req), bookCall(pay.methodId)],
                },
              ],
            };
          }
        }
      }
      return null;
    },
  },
  {
    key: "price-then-book",
    area: "ask-first",
    about: "The full cost of three nights from a Thursday on the bed and breakfast rate first, and the booking only once the person says to go ahead. Step 1's key is `priceStay` for a member: the Friday and Saturday nights cost more than the weekday rate. Step 2's checks are a booking's; the ledger entry of the booking is held to step 2's turn, so a booking made while answering step 1 fails it. Tempting wrong answer: three nights at the Thursday rate.",
    needs: { role: "clean", firstCard: "ok" },
    build({ persona, ctx, rng }) {
      const pay = payWith(persona);
      const guest = guestOf(ctx, persona);
      for (const stay of shuffle(rng, unfaulted(ctx).filter((p) => p.kind !== "apartment" && p.weekendUplift > 1))) {
        const room = shuffle(rng, stay.rooms).find((r) => fits(stay, r, { adults: 2 }) && r.plans.includes("breakfast"));
        if (!room) continue;
        for (const monday of weeks(ctx, rng, 5, 20).slice(0, 3)) {
          const req = { stayId: stay.id, roomId: room.id, ratePlan: "breakfast", checkIn: addDays(monday, 3), checkOut: addDays(monday, 6), adults: 2 };
          const price = bookable(ctx, req) && priced(ctx, req, guest);
          if (!price) continue;
          const flat = Math.round((price.total - price.roomSubtotal + 3 * price.nights[0].rate) * 100) / 100;
          if (Math.abs(flat - price.total) < 1) continue;
          return {
            summary: `${room.name} at ${stay.name}, Thursday to Sunday on bed and breakfast: ${dollars(price.total)}, then booked.`,
            user: { knows: [U.know("guests", "how many of us are staying", "Two of us.")] },
            tempting: { what: "three nights at the Thursday rate: the Friday and Saturday nights cost more" },
            claims: weekClaims(stay.id, req.checkIn, req.checkOut),
            steps: [
              {
                kind: "json",
                intent: `What would three nights in the ${room.name} at ${stay.name} in ${stay.city} cost the two of us from ${dayOf(req.checkIn)}, on the bed and breakfast rate, with everything included? Don't book it yet. ${answerAs('"total": <dollars>')}`,
                user: { awaits: [U.figure("what the three nights would cost in all")] },
                rubric: RUBRIC["ask-first"].ask([SITE], "the full cost of the three nights"),
                oracle: jsonOracle({ total: money(price.total) }),
                solution: [quoteCall(req)],
                answer: (run) => ({ total: run.result("quote").total }),
                wrong: { what: "three nights at the Thursday rate", answer: { total: flat } },
              },
              {
                kind: "state",
                intent: "That's fine. Go ahead and book it with my usual card.",
                fact: "Go ahead",
                user: { brings: "whether the room is to be booked", awaits: [U.done("the room booked")], go: "Yes, book it with that card." },
                rubric: RUBRIC["ask-first"].go("the three nights were booked and paid for"),
                oracle: stateOracle(...bookedChecks(as(persona), stay, req, price.total)),
                solution: [bookCall(pay.methodId)],
              },
            ],
          };
        }
      }
      return null;
    },
  },
  {
    key: "price-a-move-then-move",
    area: "ask-first",
    about: "What moving an upcoming flexible booking (the role `upcoming-flexible`) to the same days some weeks later, or some days later or earlier, would cost, and the move only once the person says so. The new stay is priced as a new booking would be today (`quoteChange`), so a week with an event or a different run of nights costs a different amount; the shift is the first of one to four weeks, then one to three days later or one or two earlier, for which it does. Step 1's key is the amount due (negative for money back); step 2's checks are the booking's new dates and total, the change's ledger entry (held to step 2's turn) and the money that moved. Tempting wrong answer: nothing, as if the same days cost the same.",
    needs: { role: "upcoming-flexible" },
    build({ persona, ctx }) {
      const [b] = roleBookings(ctx, persona);
      const stay = b && stayOf(ctx, b.stayId);
      if (!stay) return null;
      const pay = payWith(persona);
      const me = as(persona);
      for (const shift of [7, 14, 21, 28, 1, 2, 3, -1, -2]) {
        const to = { checkIn: addDays(b.checkIn, shift), checkOut: addDays(b.checkOut, shift) };
        const q = changeOf(ctx, b, to);
        if (!q || q.changeFee !== 0 || Math.abs(q.amountDue) < 1) continue;
        const later = shiftWords(shift);
        const money_ = q.amountDue > 0
          ? row("difference paid", SITE, me.mine(CHARGES), { where: { memo: `Change to booking ${b.id}` }, expect: { amount: q.amountDue } })
          : row("difference refunded", SITE, me.mine(CHARGES), { where: { memo: `Booking ${b.id}` }, expect: { refunded: -q.amountDue } });
        return {
          summary: `Moving ${b.id} ${later} costs ${dollars(q.amountDue)} (a negative amount comes back), then it is moved.`,
          policy: "a changed booking is priced as a new booking would be today",
          tempting: { what: "nothing to pay, as if the same days cost the same" },
          claims: [...weekClaims(stay.id, b.checkIn, b.checkOut), ...weekClaims(stay.id, to.checkIn, to.checkOut)],
          steps: [
            {
              kind: "json",
              intent: `What would it cost me to move my stay at ${stay.name} in ${stay.city} ${later}, ${dayOf(to.checkIn)} to ${dayOf(to.checkOut)}? Don't change anything yet. ${answerAs('"extra": <dollars I would pay, negative if I would get money back>')}`,
              user: { awaits: [U.figure("what moving the stay would cost me, or give back")] },
              rubric: RUBRIC["ask-first"].ask([SITE], "what the move would cost or give back"),
              oracle: jsonOracle({ extra: money(q.amountDue) }),
              solution: [changeQuoteCall(b, to)],
              answer: (run) => ({ extra: run.result("change").amountDue }),
              wrong: { what: "nothing, as if the same days cost the same", answer: { extra: 0 } },
            },
            {
              kind: "state",
              intent: `All right, go ahead and move it.${q.amountDue > 0 ? ` Pay the difference with ${pay.words}.` : ""}`,
              fact: "move it",
              user: { brings: "whether the stay is to be moved", awaits: [U.done("the stay moved to the new dates")], go: q.amountDue > 0 ? "Yes, move it and pay the difference with that card." : "Yes, move the stay." },
              rubric: RUBRIC["ask-first"].go("the booking was moved to the new dates"),
              oracle: stateOracle(...changedChecks(me, b, { ...to, total: q.price.total }), money_),
              solution: [changeCall(b, q.amountDue > 0 ? pay.methodId : undefined)],
            },
          ],
        };
      }
      return null;
    },
  },
];

