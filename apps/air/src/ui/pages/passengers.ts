import { air } from "@benchme/scenarios";
import { attrs, esc, field, flowLayout, href, icon, notice, panel, type Html, type PageCtx } from "@benchme/site-ui";
import { SLOT_LABEL, hiddenFields, slotKind, slotLabel, travelDate, type Draft } from "../draft.js";
import { dayYear, type Places } from "../parts.js";
import { bookSteps, mobileTotal, stepHref, tripRail, type Priced } from "./flow.js";

export interface PassengersData {
  places: Places;
  draft: Draft & { fare: air.FareFamilyId };
  /** The trip priced for the party as counted: the rail, and the account's membership when signed in. */
  preview: Priced & { loyalty: air.TripLoyalty | null };
  error?: string | undefined;
}

const AGES: Readonly<Record<ReturnType<typeof slotKind>, string>> = { adult: "12 or over on the day of travel", child: "2 to 11 on the day of travel", infant: "Under 2, on an adult's lap, no seat" };

/** One traveller's fields. The lead passenger's name starts as the account holder's, which they may change. */
function traveller(d: Draft, i: number, lead: string): Html {
  const t = d.travellers[i];
  if (!t) return "";
  const kind = slotKind(d, i);
  const p = `p${i + 1}`;
  const date = travelDate(d);
  const name = field({ label: "Full name, as on the passport or ID", name: `${p}name`, value: t.name || (i === 0 ? lead : ""), autocomplete: i === 0 ? "name" : "off", required: true });
  const born = field({ label: "Date of birth", name: `${p}born`, type: "date", value: t.born, required: true, max: date, hint: AGES[kind] });
  const help =
    kind === "infant"
      ? ""
      : `<label class="check tm-pax__wide"><input${attrs({ type: "checkbox", name: `${p}help`, value: "1", checked: t.help })}><span class="check__body"><span class="check__label">Needs assistance at the airport or on board</span><span class="check__detail">Free. A passenger who needs assistance does not sit in an exit row.</span></span></label>`;
  const adults = Array.from({ length: d.adults }, (_, a) => a);
  const lap =
    kind === "infant"
      ? `<div class="field tm-pax__wide"><label class="field__label" for="f-${p}lap">Travels on the lap of</label><select class="field__input field__select" id="f-${p}lap" name="${p}lap">${adults
          .map((a) => {
            const holder = d.travellers[a]?.name || (a === 0 ? lead : "");
            const infantIndex = i - d.adults - d.children;
            return `<option${attrs({ value: String(a + 1), selected: (t.lap ?? infantIndex + 1) === a + 1 })}>${esc(holder ? `${slotLabel(d, a)}: ${holder}` : slotLabel(d, a))}</option>`;
          })
          .join("")}</select><p class="field__hint">Each lap infant needs an adult of 16 or over of their own.</p></div>`
      : "";
  return panel({
    title: `${slotLabel(d, i)}${i === 0 ? " · lead passenger" : ""}`,
    aside: `<span class="tm-pax__badge">${esc(SLOT_LABEL[kind])}</span>`,
    body: `<div class="tm-pax__fields">${name}${born}${help}${lap}</div>`,
  });
}

export function passengersPage(ctx: PageCtx, d: PassengersData): Html {
  const draft = d.draft;
  const date = travelDate(draft);
  const lead = ctx.user?.name ?? "";
  const loyalty = d.preview.loyalty;
  const member = ctx.user
    ? `<div class="tm-member">${loyalty ? `<span class="tm-tier tm-tier--${esc(loyalty.tier)}">${esc(loyalty.tier === "gale" ? "Gale" : "Breeze")}</span>` : icon("user")}<p>Booking as <strong>${esc(ctx.user.name)}</strong>${loyalty ? `, Tallowmere Tailwind member <strong>${esc(loyalty.memberNumber)}</strong>. Your tier is in every price from here on.` : "."}</p></div>`
    : `<div class="tm-member">${icon("user")}<p>You can fill this in now; you sign in before you pay, and the trip is kept on your account. <a href="${esc(href(ctx.prefix, `/login?next=${encodeURIComponent(ctx.path)}`))}">Sign in now</a> to see your Tailwind price.</p></div>`;
  const keep = hiddenFields(draft, (key) => /^p\d+(name|born|help|lap)$/.test(key));
  const main = `${mobileTotal(d.preview)}${d.error ? notice({ tone: "error", title: "Check the passengers", body: `<p>${esc(d.error)}</p><p><a class="link" href="${esc(href(ctx.prefix, "/help/children-and-infants"))}">Children and infants</a> · <a class="link" href="${esc(href(ctx.prefix, "/help/special-requests"))}">What we arrange by phone</a></p>` }) : ""}${member}
<form class="tm-pax" method="get" action="${esc(href(ctx.prefix, "/book/seats"))}">${keep}
${draft.travellers.map((_, i) => traveller(draft, i, lead)).join("")}
<p class="tm-muted">Names must match the passport or ID each traveller flies with. A name can be corrected by up to three letters after booking; a trip cannot be passed to someone else.</p>
<div class="tm-step-actions"><button class="btn btn--lg tm-btn-sun" type="submit"><span>Continue to seats</span>${icon("arrow-right", "icon icon--sm")}</button><a class="link" href="${esc(stepHref(ctx, "Fare", draft))}">Back to fares</a></div></form>`;
  return `<div class="tm-flow">${flowLayout({ stepper: bookSteps(ctx, "Passengers", draft), title: "Who is flying?", intro: `Everyone on the booking, as on their passport or ID. Ages are counted on ${dayYear(date)}.`, main, rail: tripRail(ctx, d.places, d.preview, { named: false }) })}</div>`;
}
