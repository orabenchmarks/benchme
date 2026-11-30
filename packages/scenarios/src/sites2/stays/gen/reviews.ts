import { int, pick, shuffle, type Rng } from "../../../prng.js";
import { addDays } from "../dates.js";
import type { StaysProperty, StaysReview } from "../types.js";
import { REVIEW_AUTHORS } from "./places.js";

type Aspect = { applies: (p: StaysProperty) => boolean; good: readonly string[]; poor: readonly string[] };

/** What reviews talk about. An aspect is written about only where the property has it, so no review praises a pool that is not there. */
const ASPECTS: readonly Aspect[] = [
  { applies: () => true, good: ["The bed was the best I have slept in for months.", "Spotless room, fresh flowers, proper towels.", "Our room was bigger than the photos suggest."], poor: ["The room was smaller than we expected.", "The mattress had seen better days.", "The room could have been cleaner."] },
  { applies: () => true, good: ["The staff remembered our names by the second morning.", "Nothing was too much trouble at the desk.", "A warm welcome after a long journey."], poor: ["Check-in took a long time.", "Nobody at the desk when we arrived."] },
  { applies: (p) => p.setting.includes("quiet street"), good: ["So quiet at night we forgot we were in a city.", "A quiet street: we slept with the window open."], poor: ["Quiet, but a long walk back in the evening."] },
  { applies: (p) => p.setting.includes("lively at night"), good: ["Restaurants and bars on the doorstep.", "Right in the middle of things."], poor: ["Noisy until late at the weekend: bring earplugs.", "Street noise until after midnight."] },
  { applies: (p) => p.setting.includes("by the water") || p.setting.includes("near the port"), good: ["We watched the boats from the window.", "The walk along the water every morning made the trip."], poor: ["The view of the water is from the corridor, not the room."] },
  { applies: (p) => p.setting.includes("near the station"), good: ["Five minutes from the station with a suitcase.", "Ideal for an early train."], poor: ["You hear the first trains in the morning."] },
  { applies: (p) => p.extras.some((e) => e.id === "breakfast"), good: ["Breakfast is worth getting up for.", "Proper coffee and warm bread at breakfast."], poor: ["Breakfast was fine but not worth the price.", "Breakfast ran out of the good things by nine."] },
  { applies: (p) => p.amenities.includes("pool"), good: ["The pool was empty before breakfast: bliss.", "The children lived in the pool."], poor: ["The pool is smaller than it looks."] },
  { applies: (p) => p.amenities.includes("kitchen"), good: ["The kitchen had everything we needed to cook.", "Having a washing machine halfway through a trip is a gift."], poor: ["The kitchen was short of pans."] },
  { applies: (p) => p.amenities.includes("garden") || p.amenities.includes("terrace"), good: ["Evenings on the terrace with a glass of something.", "The garden is a small miracle in the middle of town."], poor: ["The terrace closes early."] },
  { applies: (p) => p.pets.allowed, good: ["They had a bowl of water out for the dog before we had our bags in.", "Truly dog-friendly, not just dog-tolerant."], poor: ["The pet fee felt steep for one night."] },
  { applies: (p) => p.stepFreeEntrance, good: ["Step-free from the street to the room, as promised.", "The accessible room was properly thought through."], poor: ["The lift is small for a wheelchair."] },
];

const TITLES_GOOD = ["Would come back tomorrow", "Exactly what we hoped for", "A real find", "Lovely stay", "Just right", "Better than the photos", "Our new regular"] as const;
const TITLES_MIXED = ["Good, with caveats", "Fine for a night or two", "Decent value", "Mostly good"] as const;
const TITLES_POOR = ["Not for us", "Expected more", "A disappointing stay"] as const;
const TRIPS = ["couple", "couple", "family", "solo", "business"] as const;

/**
 * The reviews of every property: 8 to 30 each, most recent first, with ratings scattered around how good the
 * property is. The property's score on every page is the mean of these (../search.ts `reviewStats`), so the number
 * and the reviews under it can never disagree.
 */
export function generateReviews(properties: readonly StaysProperty[], today: string, rngFor: (key: string) => Rng): StaysReview[] {
  const reviews: StaysReview[] = [];
  for (const p of properties) {
    const rng = rngFor(`reviews:${p.id}`);
    // How good the place is, 6.8 to 9.6: dearer places in a class tend higher, never by much.
    const quality = 6.8 + rng() * 2.8;
    const aspects = ASPECTS.filter((a) => a.applies(p));
    const days = shuffle(rng, Array.from({ length: 420 }, (_, i) => i + 2)).slice(0, int(rng, 8, 30)).sort((a, b) => a - b);
    for (const [i, ago] of days.entries()) {
      const rating = Math.max(2, Math.min(10, Math.round(quality + (rng() + rng() - 1) * 2.4)));
      const told = shuffle(rng, aspects).slice(0, int(rng, 2, 3));
      // A high rating is told in praise, a low one in complaint, and the ones between in one of each.
      const body = told.map((a, k) => pick(rng, rating >= 8 || (rating >= 6 && k === 0) ? a.good : a.poor)).join(" ");
      reviews.push({
        id: `${p.id}-r${String(i + 1).padStart(2, "0")}`,
        stayId: p.id,
        author: `${pick(rng, REVIEW_AUTHORS)} ${String.fromCharCode(65 + int(rng, 0, 25))}.`,
        trip: pick(rng, p.children.welcome ? TRIPS : TRIPS.filter((t) => t !== "family")),
        rating,
        title: pick(rng, rating >= 8 ? TITLES_GOOD : rating >= 6 ? TITLES_MIXED : TITLES_POOR),
        body,
        date: addDays(today, -ago),
      });
    }
  }
  return reviews;
}
