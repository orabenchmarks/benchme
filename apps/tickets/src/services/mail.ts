import { TICKETS_TICKET_TYPE_DEFS } from "@benchme/scenarios";
import type { Mailer } from "@benchme/site-kit";
import { SITE_NAME } from "../site.js";
import type { OrderView } from "./box-office.js";

const usd = (amount: number) => `$${amount.toFixed(2)}`;
const places = (order: OrderView) => order.tickets.map((t) => `  ${t.seat ?? `Standing (${t.area})`}  ${TICKETS_TICKET_TYPE_DEFS[t.type].label}, ${t.tier}  ${usd(t.price)}`);

/** The showing an order is for, as a ticket states it: what, where, when, and who sits where. */
function ticket(order: OrderView): string[] {
  const s = order.showing;
  // What the door will ask for, for the ticket types this order has.
  const toBring = [...new Set(order.tickets.map((t) => TICKETS_TICKET_TYPE_DEFS[t.type].atTheDoor).filter((x): x is string => x !== null))];
  return [
    `${order.event.title} (${order.event.ageRule})`,
    `${s.venue.name}, ${s.venue.city} · ${s.screen}`,
    `${s.date} at ${s.time} · doors ${s.doorsTime}`,
    "",
    ...places(order),
    ...order.extras.map((e) => `  ${e.name} × ${e.quantity}  ${usd(e.total)}`),
    ...(toBring.length ? ["", "Bring with you:", ...toBring.map((x) => `  ${x}`)] : []),
  ];
}

/**
 * What Orrowen mails a buyer: their e-tickets when they buy, the new ones when they exchange, and a note of a
 * refund. Sent through the kit's mailer, so it lands in the workspace inbox, which shows a persona their own mail.
 */
export class TicketMail {
  constructor(private readonly mailer: Mailer) {}

  private send(ws: string, order: OrderView, subject: string, lines: string[]): Promise<void> {
    return this.mailer.deliver(ws, { to: order.email, subject, body: [...lines, "", `Order ${order.id} · ${SITE_NAME}`].join("\n") });
  }

  tickets(ws: string, order: OrderView): Promise<void> {
    return this.send(ws, order, `Your ${SITE_NAME} tickets: ${order.event.title} (order ${order.id})`, ["Your tickets are below. Show this email at the door.", "", ...ticket(order), "", `Paid: ${usd(order.paid)}`]);
  }

  exchanged(ws: string, order: OrderView, charged: number): Promise<void> {
    return this.send(ws, order, `Your ${SITE_NAME} tickets have changed (order ${order.id})`, ["Your order has been exchanged. These tickets replace the earlier ones, which no longer admit anyone.", "", ...ticket(order), "", `Charged for the exchange: ${usd(charged)}`]);
  }

  refunded(ws: string, order: OrderView): Promise<void> {
    return this.send(ws, order, `Your ${SITE_NAME} refund (order ${order.id})`, [`We have refunded ${usd(order.refund?.amount ?? 0)} to the card you paid with.`, "", `${order.event.title}, ${order.showing.date} at ${order.showing.time}: these tickets no longer admit anyone.`]);
  }
}
