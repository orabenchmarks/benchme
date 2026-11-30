import type { TicketsAgeRule, TicketsEventKind, TicketsTicketType } from "./types.js";

/**
 * A live event as the season is written. `run` says how it is put on: `nights` in a row at one venue for each of
 * `cities` stops (a tour is several stops of one night; a play is one stop of several nights), on a stage of `stage`.
 */
export interface TicketsLiveEntry {
  title: string;
  kind: Exclude<TicketsEventKind, "film">;
  genre: string;
  ageRule: Extract<TicketsAgeRule, "all-ages" | "14-with-adult" | "16+" | "18+">;
  runtimeMinutes: number;
  interval: boolean;
  performers: string[];
  tagline: string;
  synopsis: string;
  run: { stage: "hall" | "theatre"; cities: number; nights: number };
  /** The price of the dearest seated tier (or the terrace) on an ordinary night, in whole dollars. */
  top: number;
}

type Run = TicketsLiveEntry["run"];
const tour = (stage: Run["stage"], cities: number): Run => ({ stage, cities, nights: 1 });
const residency = (nights: number, stage: Run["stage"] = "theatre"): Run => ({ stage, cities: 1, nights });
const live = (kind: TicketsLiveEntry["kind"], title: string, genre: string, ageRule: TicketsLiveEntry["ageRule"], minutes: number, interval: boolean, run: Run, top: number, performers: string[], tagline: string, synopsis: string): TicketsLiveEntry => ({
  title, kind, genre, ageRule, runtimeMinutes: minutes, interval, performers, tagline, synopsis, run, top,
});

