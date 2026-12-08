import type { ToolExample } from "@benchme/site-kit";

/**
 * A call of each of Calvenor Health's `common` tools and what it answers, for a reader of the catalog and for a
 * stand-in that answers without the site. The lint holds each to its tool's own schemas. One patient's errand runs
 * through them: a video consult found, booked, moved and cancelled, and a refill asked for.
 */
const SLOT = "sl_dGFiaXRoYS1lbGxlcnl8MjAyNy0wMy0wOXwxODowMHx2aWRlby1jb25zdWx0fHZpZGVv";
const OPEN_SLOT = { slotId: SLOT, startTime: "2027-03-09T18:00", telehealth: true, price: 25, priceCurrency: "USD", dueAtBooking: 25 };
const PHYSICIAN = { physicianId: "tabitha-ellery", name: "Tabitha Ellery", honorificSuffix: "MD", medicalSpecialty: ["PrimaryCare"], isAcceptingNewPatients: true, inNetwork: true, telehealth: true, clinicName: "Calvenor Health Saltmarsh", addressLocality: "Ostrand" };
const RESERVATION = {
  reservationId: "apt_0231",
  reservationType: "Reservation",
  reservationStatus: "ReservationConfirmed",
  name: "Video consult with Tabitha Ellery",
  startTime: "2027-03-09T18:00",
  endTime: "2027-03-09T18:20",
  totalPrice: 25,
  priceCurrency: "USD",
  cancellable: true,
  freeCancellationUntil: "2027-03-08T18:00",
  appointmentStatus: "booked",
  providerName: "Tabitha Ellery",
  physicianId: "tabitha-ellery",
  appointmentType: "video-consult",
  telehealth: true,
  underName: "Wren Imamura",
  coverage: "in-network",
  paidAtBooking: 25,
  dueAtVisit: 0,
  cancellationFeeNow: 0,
  refundIfCancelledNow: 25,
  modifiable: true,
  modifiableUntil: "2027-03-09T16:00",
};

export const EXAMPLES = {
  search_physicians: [
    {
      input: { query: "Tabitha Ellery", appointmentType: "video-consult", telehealth: true, startDate: "2027-03-09", earliestTime: "18:00" },
      output: { items: [{ ...PHYSICIAN, availableSlots: [OPEN_SLOT] }], insurancePlan: "Northlight Plus" },
    },
  ],
  get_physician: [
    {
      input: { physicianId: "tabitha-ellery", include: ["insurance", "locations", "appointmentTypes", "patients"] },
      output: {
        physician: { ...PHYSICIAN, nextInPersonTime: "2027-03-02T09:20", nextTelehealthTime: "2027-03-02T17:00" },
        acceptedInsurance: ["Northlight Essential", "Northlight Plus"],
        insurancePlan: "Northlight Plus",
        locations: [{ name: "Calvenor Health Saltmarsh", streetAddress: "41 Tidewater Row", addressLocality: "Ostrand", neighbourhood: "Saltmarsh", telephone: "555-0204", openingHours: ["Mo-Fr 08:00-18:00", "Sa 09:00-13:00"], availableService: ["blood-tests", "vaccinations"], stepFree: true, parking: "street" }],
        appointmentTypes: [{ appointmentType: "video-consult", name: "Video consult", description: "A video visit with a clinician who has seen the patient before.", durationMinutes: 20, telehealth: true, price: 25, priceCurrency: "USD", dueAtBooking: 25, coverage: "in-network" }],
        patients: [{ name: "Wren Imamura", birthDate: "1984-11-02", age: 42 }, { patientId: "dep_p003_1", name: "Ada Imamura", birthDate: "2019-05-14", age: 7 }],
      },
    },
  ],
  schedule_appointment: [{ input: { slotId: SLOT, location: "Ostrand" }, output: { ...RESERVATION, instructions: "By video, joined from Ostrand. $25.00 was charged when booking." } }],
  list_reservations: [{ input: { timeframe: "upcoming", query: "Ellery" }, output: { reservations: [RESERVATION] } }],
  update_reservation: [{ input: { reservationId: "apt_0231", startTime: "2027-03-16T18:00" }, output: { reservation: { ...RESERVATION, startTime: "2027-03-16T18:00", endTime: "2027-03-16T18:20", freeCancellationUntil: "2027-03-15T18:00", modifiableUntil: "2027-03-16T16:00" } } }],
  cancel_reservation: [{ input: { reservationId: "apt_0231" }, output: { reservationId: "apt_0231", reservationStatus: "ReservationCancelled", refund: { price: 25, priceCurrency: "USD" }, penalty: { price: 0, priceCurrency: "USD" } } }],
  list_prescriptions: [
    {
      input: { query: "lisinopril" },
      output: { prescriptions: [{ prescriptionId: "rx_0011", drugName: "Lisinopril", dosageForm: "tablets", refillsRemaining: 3, refillableNow: true, nextRefillDate: "2027-02-24", expires: "2027-09-02", fillStatus: "none", prescriber: "Tabitha Ellery", underName: "Wren Imamura" }] },
    },
  ],
  request_refill: [
    {
      input: { prescriptionId: "rx_0011", pharmacyId: "daybreak-pharmacy-saltmarsh" },
      output: { refillRequestId: "rfl_0002", prescriptionId: "rx_0011", refillStatus: "submitted", estimatedReadyTime: "2027-03-02", pharmacyName: "Daybreak Pharmacy, Saltmarsh", copay: { price: 15, priceCurrency: "USD" }, inNetwork: true },
    },
  ],
  search_pharmacies: [
    {
      input: { location: "Ostrand", dayOfWeek: "Sunday" },
      output: { items: [{ pharmacyId: "daybreak-pharmacy-saltmarsh", name: "Daybreak Pharmacy, Saltmarsh", address: { streetAddress: "7 Harbour Lane", addressLocality: "Ostrand" }, neighbourhood: "Saltmarsh", telephone: "555-0306", openingHours: ["Mo-Fr 08:00-21:00", "Sa 09:00-19:00", "Su 10:00-16:00"], inNetwork: true }], insurancePlan: "Northlight Plus" },
    },
  ],
} satisfies Record<string, readonly ToolExample[]>;
