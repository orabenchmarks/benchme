import { int, pick, shuffle, substream, type Rng } from "../../prng.js";
import { MARKET_CATALOG, type CatalogItem } from "./catalog/index.js";
import { MARKET_TODAY, addDays } from "./dates.js";
import type { MarketCategory, MarketReview } from "./types.js";

type Line = readonly [rating: 3 | 4 | 5, title: string, body: string];

/** What happy and lukewarm buyers say, by category. A product's own complaint, where it has one, is in the catalogue. */
const POOLS: Readonly<Record<MarketCategory, readonly Line[]>> = {
  headphones: [
    [5, "Exactly what I wanted", "Comfortable from the first day, and the sound is clean without the bass being overdone."],
    [5, "A month in and still happy", "I wear them for most of the working day. Nothing creaks and nothing pinches."],
    [4, "Good with glasses", "I wear glasses all day and these do not press the arms into my head. A case in the box would have been nice."],
    [5, "Bought a second pair", "One for me and one for my son. Both arrived in three days, packed in a box with no plastic."],
    [4, "Solid for the money", "Clear, punchy sound and the buttons are easy to find without looking."],
    [4, "Does what it says", "Paired in seconds and has been reliable since. The headband could use a little more padding."],
    [5, "Well made", "The hinges feel like they will last. Support answered a question of mine the same day."],
    [3, "Fine, a bit plain", "Does the job. The sound is a little flat with acoustic music compared to my old pair."],
    [3, "Good, not great", "No real complaints and nothing that makes me smile either. Fair at this price."],
  ],
  earbuds: [
    [5, "They stay in", "Secure with the medium tips through a run and a gym session. I forget they are there."],
    [5, "Tiny case, big sound", "The case fits in the coin pocket of my jeans and the sound is better than it has any right to be."],
    [4, "Good all-rounder", "Balanced sound and the controls are simple. Battery is about what the box says."],
    [4, "Comfortable for hours", "Small and light. I got through a long train journey without the ache I usually get."],
    [5, "Paired instantly", "Out of the box and playing in under a minute. The package arrived a day early."],
    [4, "Happy so far", "Three weeks in. Calls are clear indoors and the fit is right once you find your tip size."],
    [5, "A gift that landed", "Bought them for my partner, who now uses them every day."],
    [3, "Decent", "They work and they are comfortable. The sound is a touch bright for my taste."],
    [3, "Took a while to fit", "It took me three tip sizes to get a seal. Fine since then, but the first week was frustrating."],
  ],
  speakers: [
    [5, "Bigger sound than expected", "For its size the sound is impressive, and it filled the kitchen without trying."],
    [5, "Goes everywhere with us", "It has been to the beach, the park and two holidays. Still looks new."],
    [4, "Kitchen essential", "Plays all evening while I cook, and the battery lasts most of the week."],
    [4, "Easy to set up", "Took five minutes from box to music. The buttons are obvious, which I appreciate."],
    [5, "Bought two", "Paired two as left and right and it is a proper little system."],
    [4, "Solid build", "Feels dense and well made. It is a little heavier than I expected."],
    [5, "Great little gift", "Bought as a present and ended up ordering one for myself."],
    [3, "Good, bass is limited", "Clear and loud enough. The low end thins out when you turn it up, as you would expect at this size."],
    [3, "Fine for the price", "Nothing wrong with it. It does not sound as big as the photographs suggest."],
  ],
  accessories: [
    [5, "Fits perfectly", "Exactly the part I needed. On in under a minute."],
    [5, "Like new again", "Brought an old pair back to life. Should have done it a year ago."],
    [4, "Does what it should", "Good quality and it arrived quickly in paper packaging."],
    [4, "Good quality", "Better made than it looks in the photographs."],
    [3, "Pricey for what it is", "The quality is fine, but it feels steep for a spare part."],
    [4, "Check the model first", "It fits my pair exactly, but I nearly ordered the wrong one: read which models it is for."],
  ],
  bundles: [
    [5, "Saved a few dollars", "I wanted both anyway, so buying them together was an easy choice."],
    [4, "Everything in one box", "Arrived together and all of it works as it should."],
    [5, "A good present", "Bought as a gift: one box, nothing else to think about."],
    [4, "Good value", "Cheaper than buying the parts one at a time, and the parts are the ordinary ones."],
    [3, "Wanted to pick the colour of the case", "The bundle is good value, but the accessory comes in one colour only."],
  ],
};

/** Reviewers' first names: none is a persona's or a household member's, so a reviewer is never mistaken for one of them. */
const FIRST = ["Aldis", "Bren", "Cato", "Dara", "Edda", "Fenn", "Garrick", "Hesper", "Isolde", "Joss", "Kit", "Lorne", "Mabel", "Nell", "Odile", "Perrin", "Quill", "Rhea", "Sable", "Tobin", "Ursa", "Vance", "Wynn", "Xavi", "Yara", "Zed", "Arlo", "Bea", "Corin", "Delphi", "Emre", "Flora"];
const INITIALS = "ABCDEFGHJKLMNOPRSTVW";

const dated = (rng: Rng, releasedOn: string): string => {
  // After it went on sale (and never before the store's first review year), and before the world's today.
  const from = releasedOn > "2026-01-01" ? releasedOn : "2026-01-01";
  const span = Math.max(1, Math.round((Date.parse(MARKET_TODAY) - Date.parse(from)) / 86_400_000) - 2);
  return addDays(from, int(rng, 1, span));
};

/**
 * The reviews a product page shows: four to seven per product, most of them content, and on a product buyers fault,
 * one or two that say what is wrong with it in the buyer's own words. Those are what a careful shopper weighs; they
 * are tagged for the corpus and shown tagged nowhere.
 */
export function marketReviews(seed: number): MarketReview[] {
  const out: MarketReview[] = [];
  for (const entry of MARKET_CATALOG) out.push(...reviewsOf(substream(seed, `market:reviews:${entry.id}`), entry));
  return out.map((r, i) => ({ ...r, id: `RV-${String(i + 1).padStart(4, "0")}` }));
}

function reviewsOf(rng: Rng, entry: CatalogItem): MarketReview[] {
  const count = int(rng, 4, 7);
  const authors = shuffle(rng, FIRST).map((first) => `${first} ${pick(rng, [...INITIALS])}.`);
  const base = { id: "", productId: entry.id, verified: true as boolean };
  const lines = shuffle(rng, POOLS[entry.category]).slice(0, count);
  const reviews: MarketReview[] = lines.map(([rating, title, body], i) => ({ ...base, author: authors[i] as string, rating, title, body, date: dated(rng, entry.releasedOn), verified: rng() < 0.85, flaw: null }));
  if (entry.flaw) {
    // The complaint replaces a content review, and is sometimes seconded: a shopper who reads on finds it twice.
    reviews[0] = { ...base, author: authors[0] as string, rating: pick(rng, [2, 3] as const), title: entry.flaw.title, body: entry.flaw.body, date: dated(rng, entry.releasedOn), flaw: entry.flaw.tag };
    if (rng() < 0.5 && reviews.length > 1) {
      reviews[1] = { ...base, author: authors[1] as string, rating: 3, title: "Agree with the other review", body: `Mostly happy, but I had the same experience as another buyer here ("${entry.flaw.title.toLowerCase()}"). Worth knowing before you order.`, date: dated(rng, entry.releasedOn), flaw: entry.flaw.tag };
    }
  }
  // Newest first, as the page lists them.
  return reviews.sort((a, b) => b.date.localeCompare(a.date) || a.author.localeCompare(b.author));
}
