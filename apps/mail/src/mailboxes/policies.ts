import { inboxOwnersOf, mailboxesOf, type Mailboxes, type Scenario, type ScenarioRegistry } from "@benchme/scenarios";
import { heldAddressesOf } from "./held-addresses.js";
import { OWNED_INBOX_NOTE, PRIVATE_MAILBOXES_NOTE } from "./visibility.js";

/** What one kind of mailboxes (`Scenario.mailboxes`) keeps out of the workspace inbox: the addresses a seed stores, and what the inbox page says of it. */
export interface MailboxPolicy {
  held(scenario: Scenario, seed: number): string[];
  /** The one line the inbox page carries about the mail it does not show, where it holds any; "" for nothing to say. */
  note(scenario: Pick<Scenario, "inboxOwners">): string;
}

/**
 * One policy per kind, never a switch on it: a kind added to `MAILBOXES` does not compile until it has one here.
 * Only `private` generates the rows; a shared workspace's seed costs nothing.
 */
export const MAILBOX_POLICIES: Readonly<Record<Mailboxes, MailboxPolicy>> = {
  /** One inbox for everyone: nothing is held, every message is shown. */
  shared: { held: () => [], note: () => "" },
  /**
   * Everyone the rows hold has a mailbox of their own; any other address's mail is shown. The one exception is the
   * scenario's to declare (`Scenario.inboxOwners`): the people the workspace inbox belongs to are held nowhere, so
   * the inbox shows their mail although the rows hold them. A scenario that declares none (cuj-v1) holds everyone.
   */
  private: {
    held: (scenario, seed) => {
      const rows = scenario.generate(seed);
      const owners = new Set(inboxOwnersOf(scenario, rows));
      return heldAddressesOf(rows).filter((address) => !owners.has(address));
    },
    note: (scenario) => (scenario.inboxOwners ? OWNED_INBOX_NOTE : PRIVATE_MAILBOXES_NOTE),
  },
};

/**
 * The inbox page's line for a workspace of the scenario with `key`, from its mailboxes' policy. A scenario this
 * deployment no longer knows keeps the private line: whatever is held is still not shown.
 */
export function noteFor(scenarios: ScenarioRegistry, key: string | undefined, policies: Readonly<Record<Mailboxes, MailboxPolicy>> = MAILBOX_POLICIES): string {
  if (key === undefined || !scenarios.has(key)) return PRIVATE_MAILBOXES_NOTE;
  const scenario = scenarios.get(key);
  return policies[mailboxesOf(scenario)].note(scenario);
}
