import { TICKETS_TICKET_TYPE_DEFS, type TicketsTicketType } from "@benchme/scenarios";
import { date, esc, money, type Html } from "@benchme/site-ui";
import type { OrderView } from "../services/box-office.js";
import { FORMAT_LABEL } from "./parts.js";

/**
 * E-tickets: one a place, each with a drawn door code. The code is the site's own pattern (a grid of squares worked
 * out from the order and the place), not a barcode or QR standard: it is what the door's own reader is shown.
 */

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** A door code: 17 × 17 squares, mirrored left to right like a printed stamp, with a solid frame and a gap round it. */
export function doorCode(seed: string, size = 120): Html {
  const n = 17;
  const cell = 6;
  let state = hash(seed) || 1;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  const rects: string[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < Math.ceil(n / 2); x++) {
      const corner = (x < 3 && y < 3) || (x < 3 && y > n - 4);
      const on = corner ? (x === 1 && (y === 1 || y === n - 2)) || x === 0 || y === 0 || y === n - 1 || x === 2 || y === 2 || y === n - 3 : next() > 0.52;
      if (!on) continue;
      rects.push(`M${(x + 2) * cell} ${(y + 2) * cell}h${cell}v${cell}h-${cell}z`);
      if (x !== n - 1 - x) rects.push(`M${(n - 1 - x + 2) * cell} ${(y + 2) * cell}h${cell}v${cell}h-${cell}z`);
    }
  }
  const box = (n + 4) * cell;
  return `<svg class="tk-code" viewBox="0 0 ${box} ${box}" width="${size}" height="${size}" role="img" aria-label="Door code"><rect width="${box}" height="${box}" rx="8" fill="#fff"/><path d="${rects.join("")}" fill="#0B0B10"/></svg>`;
}

/** The places of an order as tickets: a seat ("Row F, seat 7") or a standing place. */
export function ticketsOf(order: OrderView): Html {
  const s = order.showing;
  const live = order.status === "confirmed" && order.upcoming && s.status !== "cancelled";
  return `<ol class="tk-etickets">${order.tickets
    .map((t, i) => {
      const seat = t.seat ? /^([A-Z]+)(\d+)$/.exec(t.seat) : null;
      const place = seat ? `<span class="tk-et__place"><span><small>Row</small>${esc(seat[1] as string)}</span><span><small>Seat</small>${esc(seat[2] as string)}</span></span>` : `<span class="tk-et__place tk-et__place--standing"><span><small>Standing</small>${esc(t.area ?? "")}</span></span>`;
      const type = TICKETS_TICKET_TYPE_DEFS[t.type as TicketsTicketType]?.label ?? t.type;
      return `<li class="tk-et${live ? "" : " tk-et--void"}"><div class="tk-et__main"><p class="tk-et__brand">Orrowen · Ticket ${i + 1} of ${order.tickets.length}</p><p class="tk-et__title">${esc(order.event.title)}</p>
<p class="tk-et__when">${esc(date(s.date, "full"))} · <strong>${esc(s.time)}</strong> · doors ${esc(s.doorsTime)}</p><p class="tk-et__where">${esc(s.venue.name)}, ${esc(s.venue.city)} · ${esc(s.screen)} · ${esc(FORMAT_LABEL[s.format] ?? s.format)}</p>
<div class="tk-et__row">${place}<span class="tk-et__type"><small>Ticket</small>${esc(type)} · ${esc(t.tier)}</span><span class="tk-et__price"><small>Price</small>${esc(money(t.price, { cents: true }))}</span></div></div>
<div class="tk-et__stub">${live ? doorCode(`${order.id}:${t.seat ?? `${t.area}:${i}`}:${s.id}`, 112) : `<span class="tk-et__void">${order.status === "refunded" ? "Refunded" : s.status === "cancelled" ? "Cancelled" : "Used"}</span>`}<p class="tk-et__ref">${esc(order.id)}-${String(i + 1).padStart(2, "0")}</p></div></li>`;
    })
    .join("")}</ol>`;
}
