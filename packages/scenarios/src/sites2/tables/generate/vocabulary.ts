import type { AreaKind, Cuisine } from "../types.js";

/**
 * The restaurants' vocabulary. Every name is invented: a word a restaurant is called by, used once, in one of its
 * cuisine's two ways of naming a place.
 */
export const NAME_WORDS = [
  "Juniper", "Saffron", "Ember", "Quince", "Fennel", "Sorrel", "Damson", "Marrow", "Thimble", "Cinder", "Tallow", "Bramble", "Larder", "Nettle", "Barley", "Walnut",
  "Pepper", "Caraway", "Clove", "Mallow", "Tansy", "Yarrow", "Lovage", "Medlar", "Sloe", "Rowan", "Hazel", "Alder", "Wren", "Heron", "Plover", "Curlew",
  "Kestrel", "Otter", "Lantern", "Anvil", "Bellows", "Kiln", "Gantry", "Tiller", "Mooring", "Harbour", "Saltpan", "Millrace", "Cooper", "Chandler", "Fletcher", "Sawyer",
  "Tanner", "Wainwright", "Linden", "Aspen", "Birch", "Cedar", "Rush", "Reed", "Sedge", "Fern", "Moss", "Flint", "Slate", "Cobble", "Copper", "Pewter",
] as const;

/** How a cuisine names a place: `$` is the restaurant's word. */
export const NAME_PATTERNS: Readonly<Record<Cuisine, readonly [string, string]>> = {
  italian: ["Trattoria $", "Osteria $"],
  french: ["Bistro $", "Maison $"],
  japanese: ["Izakaya $", "$ Ramen Bar"],
  indian: ["$ Tiffin Room", "The $ Tandoor"],
  mexican: ["Cantina $", "Taqueria $"],
  greek: ["Taverna $", "$ Meze House"],
  thai: ["$ Thai Kitchen", "Baan $"],
  lebanese: ["$ Mezze House", "Beit $"],
  seafood: ["The $ Fish House", "$ Oyster Rooms"],
  steakhouse: ["$ Chophouse", "The $ Grill"],
  spanish: ["Bodega $", "$ Tapas Bar"],
  "plant-based": ["The $ Greenhouse", "$ Garden Kitchen"],
};

/** What a cuisine's kitchen is, and what it is known for: two of each, a restaurant takes one. */
export const CUISINE_COPY: Readonly<Record<Cuisine, { kitchens: readonly [string, string]; known: readonly [string, string] }>> = {
  italian: { kitchens: ["A neighbourhood Italian kitchen", "A wood-fired Italian dining room"], known: ["Pasta is rolled every morning and the list of wines leans north.", "Come for the ragu, stay for the tiramisu made to the owner's family recipe."] },
  french: { kitchens: ["A zinc-topped French bistro", "A candlelit French dining room"], known: ["The steak frites has not changed in years, and regulars would riot if it did.", "Classic cooking, a short cheese trolley and a cellar of small growers."] },
  japanese: { kitchens: ["A lively Japanese izakaya", "A calm Japanese noodle and grill house"], known: ["Small plates, charcoal skewers and a long list of sake.", "Broths simmer for a day and a half, and the counter fills first."] },
  indian: { kitchens: ["A bright Indian canteen", "A spice-forward Indian dining room"], known: ["Breads come blistered from the tandoor and the dal is on for a full day.", "Regional dishes, ground spices and a famous butter chicken."] },
  mexican: { kitchens: ["A loud, friendly Mexican cantina", "A Mexican grill with a mezcal shelf"], known: ["Tortillas are pressed to order and the salsas come in six heats.", "Tacos by the three, slow-braised meats and a long agave list."] },
  greek: { kitchens: ["A whitewashed Greek taverna", "A family-run Greek kitchen"], known: ["Fish is grilled whole and the meze keep coming.", "Slow lamb, sharp salads and honey from the family's own hives."] },
  thai: { kitchens: ["A fragrant Thai kitchen", "A Thai grill and curry house"], known: ["Curry pastes are pounded by hand and the heat is not turned down.", "Wok dishes, grilled fish and a sticky rice that sells out."] },
  lebanese: { kitchens: ["A generous Lebanese mezze house", "A Lebanese charcoal grill"], known: ["Tables fill with mezze before the grills arrive.", "Flatbreads from the oven, smoky aubergine and slow lamb."] },
  seafood: { kitchens: ["A bustling fish house", "A tiled oyster and seafood room"], known: ["The catch is chalked up at noon and gone by ten.", "Oysters on ice, whole fish on the bone and proper chips."] },
  steakhouse: { kitchens: ["A dark-wood chophouse", "A charcoal grill and steakhouse"], known: ["Beef is dry-aged in house and cut to order.", "Big cuts for sharing, sharp sauces and a serious red list."] },
  spanish: { kitchens: ["A tiled Spanish bodega", "A Spanish tapas bar"], known: ["Small plates, sherry by the glass and paella for two.", "Ham is carved at the bar and the tortilla is still warm."] },
  "plant-based": { kitchens: ["A plant-based kitchen", "A vegetable-led dining room"], known: ["Everything on the menu is vegan, and nobody misses a thing.", "Vegetables from two farms up the valley, cooked over fire."] },
};

export const SETTINGS = ["on a quiet corner", "up a flight of stairs", "behind a blue door", "facing the square", "under the railway arches", "beside the old market", "in a former print works", "at the end of a cobbled lane"] as const;
export const WATERFRONT_SETTINGS = ["right on the water", "with tables along the quay", "overlooking the boats"] as const;

export const STREETS = ["Alder Street", "Cooper's Row", "Gantry Lane", "Lantern Walk", "Mill Passage", "Quay Road", "Saltpan Steps", "Tanner's Yard", "Wharf Street", "Kiln Court", "Heron Place", "Bellows Lane"] as const;

/** A restaurant's own name for each kind of area, a few to choose from. */
export const AREA_NAMES: Readonly<Record<AreaKind, readonly string[]>> = {
  "dining-room": ["Dining room", "Main room", "The room"],
  terrace: ["Terrace", "Garden terrace", "Courtyard", "Quayside terrace"],
  bar: ["Bar", "The bar", "Bar stools"],
  counter: ["Chef's counter", "Kitchen counter"],
  "private-room": ["Private room", "The snug", "Cellar room"],
};

export const CLOSURE_REASONS = ["a private event", "a kitchen refit", "the team's day out", "a wedding party", "annual maintenance"] as const;

export const TASTING_NAMES = ["Tasting Menu", "Chef's Tasting", "Seven Plates", "Kitchen Table Menu"] as const;
export const SET_NAMES = ["Weekend Set Lunch", "Market Lunch", "Long Lunch"] as const;
export const PAIRING_NAMES = ["wine pairing", "matched drinks", "sake pairing"] as const;

/** What guests write on a booking. */
export const NOTES = ["", "", "", "A quiet table if possible", "Window table if you have one", "One guest is allergic to shellfish", "We will need a high chair", "Celebrating a promotion", "One guest uses a wheelchair"] as const;
