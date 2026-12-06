import type { ZodError } from "zod";
import type { Refusal } from "../refusal.js";

/**
 * The standard codes an `envelope` toolset refuses with: a short list a client can act on without knowing the site.
 * They are the codes of the WebMCP common-tools catalog's error envelope (GoogleChromeLabs/webmcp-common-tools,
 * `common#/entities/ToolError`), so an agent that has met one site's refusals has met every site's.
 */
export const STANDARD_ERROR_CODES = ["NOT_FOUND", "INVALID_ARGUMENT", "AUTH_REQUIRED", "PERMISSION_DENIED", "OUT_OF_STOCK", "UNAVAILABLE", "CONFLICT", "RATE_LIMITED", "USER_ACTION_REQUIRED", "INTERNAL"] as const;
export type StandardErrorCode = (typeof STANDARD_ERROR_CODES)[number];

/** How one of a site's reason codes reads in the standard ones: the code, and the argument at fault when there is one. */
export type ErrorCodeEntry = { readonly code: StandardErrorCode; readonly field?: string };
/** A site's reason codes, each as the standard code it is answered with. */
export type ErrorCodeMap = Readonly<Record<string, ErrorCodeEntry>>;

/** The envelope: one standard code, words that say what to do next, whether asking again may work, and the site's own reason beside them. */
export type ErrorEnvelope = { error: { code: StandardErrorCode; message: string; retryable: boolean; field?: string; reason?: string } };

/**
 * The reason codes every site's kit raises (sign-in, quotes, payments, lists), in the standard codes. A site's own
 * map is laid over these (`{ ...KIT_ERROR_CODES, ...its own }`).
 *
 * A payment that did not go through is the person's to act on (another method, a new card on the site's own page):
 * USER_ACTION_REQUIRED. A quote or a hold that ran out or was used is no longer there to commit: UNAVAILABLE, and the
 * words say to read the price again.
 */
export const KIT_ERROR_CODES: ErrorCodeMap = {
  SIGN_IN_REQUIRED: { code: "AUTH_REQUIRED" },
  UNAUTHORIZED: { code: "AUTH_REQUIRED" },
  NOT_FOUND: { code: "NOT_FOUND" },
  BAD_CURSOR: { code: "INVALID_ARGUMENT", field: "cursor" },
  BAD_REQUEST: { code: "INVALID_ARGUMENT" },
  QUOTE_NOT_FOUND: { code: "NOT_FOUND" },
  QUOTE_EXPIRED: { code: "UNAVAILABLE" },
  QUOTE_USED: { code: "CONFLICT" },
  CARD_DECLINED: { code: "USER_ACTION_REQUIRED", field: "paymentMethodId" },
  CARD_EXPIRED: { code: "USER_ACTION_REQUIRED", field: "paymentMethodId" },
  INSUFFICIENT_FUNDS: { code: "USER_ACTION_REQUIRED", field: "paymentMethodId" },
  UNKNOWN_PAYMENT_METHOD: { code: "NOT_FOUND", field: "paymentMethodId" },
  BAD_CARD: { code: "USER_ACTION_REQUIRED", field: "paymentMethodId" },
  PAYMENT_REQUIRED: { code: "USER_ACTION_REQUIRED", field: "paymentMethodId" },
  TRY_AGAIN: { code: "UNAVAILABLE" },
};

/** What a refusal for want of a sign-in adds to the site's own words: the next move, which is the person's and is made on the site's page. */
export const SIGN_IN_NEXT = "The person signs in on this site's sign-in page; then make the call again.";

/**
 * A refusal of the site's, in the envelope: its reason code read through `codes` (a code they leave out is a
 * CONFLICT), its own words and reason kept. A refusal for want of a sign-in also says what to do about it: no tool
 * of an `envelope` set signs anybody in.
 */
export function envelopeOf(refusal: Refusal, codes: ErrorCodeMap): ErrorEnvelope {
  const entry = codes[refusal.code] ?? { code: "CONFLICT" as const };
  const message = entry.code === "AUTH_REQUIRED" ? `${refusal.message.replace(/[.\s]*$/, "")}. ${SIGN_IN_NEXT}` : refusal.message;
  return { error: { code: entry.code, message, retryable: refusal.retryable, ...(entry.field !== undefined ? { field: entry.field } : {}), reason: refusal.code } };
}

/**
 * Arguments that do not fit a tool's schema, in the envelope: what is wrong with up to three of them, and the first
 * one's name. Retryable: the same call with the argument put right is the next move.
 */
export function invalidArguments(error: ZodError): ErrorEnvelope {
  const issues = error.issues.slice(0, 3).map((issue) => {
    const at = issue.path.join(".");
    if (issue.code === "unrecognized_keys") return `${issue.keys.join(", ")}: not an argument of this tool`;
    return at ? `${at}: ${issue.message}` : issue.message;
  });
  const first = error.issues[0];
  const field = first?.code === "unrecognized_keys" ? first.keys[0] : first?.path[0];
  return { error: { code: "INVALID_ARGUMENT", message: issues.join("; "), retryable: true, ...(typeof field === "string" ? { field } : {}) } };
}

/** Something went wrong inside the site: said so, with nothing of what it was. */
export const internalError = (): ErrorEnvelope => ({ error: { code: "INTERNAL", message: "The site could not complete this action.", retryable: true } });
