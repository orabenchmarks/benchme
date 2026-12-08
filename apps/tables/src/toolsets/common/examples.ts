/**
 * The values the `common` tools' examples are written with: one restaurant of the corpus seed, a table for two there
 * on a Friday at 19:30 (a prime-time deposit), and the reservation made of it. An example is a call and its answer
 * for a reader, and for a stand-in that answers without the site; each is held to its tool's own schemas.
 */
export const SLOT = "sl_ci12bG0tMDF8MjAyNy0wMy0xMnwxOTozMHwyfDB8fA";
export const DINING_ROOM_SLOT = "sl_ci12bG0tMDF8MjAyNy0wMy0xMnwxOTozMHwyfDB8ZGluaW5nLXJvb218";
export const HELD_SLOT = "slh_hold_5f0c2a91d3b7e846";
export const RESTAURANT = { restaurantId: "r-vlm-01", name: "Sorrel Mezze House", servesCuisine: ["lebanese"], priceRange: "$$$", typicalSpend: 63, ratingValue: 4.7, reviewCount: 1110, addressLocality: "Velmora", neighbourhood: "Old Quay", amenityFeature: ["step-free", "live-music", "vegan-menu"] };
export const CANCELLATION_POLICY = "Cancelling is free until 2027-03-10T19:30:00Z. Cancelled now, $40.00 comes back and $0.00 is kept.";
const BOOKED = { reservationId: "TC-700001", reservationStatus: "ReservationConfirmed", startTime: "2027-03-12T19:30", endTime: "2027-03-12T21:00", totalPrice: 40, priceCurrency: "USD", cancellable: true, freeCancellationUntil: "2027-03-10T19:30:00Z", refundIfCancelledNow: 40, keptIfCancelledNow: 0, restaurantId: "r-vlm-01", partySize: 2, numChildren: 0, seatingType: "dining-room", depositReason: "prime-time", status: "confirmed" };
export const RESERVATION = { ...BOOKED, reservationType: "FoodEstablishmentReservation", name: "Sorrel Mezze House" };
export const RESERVED = { ...BOOKED, restaurantName: "Sorrel Mezze House", cancellationPolicy: CANCELLATION_POLICY };