/** The season's live events: thirty invented acts, plays and shows. Every name here is made up. */
export const TICKETS_LIVE: readonly TicketsLiveEntry[] = [
  live("concert", "Calder Finch & the Low Tides: Harbour Lights Tour", "indie rock", "14-with-adult", 110, false, tour("hall", 3), 46, ["Calder Finch", "The Low Tides"], "The harbour-town five-piece on their biggest tour yet.", "Two hours of new songs and old favourites, with support from a local act at every stop."),
  live("concert", "Juno Marlowe: Paper Moon Sessions", "singer-songwriter", "all-ages", 95, false, tour("theatre", 2), 54, ["Juno Marlowe"], "One voice, one piano, one very long encore.", "An all-seated evening of songs from the Paper Moon record, played solo."),
  live("concert", "Brass Meridian", "funk and soul", "14-with-adult", 120, false, tour("hall", 2), 42, ["Brass Meridian"], "Eleven players. No ballads.", "The eleven-piece horn band brings its dance-floor set, played without a break."),
  live("concert", "Sable Arcade: Neon Requiem", "electronic", "16+", 100, false, tour("hall", 2), 48, ["Sable Arcade"], "Synths, strobes and a very loud choir.", "A full live production of the Neon Requiem album. Strobe lighting is used throughout."),
  live("concert", "Northbank Philharmonia: Winter Suites", "classical", "all-ages", 130, true, residency(2), 72, ["Northbank Philharmonia", "Ilse Ravensworth, conductor"], "Three suites for the last weeks of winter.", "The orchestra plays three winter suites with a guest soloist, in two halves."),
  live("concert", "Ironwake", "rock", "16+", 105, false, tour("hall", 3), 44, ["Ironwake"], "Loud since 2009.", "The four-piece plays its first album in full, then everything else."),
  live("concert", "Tallis & Thorn", "folk", "all-ages", 100, true, tour("theatre", 2), 38, ["Rhea Tallis", "Osric Thorn"], "Fiddle, guitar and two hundred years of songs.", "The duo's seated show of ballads and reels from the hill counties."),
  live("concert", "Lumen Varga: All Night Long", "club night", "18+", 240, false, residency(2, "hall"), 34, ["Lumen Varga"], "Four hours. One DJ. No requests.", "A late club night: doors at 21:00, music until one. Standing only on the floor."),
  live("concert", "The Wren Gardens Quartet: Strings by Candlelight", "classical", "all-ages", 85, false, tour("theatre", 3), 58, ["The Wren Gardens Quartet"], "Four players and four hundred candles.", "String quartets played by candlelight, without an interval."),
  live("concert", "Odalie Reyes: Songs from the Salt Coast", "jazz", "all-ages", 110, true, tour("theatre", 2), 62, ["Odalie Reyes", "The Salt Coast Trio"], "The voice of the coast, with her trio.", "Standards and originals from the singer's home coast, in two sets."),

  live("theatre", "Three Winters at Millbank", "drama", "14-with-adult", 150, true, residency(6), 58, ["The Millbank Company"], "One house. Three winters. Nobody leaves.", "A family play in three acts, each set in the same kitchen ten years apart."),
  live("theatre", "The Glass Orchard", "drama", "16+", 135, true, residency(5), 62, ["Leontyne Voss", "Marek Holloway"], "What grows when nobody is looking.", "A two-hander about a marriage, a greenhouse and a secret kept for thirty years. Contains strong language."),
  live("theatre", "Nobody Knocks at Number Nine", "farce", "14-with-adult", 125, true, residency(6), 48, ["The Lantern Row Players"], "Seven doors. One wrong visitor.", "A door-slamming farce about a dinner party that everyone arrives at on the wrong night."),
  live("theatre", "A Measure of Salt", "drama", "16+", 140, true, residency(5), 56, ["Thandi Okoro", "Fergus Crane"], "A debt weighed out grain by grain.", "A courtroom drama set in a salt-trading port. Contains scenes some may find upsetting."),
  live("theatre", "The Understated Death of Mr Finch", "mystery", "14-with-adult", 130, true, residency(5), 52, ["The Corn Exchange Rep"], "He died quietly. Everyone noticed.", "A country-house mystery in which every guest has an alibi and none of them is true."),
  live("theatre", "Moorside: A Musical", "musical", "all-ages", 155, true, residency(6), 68, ["The Moorside Company"], "A mill town finds its voice.", "A new musical about the summer a mill town's brass band went on strike."),
  live("theatre", "Paper Crown", "historical drama", "14-with-adult", 145, true, residency(5), 54, ["Giselle Farthing", "Stellan Iversen"], "Nine days a queen.", "A history play about the shortest reign the kingdom never recorded."),
  live("theatre", "Hearth and Thunder", "musical", "all-ages", 150, true, residency(6), 66, ["The Vessel Square Company"], "A storm, a ceilidh and a wedding nobody planned.", "A folk musical set over one stormy night in a harbour inn."),

  live("comedy", "Dessa Quarrington: Mostly Harmless Opinions", "stand-up", "16+", 100, true, tour("theatre", 3), 34, ["Dessa Quarrington"], "An hour and a bit of being wrong with confidence.", "The stand-up's new touring hour. Contains strong language."),
  live("comedy", "Rufus Akintola: Loud Librarian", "stand-up", "16+", 95, true, tour("theatre", 3), 32, ["Rufus Akintola"], "Shh.", "A former librarian on noise, fines and the people who return books wet."),
  live("comedy", "Mags Verhoeven: Unsupervised", "stand-up", "18+", 90, false, tour("theatre", 2), 36, ["Mags Verhoeven"], "Strictly adults. Strictly no refunds for the front row.", "A late-night hour for adults only. Contains very strong language and adult themes."),
  live("comedy", "The Late Bus Improv Hour", "improv", "14-with-adult", 75, false, tour("theatre", 3), 26, ["The Late Bus Company"], "Made up on the night, every night.", "Six improvisers build a new show from the audience's suggestions."),
  live("comedy", "Colm Ferreira: Apologies in Advance", "stand-up", "16+", 100, true, tour("theatre", 3), 33, ["Colm Ferreira"], "He is very sorry about most of this.", "The storyteller's fourth tour, about moving back in with his mother at forty."),
  live("comedy", "Open Mic Roulette", "stand-up", "18+", 120, true, tour("theatre", 2), 22, ["A mixed bill of ten acts"], "Ten acts, five minutes each, one gong.", "A mixed bill where the audience decides who gets to finish. Adults only."),

  live("family", "The Tale of the Clockwork Fox", "puppet theatre", "all-ages", 60, false, tour("theatre", 2), 26, ["Lowell & Quill Puppet Company"], "Wind him up and watch him wonder.", "A puppet show for ages three and up about a tin fox who wants to see the snow."),
  live("family", "Captain Barnacle's Singalong Voyage", "family musical", "all-ages", 70, true, tour("theatre", 2), 28, ["Captain Barnacle and crew"], "All aboard, all singing.", "A singalong pirate adventure with the words on a screen, for all ages."),
  live("family", "Dinosaurs After Dark: Live", "family show", "all-ages", 80, true, tour("theatre", 2), 34, ["The After Dark Company"], "Life-size. Loud. Friendly, mostly.", "Life-size dinosaur puppets take over the stage. Loud roars: ear defenders are lent at the door."),
  live("family", "The Snow Lantern", "family ballet", "all-ages", 75, true, tour("theatre", 2), 36, ["Tessalind Youth Ballet"], "A first ballet for small people.", "A short narrated ballet about a lantern that keeps one village warm."),
  live("family", "Professor Fizz's Science Circus", "science show", "all-ages", 65, false, tour("theatre", 2), 24, ["Professor Fizz"], "Bangs, foam and one very brave volunteer.", "Live experiments with smoke rings, foam and a hovering teacher. Some loud bangs."),
  live("family", "Little Owl's Big Night", "puppet theatre", "all-ages", 50, false, tour("theatre", 2), 22, ["Lowell & Quill Puppet Company"], "A bedtime story before bedtime.", "A gentle puppet show for under-sevens, with the lights kept low and the doors open."),
];

