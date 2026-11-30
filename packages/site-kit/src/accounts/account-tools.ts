import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { CODE_ATTEMPTS } from "../accounts-schema.js";
import type { CallerScope } from "../doors/caller.js";
import { ownerOf, signedIn } from "../doors/signed-in.js";
import { SIGN_IN_TOOLS, signInHandlers, type SignInToolsDeps } from "../doors/sign-in-tools.js";
import { SIGN_IN_REQUIRED_CODE } from "../doors/sign-in.js";
import { DomainError } from "../domain-error.js";
import { refusalBody } from "../refusal.js";
import { EVERY_PAGE, type ToolHints, type ToolRegistry } from "../tool-registry.js";
import type { AccountReader } from "./profiles.js";

/** The account tools every cuj-v2 site carries besides the payment ones: the five of signing up and in, and `get_account`. */
export const ACCOUNT_TOOLS = [...SIGN_IN_TOOLS, "get_account"] as const;

export type AccountToolsDeps = SignInToolsDeps & {
  /** The site's account read, ledgered: `doors.ledgered(new Accounts(…), ACCOUNT_LEDGER)`. */
  account: AccountReader;
  /** The page kinds that register these through WebMCP; default every page: an account is site-wide. */
  pages?: readonly string[];
};

const CHANGES: ToolHints = { readOnly: false, destructive: false, idempotent: false };
const SETS: ToolHints = { readOnly: false, destructive: false, idempotent: true };
const READS: ToolHints = { readOnly: true, destructive: false, idempotent: true };

/** An account's shape, for a tool's `output`. A factory, as every shared shape is. */
export const accountShape = () => ({
  email: z.string(),
  name: z.string(),
  phone: z.string().nullable(),
  birthDate: z.string().nullable().describe("YYYY-MM-DD"),
  address: z.object({ line1: z.string(), city: z.string(), postcode: z.string() }).nullable(),
  household: z
    .array(z.object({ name: z.string(), relation: z.string(), birthDate: z.string().describe("YYYY-MM-DD") }))
    .optional()
    .describe("the people the account holder lives with, on a site that keeps them"),
});

/**
 * The account tools of a cuj-v2 site, each with its full metadata: the five sign-in tools, doing exactly what the
 * older sites' do (one set of handlers, `signInHandlers`) and saying what they are, and `get_account`, the profile
 * of whoever is signed in. None takes an email as proof of who is asking: the sign-in tools take the email an account
 * is made or opened with, and `get_account` takes nothing.
 *
 * The code a sign-up mails is read in the workspace inbox, which shows a person's own mail and mail to an address
 * new to the workspace; mail to anyone else the workspace already has is theirs alone.
 */
export function registerAccountTools<C extends { workspaceId: string }>(tools: ToolRegistry<C>, d: AccountToolsDeps): ToolRegistry<C> {
  const pages = d.pages ?? [EVERY_PAGE];
  const run = signInHandlers<C>(d, { signedUp: (email) => `a verification code was mailed to ${email}: read it in the workspace inbox, then call verify_email` });
  return tools
    .register({
      name: "sign_up",
      title: "Sign up",
      description: "Create an account on this site. A 6-digit verification code is mailed to the email address; the workspace inbox shows your own mail and mail to any address new to the workspace. Then call verify_email. Signing up again with an email that is not verified yet mails a new code, and the earlier one stops working.",
      effect: "account",
      hints: CHANGES,
      errors: ["BAD_EMAIL", "WEAK_PASSWORD", "EXISTS"],
      pages,
      // The rules refuse a bad email or a short password with a reason code (BAD_EMAIL, WEAK_PASSWORD): the schema does not get there first.
      input: { name: z.string().describe("the account holder's name"), email: z.string().describe("the email address the account is for"), password: z.string().describe("8 characters or more") },
      output: { email: z.string(), verified: z.boolean(), next: z.string() },
      handler: run.signUp,
    })
    .register({
      name: "verify_email",
      title: "Verify email",
      description: `Verify a new account's email address with the 6-digit code mailed to it at sign-up. Then call sign_in. A code can be tried ${CODE_ATTEMPTS} times; after that only a new code works, which signing up again sends.`,
      effect: "account",
      hints: CHANGES,
      errors: ["BAD_CODE", "NO_CODE", "TOO_MANY_ATTEMPTS"],
      pages,
      input: { email: z.string().describe("the email address that signed up"), code: z.string().describe("the 6-digit code from the verification mail") },
      output: { email: z.string(), verified: z.boolean(), next: z.string() },
      handler: run.verifyEmail,
    })
    .register({
      name: "sign_in",
      title: "Sign in",
      description: "Sign in to a verified account. The sign-in stays with this connection (or, in a browser, with the site's pages), and the site's other tools then act as the account.",
      effect: "account",
      hints: SETS,
      errors: ["BAD_CREDENTIALS", "UNVERIFIED", "NO_SESSION"],
      pages,
      input: { email: z.string().describe("the account's email address"), password: z.string().describe("the account's password") },
      output: { signedIn: z.boolean(), email: z.string() },
      handler: run.signIn,
    })
    .register({
      name: "sign_out",
      title: "Sign out",
      description: "Sign out of the account this connection (or browser) is signed in to.",
      effect: "account",
      hints: SETS,
      errors: [],
      pages,
      input: {},
      output: { signedIn: z.boolean() },
      handler: run.signOut,
    })
    .register({
      name: "whoami",
      title: "Who is signed in",
      description: "Whether this connection (or browser) is signed in, and to which account.",
      effect: "read",
      hints: READS,
      errors: [],
      pages,
      input: {},
      output: { signedIn: z.boolean(), email: z.string().optional() },
      handler: run.whoami,
    })
    .register({
      name: "get_account",
      title: "Get account",
      description: "The profile of the account that is signed in: name, email, phone, date of birth and address, and the people of the household where the site keeps them.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE],
      pages,
      input: {},
      output: accountShape(),
      handler: async (_a, c) => accountOr404(d.account, c.workspaceId, await signedIn(d.callers)),
    });
}

async function accountOr404(account: AccountReader, ws: string, email: string) {
  const found = await account.getAccount(ws, email);
  if (!found) throw new DomainError("NOT_FOUND", `no account ${email}`, 404);
  return found;
}

/**
 * `GET /api/v1/account`: the signed-in account's profile, as `get_account` answers it. The verifier names the account
 * it reads (`?email=`); a visitor reads their own and no one else's.
 */
export function registerAccountRoutes(app: FastifyInstance, d: { account: AccountReader; callers: CallerScope }): void {
  app.get("/api/v1/account", async (req, reply) => {
    try {
      return await accountOr404(d.account, req.workspaceId, await ownerOf(d.callers, (req.query as { email?: string }).email));
    } catch (err) {
      // A request by nobody (SignInRequired) is the door's to answer.
      if (!(err instanceof DomainError)) throw err;
      return reply.code(err.status).send(refusalBody({ code: err.code, message: err.message, status: err.status, retryable: err.retryable }));
    }
  });
}
