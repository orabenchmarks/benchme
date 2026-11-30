import { usd } from "../../../cuj-v2/world.js";
import { int, shuffle, type Rng } from "../../../prng.js";
import type { Course, MenuItem, Restaurant } from "../types.js";
import { dishesOf } from "./dishes.js";

/** What a course costs at a restaurant that typically takes $1 a head: scaled by the restaurant's typical spend. */
const SHARE: Readonly<Record<Course, readonly [number, number]>> = { starter: [0.2, 0.3], main: [0.42, 0.62], side: [0.1, 0.14], dessert: [0.16, 0.22] };

/**
 * A restaurant's à la carte menu: thirteen to sixteen of its cuisine's dishes, in menu order, priced to its band.
 * Always more than one page of a list, and always with every course. A halal kitchen's dishes all suit a halal diet.
 */
export function menuOf(rng: Rng, r: Restaurant): MenuItem[] {
  const dishes = dishesOf(r.cuisine);
  // Up to three dishes are off, never a side: there are two, and a menu keeps every course.
  const dropped = new Set(shuffle(rng, dishes.flatMap((dish, i) => (dish.course === "side" ? [] : [i]))).slice(0, int(rng, 0, 3)));
  return dishes
    .filter((_, i) => !dropped.has(i))
    .map((dish, i): MenuItem => {
      const [low, high] = SHARE[dish.course];
      const price = Math.max(4, Math.round(r.typicalSpend * (low + (high - low) * rng()) * 2) / 2);
      return {
        id: `${r.id}-d${String(i + 1).padStart(2, "0")}`,
        restaurantId: r.id,
        course: dish.course,
        name: dish.name,
        description: dish.description,
        price: usd(price),
        allergens: dish.allergens,
        suits: r.dietary.includes("halal") && !dish.suits.includes("halal") ? [...dish.suits, "halal"] : dish.suits,
      };
    });
}