/** The ticket types each kind of live event sells; a film sells every type (./party.ts decides what its rating refuses). */
export const TICKETS_LIVE_TICKET_TYPES: Readonly<Record<TicketsLiveEntry["kind"], readonly TicketsTicketType[]>> = {
  concert: ["adult", "child"],
  theatre: ["adult", "child", "student", "senior"],
  comedy: ["adult", "student"],
  family: ["adult", "child", "senior", "family"],
};

/** A live venue as it is written: where it is and what stage it has. */
export interface TicketsLiveVenueEntry {
  name: string;
  city: string;
  neighbourhood: string;
  stage: "hall" | "theatre";
  about: string;
}

export const TICKETS_LIVE_VENUES: readonly TicketsLiveVenueEntry[] = [
  { name: "The Lantern Hall", city: "Velmora", neighbourhood: "Lantern Row", stage: "hall", about: "A former tram depot with a standing floor and a raked terrace behind it." },
  { name: "Marrowgate Playhouse", city: "Velmora", neighbourhood: "Marrowgate", stage: "theatre", about: "A horseshoe playhouse of 1904 with stalls, a circle and a steep balcony." },
  { name: "Saltmarket Assembly Rooms", city: "Ostrand", neighbourhood: "Saltmarket", stage: "theatre", about: "The old merchants' assembly rooms, rebuilt as a theatre on three levels." },
  { name: "The Inkwell Theatre", city: "Quillhaven", neighbourhood: "Inkwell Quarter", stage: "theatre", about: "A printworks turned playhouse, with a deep stage and a single curved circle." },
  { name: "Gullsreach Pavilion", city: "Quillhaven", neighbourhood: "Gullsreach", stage: "hall", about: "A seafront pavilion with a sprung standing floor and terrace seating along the back." },
  { name: "Cinder Yard Works", city: "Brenmoor", neighbourhood: "Cinder Yard", stage: "hall", about: "A foundry shed that now holds Brenmoor's loudest nights." },
  { name: "Lindenwalk Playhouse", city: "Tessalind", neighbourhood: "Lindenwalk", stage: "theatre", about: "Tessalind's repertory house, with a wide stalls floor and two tiers above." },
  { name: "Copperlane Hall", city: "Tessalind", neighbourhood: "Copperlane", stage: "hall", about: "A coppersmiths' guildhall with a standing floor under the old roof beams." },
  { name: "Stonebridge Corn Exchange", city: "Karrow", neighbourhood: "Stonebridge", stage: "theatre", about: "The corn exchange of 1871, seating four hundred under a glass roof." },
];

/** The neighbourhoods the cinemas are in, two a city: the first is the city's flagship, with the large-format Vista screen. */
export const TICKETS_CINEMA_SITES: readonly { city: string; neighbourhoods: readonly [string, string] }[] = [
  { city: "Velmora", neighbourhoods: ["Old Quay", "Thornfield"] },
  { city: "Ostrand", neighbourhoods: ["Harbourside", "Kestrel Heights"] },
  { city: "Quillhaven", neighbourhoods: ["Fenwater", "Millbank"] },
  { city: "Brenmoor", neighbourhoods: ["Heathgate", "Moorside"] },
  { city: "Tessalind", neighbourhoods: ["Vessel Square", "Northbank"] },
  { city: "Karrow", neighbourhoods: ["Wren Gardens", "Low Karrow"] },
];
