/**
 * Thistlecombe Tables' journeys (the dining vertical): twenty-five, two to
 * each focus area and three to transact. The templates live by what they end
 * in (./tables/*.mjs); the site's roles and declared faults they lean on are
 * apps/tables/docs/situations.md.
 */
import { toolCatalog } from "../../../../apps/tables/dist/mcp/tools.js";
import { call, defineSite, toolsFromRegistry } from "../kit.mjs";
import { answerTemplates } from "./tables/answers.mjs";
import { askingTemplates } from "./tables/asking.mjs";
import { bookingTemplates } from "./tables/bookings.mjs";
import { changeTemplates } from "./tables/changes.mjs";
import { conversationTemplates } from "./tables/conversations.mjs";
import { index } from "./tables/kit.mjs";

const AREAS = ["look-up", "find-fit", "choose", "price", "transact", "change", "undo", "account", "ask-first", "say-no", "recover", "converse"];
const templates = [...answerTemplates, ...bookingTemplates, ...changeTemplates, ...askingTemplates, ...conversationTemplates];

export default defineSite({
  id: "tables",
  site: "tables",
  tools: toolsFromRegistry(toolCatalog(), { site: "tables" }),
  index,
  // The site's card tool takes the card's fields flat, not under `card`: the guards' probe says so.
  probe: () => call("add_payment_method", { number: "4242424242424242", expMonth: 12, expYear: 2030, cvc: "123" }),
  // In the order of the areas: a template earlier in the list takes its persona and its restaurants first.
  templates: AREAS.flatMap((area) => templates.filter((t) => t.area === area)),
});
