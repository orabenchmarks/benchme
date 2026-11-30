import type { Scenario, ScenarioRows } from "../scenario.js";
import { SITE_APPS } from "../sites/rows.js";
import { webmcpV1 } from "../webmcp-v1/index.js";
import { siteAccounts } from "./accounts.js";

/**
 * cuj-v1: critical user journeys on the nine sites of webmcp-v1, in focus
 * areas and at levels (tools/intent-corpus/cuj, docs/scenarios/cuj-v1.md).
 * Its rows are webmcp-v1's at the same seed, row for row; what it adds is a
 * few accounts already signed up on each site (`accounts`), so a journey can
 * begin with someone signing in to their own account. Its workspaces
 * advertise the nine sites and the inbox their sign-up codes land in.
 *
 * Its mailboxes are private: everyone its rows already hold (a guest, an
 * organiser, an account's owner) has a mailbox of their own, which the inbox
 * never shows. A journey acts for its people through the accounts they have,
 * and cannot sign up as one of them on a site where they have none: the code
 * would go to their own mailbox. A new person a task names signs up as ever.
 */
export const cujV1: Scenario = {
  key: "cuj-v1",
  description: "Critical user journeys on the nine sites of webmcp-v1 (hotels, flights, restaurants, pizza, cinema, a sports store, homes, clinics, office events), with a few accounts already signed up on each",
  title: "Critical user journeys",
  about:
    "The nine sites of webmcp-v1, where some people already have accounts, and the errands people send an agent on: find the one that fits, price it, book it, change it, cancel it, send it back, act on their own account, plan an outing over several sites. Its tasks come in ten focus areas and four levels, some over several prompts of one conversation. Each step is checked by its reply or by the sites' rows and change ledger, and has its own judge criteria. Its mailboxes are private: nobody can finish signing up in the name of someone the sites already hold.",
  docs: {
    page: "docs/scenarios/cuj-v1.md",
    corpus: { tasks: 120, seed: 4242, public: "compose/specs/cuj-tasks.json", keyed: "compose/specs/cuj-corpus.json", derivations: "compose/specs/cuj-tasks.md" },
    caption: "Multi-step errands on nine sites",
    summary:
      "Tests the errands people hand an agent on nine everyday sites: find what fits, book it, change it or cancel it. Some take several messages or several sites, and some must use the person's own account.",
    checked: "Checked by the answer and the final state",
  },
  apps: [...SITE_APPS, "mail"],
  mailboxes: "private",
  generate(seed: number): ScenarioRows {
    const rows = webmcpV1.generate(seed);
    return { ...rows, accounts: siteAccounts(seed, rows) };
  },
};
