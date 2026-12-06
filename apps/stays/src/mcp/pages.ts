/**
 * The kinds of page the site has. A page registers, through WebMCP, the tools whose `pages` name its kind and the
 * site-wide ones (search, the account tools): a tool for each thing a person can do on a page of that kind, and no
 * other. A stay's page reads the stay and its reviews and prices it; the review step prices it and makes the quote;
 * only the payment page books; the list of trips lists; a booking's own pages read it, price a change, change and
 * cancel it. A page that only links to another does none of what that other page does.
 */
export const PAGES = { home: "home", results: "results", stay: "stay", review: "review", payment: "payment", confirmation: "confirmation", bookings: "bookings", booking: "booking", account: "account", help: "help", auth: "auth" } as const;
