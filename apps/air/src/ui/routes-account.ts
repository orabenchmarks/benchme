import { accountLayout, href, type Html, type PageCtx } from "@benchme/site-ui";
import type { FastifyInstance } from "fastify";
import type { Ui } from "./site.js";

const NAV = [
  { label: "My trips", href: "/trips", icon: "ticket" },
  { label: "Tailwind and credit", href: "/account", icon: "star" },
  { label: "Payment methods", href: "/account/payment-methods", icon: "card" },
] as const;

/** An account page's frame: the account's sections down the side, the page beside them. */
export function accountFrame(ctx: PageCtx, o: { title: string; intro?: string; current: string; main: Html; aside?: Html }): Html {
  return accountLayout({ title: o.title, ...(o.intro ? { intro: o.intro } : {}), ...(o.aside ? { aside: o.aside } : {}), nav: NAV.map((n) => ({ ...n, href: href(ctx.prefix, n.href) })), current: href(ctx.prefix, o.current), main: o.main });
}

export function registerAccountPages(_app: FastifyInstance, _ui: Ui): void {}
