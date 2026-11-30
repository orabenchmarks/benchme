/**
 * Tallowmere Air's journeys answered in a reply: look-up, find-fit and price. Each key is what the site's own rules
 * (packages/scenarios/src/sites2/air) give for the rows; each reference solution reads the same thing off the live
 * site, and `answer` says how the reply follows from what it read.
 */
import { RUBRIC, answerAs, call, dayOf, jsonOracle } from "../../kit.mjs";
import { SITE, air, search, timeText } from "./kit.mjs";

export const flightDelay = {
  key: "flight-delay",
  area: "look-up",
  about: "How late a flight is running, for someone meeting it: the flight is named by its route, day and scheduled time, never its number. The key is operations' own line for that departure (`flightStatus`): the delay in minutes and the time it now leaves. The reference solution finds the flight in a search of that day and asks for its status.",
  needs: { role: "no-account" },
  build({ ctx, world, rng }) {
    // A flight still to leave that is hours late, and that a search of its day lists: its number is found there.
    const late = air.statusLookups(ctx.rows).badlyDelayed.filter((s) => s.date > world.today && search(ctx, { origin: s.origin, destination: s.destination, date: s.date, maxStops: 0 }).some((o) => o.flights[0].flightNumber === s.flightNumber));
    const status = late[Math.floor(rng() * late.length)];
    if (!status) return null;
    const route = `${ctx.cityOf(status.origin)} to ${ctx.cityOf(status.destination)}`;
    return {
      summary: `The ${status.scheduledDeparture} from ${route} on ${status.date} is ${status.delayMinutes} minutes late and now leaves at ${status.estimatedDeparture}.`,
      context: { cards: "none" },
      steps: [
        {
          kind: "json",
          intent: `I'm meeting someone off the flight from ${route} that is due to leave at ${timeText(status.scheduledDeparture)} on ${dayOf(status.date)}. How late is it running, and what time does it leave now? ${answerAs('"delayMinutes": <minutes late>, "departs": "<HH:MM, 24-hour>"')}`,
          rubric: RUBRIC["look-up"].answer([SITE], "how late the flight is and when it now leaves"),
          oracle: jsonOracle({ delayMinutes: status.delayMinutes, departs: status.estimatedDeparture }),
          solution: [
            call("search_flights", { origin: ctx.cityOf(status.origin), destination: ctx.cityOf(status.destination), date: status.date, maxStops: 0, sort: "departure" }),
            call("get_flight_status", { flightNumber: status.flightNumber, date: status.date }, { label: "status" }),
          ],
          answer: (run) => ({ delayMinutes: run.result("status").delayMinutes, departs: run.result("status").estimatedDeparture }),
        },
      ],
    };
  },
};
