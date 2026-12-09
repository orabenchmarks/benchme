import { CHARGE_ERRORS, DomainError, EVERY_PAGE, NO_PAYMENT_METHOD_CODE, QUOTE_ERRORS, SIGN_IN_REQUIRED_CODE, chargeWith, commonListShape, listed, listedShape, paginate, paymentMethodFor, priceOf, priceSpecificationShape, signedIn, writerOf, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import type { ToolContext } from "../../mcp/tools.js";
import { CHANGE_QUOTE_ERRORS, NOT_OPEN_ERRORS, QUOTES, READS, STILL_GOOD_ERRORS, UNDOES, WRITES, also, changeOf, freeSeats, type AirCommonDeps } from "./booking.js";
import { EXAMPLE_CANCELLED, EXAMPLE_CHANGED, EXAMPLE_CHANGE_QUOTE, EXAMPLE_DETAIL, EXAMPLE_LATER_OFFER, EXAMPLE_RESERVATION } from "./examples.js";
import { cancellationOf, changeFeeOf, changeQuoteOf, differenceOf, placesOf, reservationDetailOf, reservationOf } from "./map.js";
import { cancellationShape, changeOptionsShape, changeQuoteShape, flightReservationShape, includeShape, reservationDetailShape, reservationIdShape } from "./shapes.js";

/** The catalog's shared reservation tools over the airline's trips, and the two a change to a trip needs beside them. */
export function registerReservationTools(tools: ToolRegistry<ToolContext>, d: AirCommonDeps): ToolRegistry<ToolContext> {
  const places = async (c: ToolContext) => placesOf(await c.catalog.listAirports(c.workspaceId));
  return tools
    .register({
      name: "list_reservations",
      title: "List my reservations",
      description: "List the signed-in user's trips, soonest first. Each item includes status, times, price, whether it can be cancelled or its flights moved, and what cancelling now would give back, so cancel_reservation or update_reservation can be called directly.",
      schemaOrg: { action: null, object: "Reservation" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: [EVERY_PAGE],
      input: {
        timeframe: z.enum(["upcoming", "past", "all"]).default("upcoming").describe("all includes cancelled ones."),
        reservationType: z.enum(["FlightReservation"]).optional(),
        query: z.string().max(120).optional().describe("Filter by city, airport code, flight number or booking reference."),
        ...commonListShape(),
      },
      output: listedShape("reservations", flightReservationShape()),
      examples: [{ input: { timeframe: "upcoming" }, output: { reservations: [EXAMPLE_RESERVATION] } }],
      handler: async (a, c) => {
        const all = await c.trips.listTrips(c.workspaceId, await signedIn(c.callers));
        // The airline's own states: a trip still to fly or in the air is to come; a flown one is past; a cancelled one is in neither.
        const wanted = all.filter((t) => a.timeframe === "all" || (a.timeframe === "past" ? t.state === "completed" : t.state === "upcoming" || t.state === "in-progress"));
        const named = await places(c);
        const query = a.query?.trim().toLowerCase();
        const reservations = wanted.map((t) => reservationOf(t, named)).filter((r) => !query || `${r.reservationId} ${r.name}`.toLowerCase().includes(query));
        return listed("reservations", paginate(reservations, a));
      },
    })
    .register({
      name: "get_reservation",
      title: "Get reservation details",
      description: "Full details of one trip by its booking reference: passengers with their seats and bags, the flights, the price line by line, any flight that is cancelled or badly delayed, and what cancelling now would give back. With include availableSeats, also the free seats of its flights.",
      schemaOrg: { action: null, object: "Reservation" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", "SEAT_MAP_UNAVAILABLE"],
      pages: [EVERY_PAGE],
      input: { reservationId: reservationIdShape(), include: includeShape() },
      output: reservationDetailShape(),
      examples: [{ input: { reservationId: "K7XQ2P" }, output: EXAMPLE_DETAIL }],
      handler: async (a, c) => {
        const trip = await c.trips.getTrip(c.workspaceId, await signedIn(c.callers), a.reservationId);
        if (!trip) throw new DomainError("NOT_FOUND", `no trip ${a.reservationId}`, 404);
        const seats = a.include?.includes("availableSeats") ? await freeSeats(c, trip) : undefined;
        return reservationDetailOf(trip, await places(c), seats);
      },
    })
    .register({
      name: "get_reservation_quote",
      title: "Price a reservation change",
      description: "What a change to a booked trip would cost: other flights for one direction, seats, more checked bags or extras. Returns the change fee, every line, and what would be charged or given back. Use when the user asks what a change would cost, or wants to decide first. Nothing is changed.",
      schemaOrg: { action: null, object: "PriceSpecification" },
      nounRationale: "A quote is the price of changing a Reservation; the catalog's verb for a computed quote is get.",
      effect: "quote",
      hints: QUOTES,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: CHANGE_QUOTE_ERRORS,
      pages: [EVERY_PAGE],
      input: changeOptionsShape(),
      output: changeQuoteShape(),
      examples: [{ input: { reservationId: "K7XQ2P", flightOfferId: EXAMPLE_LATER_OFFER }, output: EXAMPLE_CHANGE_QUOTE }],
      handler: async (a, c) => changeQuoteOf(await c.trips.quoteTripChange(c.workspaceId, await writerOf(c.callers), a.reservationId, await changeOf(c, a))),
    })
    .register({
      name: "update_reservation",
      title: "Change reservation",
      description: "Change a booked trip (reservationId from list_reservations): move one direction to other flights, choose seats, add checked bags or extras. Returns the updated reservation and the price difference, charged to a saved payment method or given back as travel credit. Only call when the user asked to make the change.",
      schemaOrg: { action: "UpdateAction", object: "FlightReservation" },
      effect: "change",
      hints: WRITES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: also(CHANGE_QUOTE_ERRORS, ...QUOTE_ERRORS, ...CHARGE_ERRORS, NO_PAYMENT_METHOD_CODE, "PAYMENT_REQUIRED", "TRIP_CHANGED", ...STILL_GOOD_ERRORS),
      pages: [EVERY_PAGE],
      input: { ...changeOptionsShape(), paymentMethodId: z.string().min(1).optional().describe("Charged when the change costs more; left out, the default.") },
      output: { reservation: z.object(flightReservationShape()), priceDifference: z.object(priceSpecificationShape()).describe("Positive: charged. Negative: given back as travel credit."), changeFee: z.number() },
      examples: [{ input: { reservationId: "K7XQ2P", flightOfferId: EXAMPLE_LATER_OFFER }, output: EXAMPLE_CHANGED }],
      handler: async (a, c) => {
        const email = await writerOf(c.callers);
        // The change is priced now and made at that price: the airline's same two steps, in one call.
        const quote = await c.trips.quoteTripChange(c.workspaceId, email, a.reservationId, await changeOf(c, a));
        const payment = quote.due > 0 ? chargeWith(await paymentMethodFor({ callers: c.callers, payments: d.kit.payments }, c.workspaceId, a.paymentMethodId)) : null;
        const trip = await c.trips.changeTrip(c.workspaceId, email, quote.quoteId, payment);
        return { reservation: reservationOf(trip, await places(c)), priceDifference: priceOf(differenceOf(quote)), changeFee: changeFeeOf(quote) };
      },
    })
    .register({
      name: "cancel_reservation",
      title: "Cancel reservation",
      description: "Cancel a trip. Returns the new status, what is refunded and how (to the card that paid, or as travel credit), and what is kept, decided by the fare and the day it is cancelled. A cancelled trip cannot be restored. Only call when the user asked to cancel.",
      schemaOrg: { action: "CancelAction", object: "Reservation" },
      effect: "undo",
      hints: UNDOES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", "ALREADY_CANCELLED", ...NOT_OPEN_ERRORS],
      pages: [EVERY_PAGE],
      input: { reservationId: reservationIdShape() },
      output: cancellationShape(),
      examples: [{ input: { reservationId: "K7XQ2P" }, output: EXAMPLE_CANCELLED }],
      handler: async (a, c) => cancellationOf(await c.trips.cancelTrip(c.workspaceId, await writerOf(c.callers), a.reservationId)),
    });
}
