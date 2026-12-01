import { expect, test, type Page } from "@playwright/test";
// The rows a workspace is seeded with, from the scenarios' build (npm run build at the root first).
import { cujV2, staysFaultedIds, staysInventory, staysRoomsLeft } from "../../packages/scenarios/dist/index.js";

/**
 * Paying on Larchmere Stays in a real browser, with scripts on and with scripts off: with a saved card, and with a
 * card typed in under "another card". The payment form sends the new card's fields whichever card is chosen, so
 * none of them may be `required` in the markup (a browser refuses to send a form with an empty required field):
 * the kit's script makes them required only while "another card" is chosen, and without scripts the server says
 * what a card typed in lacks. Every test mints its own workspace on the running stack.
 *
 *   BASE=http://localhost:18100 OPERATOR_KEY=… npx playwright test payments.spec.ts
 */
const BASE = (process.env.BASE ?? "http://localhost:18100").replace(/\/$/, "");
const OPERATOR_KEY = process.env.OPERATOR_KEY ?? "dev-site-operator-key-0123456789abcdef";
const SEED = Number(process.env.SEED ?? 4242);
const CARD_LABELS = ["Card number", "Expiry month", "Expiry year", "Security code"];

const rows = cujV2.generate(SEED);
const s = rows.stays;
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Someone with an account whose first saved card goes through. */
const guest = rows.personas.find((p: { id: string; cards: { behaviour: string }[] }) => s.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok");

/** A room for two on the flexible rate, free for two nights, at a place no declared fault touches. */
function stayToBook() {
  const inventory = staysInventory(s.properties, s.nights, s.bookings);
  const faulted = staysFaultedIds(s);
  for (const stay of s.properties) {
    if (faulted.has(stay.id) || stay.kind === "apartment") continue;
    for (const room of stay.rooms) {
      if (room.maxAdults < 2 || !room.plans.includes("flexible")) continue;
      for (let day = 40; day < 160; day += 7) {
        const checkIn = addDays(rows.world.today, day);
        const checkOut = addDays(checkIn, 2);
        if (staysRoomsLeft(inventory, stay.id, room.id, checkIn, checkOut) > 0) return { stayId: stay.id, roomId: room.id, ratePlan: "flexible", checkIn, checkOut, adults: "2" };
      }
    }
  }
  throw new Error("the rows hold no room to book");
}
const booking = stayToBook();

/** A workspace of cuj-v2 of its own, and the site's address in it. */
async function mint(page: Page): Promise<string> {
  // Seeding every site of a workspace takes a while on a busy machine: longer than a click may.
  const res = await page.request.post(`${BASE}/api/workspaces`, { headers: { "x-benchme-operator-key": OPERATOR_KEY }, data: { scenario: "cuj-v2", seed: SEED }, timeout: 180_000 });
  expect(res.status(), await res.text()).toBe(201);
  return `${BASE}/w/${(await res.json()).id}/stays`;
}

/** Signs in on the site's own page, reviews the stay and continues to its payment page, as a guest does. */
async function toPayment(page: Page, site: string): Promise<void> {
  await page.goto(`${site}/login`);
  const accept = page.locator(".cookie-notice button[value=all]");
  if (await accept.isVisible()) await Promise.all([page.waitForLoadState("load"), accept.click()]);
  await page.getByLabel("Email", { exact: true }).fill(guest.email);
  await page.getByLabel("Password", { exact: true }).fill(guest.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"));
  await page.goto(`${site}/book?${new URLSearchParams(booking)}`);
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await page.waitForURL(/\/book\/pay\?quote=q_/);
}

const payButton = (page: Page) => page.getByRole("button", { name: /^Pay .+ and book$/ });
const cardField = (page: Page, label: string) => page.getByLabel(label, { exact: true });

for (const scripts of [true, false]) {
  test.describe(`with scripts ${scripts ? "on" : "off"}`, () => {
    test.use({ javaScriptEnabled: scripts });
    let errors: string[] = [];
    test.beforeEach(({ page }) => {
      errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
    });
    test.afterEach(() => expect(errors).toEqual([]));

    test("a saved card pays: the fields of the card not chosen stand in nobody's way", async ({ page }) => {
      await toPayment(page, await mint(page));
      await expect(page.getByRole("radio", { name: /Default/ })).toBeChecked();
      // Soft, so the payment is tried all the same: what a required field does to it is what this test is about.
      for (const label of CARD_LABELS) await expect.soft(cardField(page, label)).not.toHaveAttribute("required");
      await payButton(page).click();
      await expect(page).toHaveURL(/\/bookings\/LS-\d+\/confirmed$/);
      await expect(page.getByRole("heading", { name: "It's booked" })).toBeVisible();
    });

    test("a card typed in under another card pays", async ({ page }) => {
      await toPayment(page, await mint(page));
      await page.getByRole("radio", { name: /Another card/ }).check();
      // With scripts on, the fields are required while their choice is chosen; with scripts off, never.
      for (const label of CARD_LABELS) {
        if (scripts) await expect(cardField(page, label)).toHaveAttribute("required");
        else await expect(cardField(page, label)).not.toHaveAttribute("required");
      }
      await cardField(page, "Card number").fill("4242 4242 4242 4242");
      await cardField(page, "Expiry month").fill("12");
      await cardField(page, "Expiry year").fill("2030");
      await cardField(page, "Security code").fill("123");
      await payButton(page).click();
      await expect(page).toHaveURL(/\/bookings\/LS-\d+\/confirmed$/);
      await expect(page.getByText(/charged .+ to Visa ending 4242/)).toBeVisible();
    });

    test("another card with nothing typed is held back, by the browser or by the site, and nothing is booked", async ({ page }) => {
      await toPayment(page, await mint(page));
      await page.getByRole("radio", { name: /Another card/ }).check();
      await payButton(page).click();
      if (scripts) {
        // The browser keeps the form back and asks for the card's number: the page never leaves.
        await expect(page).toHaveURL(/\/book\/pay\?quote=q_/);
        expect(await cardField(page, "Card number").evaluate((el) => (el as HTMLInputElement).validity.valueMissing)).toBe(true);
        // Choosing a saved card again lets it go.
        await page.getByRole("radio", { name: /Default/ }).check();
        await expect(cardField(page, "Card number")).not.toHaveAttribute("required");
      } else {
        // The site answers with the form and says what is missing.
        await expect(page.getByText("Type the card's number, its expiry month and year and its security code, or choose one of your saved cards.")).toBeVisible();
        await expect(payButton(page)).toBeVisible();
      }
      await expect(page.getByRole("heading", { name: "It's booked" })).toHaveCount(0);
    });
  });
}
