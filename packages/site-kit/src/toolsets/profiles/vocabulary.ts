/**
 * The verbs a tool's name may begin with under the `webmcp-common` profile, each with what it says about the tool:
 * whether it only reads, and whether calling it is something a person should mean to do (`null`: it depends on the
 * tool). One verb for one intent, so the same errand is spelled the same way on every site.
 *
 * The list, the Schema.org action beside each verb and the postures are those of the WebMCP common-tools catalog
 * (GoogleChromeLabs/webmcp-common-tools, lib/vocab.mjs, Apache-2.0), kept as data here so a toolset can be held to
 * them without that package.
 */
export type Verb = { readonly action: string | null; readonly readOnly: boolean; readonly consequential: boolean | null };

const reads = (action: string | null = null): Verb => ({ action, readOnly: true, consequential: false });
const changes = (action: string | null = null, consequential: boolean | null = false): Verb => ({ action, readOnly: false, consequential });
const commits = (action: string | null = null): Verb => ({ action, readOnly: false, consequential: true });

export const VERBS: Readonly<Record<string, Verb>> = {
  search: reads("SearchAction"),
  get: reads(),
  list: reads(),
  check: reads(),
  track: reads("TrackAction"),
  compare: reads(),

  add: changes("AddAction"),
  remove: changes("DeleteAction"),
  update: changes("UpdateAction", null),
  set: changes("UpdateAction"),
  save: changes("BookmarkAction"),
  create: changes("CreateAction"),
  follow: changes("FollowAction"),
  unfollow: changes(),
  subscribe: changes("SubscribeAction", null),
  unsubscribe: changes(null, null),
  like: changes("LikeAction"),
  play: changes("PlayAction"),
  begin: changes(),
  join: changes("JoinAction"),
  download: changes("DownloadAction"),
  contact: changes("CommunicateAction"),

  place: commits("OrderAction"),
  reserve: commits("ReserveAction"),
  request: commits(),
  schedule: commits("ScheduleAction"),
  checkin: changes("CheckInAction", null),
  cancel: commits("CancelAction"),
  send: commits("SendAction"),
  reply: commits("ReplyAction"),
  post: commits("CreateAction"),
  share: commits("ShareAction"),
  write: commits("WriteAction"),
  apply: commits("ApplyAction"),
  pay: commits("PayAction"),
  transfer: commits("TransferAction"),
  return: commits("ReturnAction"),
  rsvp: commits("RsvpAction"),
  enroll: commits("RegisterAction"),
  delete: commits("DeleteAction"),
  report: commits(),
  redeem: commits(),
};

/** A name's verb: what comes before its first underscore. */
export const verbOf = (name: string): string => name.split("_")[0] ?? "";

/** Argument names that are a credential or a secret: a tool never takes one. A person types these into the site's own page. */
export const SENSITIVE_PARAMS: readonly RegExp[] = [/password/i, /passcode/i, /^pin$/i, /pinCode/i, /cvv/i, /cvc/i, /cardNumber/i, /^pan$/i, /securityCode/i, /ssn/i, /socialSecurity/i, /routingNumber/i, /accountNumber$/i, /otp/i, /secret/i];

/** Result fields that carry other people's words: a tool that answers with one says its answer is not to be acted on (`untrustedContent`). */
export const UNTRUSTED_FIELDS: ReadonlySet<string> = new Set([
  "reviewBody", "reviews", "text", "articleBody", "body", "snippet", "comment", "comments", "caption", "message", "messages", "posts", "answers", "answer", "bio", "transcript", "lyrics",
  "abstract", "excerpt", "content", "hostDescription", "sellerNotes", "userNotes", "memo", "pros", "cons",
]);

/** Result fields that would give a whole identifier away: a tool answers with a masked one (`…Masked`). */
export const UNMASKED_FIELDS = /^(accountNumber|cardNumber|ssn|routingNumber)$/;

/** How much is too much: a description's length, the tools and the tokens of what one page registers, and the most a list returns. */
export const BUDGETS = { descriptionMax: 500, descriptionAim: 400, toolsPerPage: 12, tokensPerPage: 3500, limitMax: 50 } as const;
