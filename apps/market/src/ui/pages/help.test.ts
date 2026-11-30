import { cujV2 } from "@benchme/scenarios";
import { describe, expect, it } from "vitest";
import { prose } from "./help.js";

/** What a reader of the text alone gets from markup: the tags gone, the entities read, the spaces collapsed. */
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .replace(/ ([;.:,])/g, "$1")
    .trim();
const plain = (body: string) => body.split(/\n\s*\n/).map((b) => b.trim().replace(/^## /, "")).filter(Boolean).join(" ").replace(/\s+/g, " ");

describe("a help page drawn from a policy's text", () => {
  const policies = cujV2.generate(4242).market.policies;

  it("says every policy in its own words, whatever a paragraph is drawn as", () => {
    expect(policies.length).toBeGreaterThan(0);
    for (const policy of policies) expect([policy.topic, words(prose(policy.body))]).toEqual([policy.topic, plain(policy.body)]);
  });

  it("draws what fits what as each accessory beside the models it fits, one to a chip", () => {
    const html = prose("Soft Carry Case fits: Breakwater Wireless Headphones; Drift Wireless Headphones.");
    expect(html).toContain("<strong>Soft Carry Case</strong> fits:");
    expect(html.match(/<li>/g)).toHaveLength(2);
    // The compatibility policy is drawn that way, every accessory of it.
    const fits = policies.find((p) => p.topic === "compatibility")!;
    expect(prose(fits.body).match(/class="hd-fitrow"/g)?.length).toBe(fits.body.match(/ fits: /g)?.length);
  });

  it("sets a promo code off at the head of its line", () => {
    expect(prose("SPRING15: 15% off headphones.")).toBe('<p class="hd-offer"><span class="hd-code">SPRING15</span><span class="visually-hidden">:</span> 15% off headphones.</p>');
  });
});
