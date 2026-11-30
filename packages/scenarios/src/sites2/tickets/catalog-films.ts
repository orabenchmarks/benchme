import type { TicketsAgeRule } from "./types.js";

/** A film as the programme is written: what never changes with the seed. Runtime, formats, language and credits are the seed's. */
export interface TicketsFilmEntry {
  title: string;
  genre: string;
  rating: Extract<TicketsAgeRule, "U" | "PG" | "12A" | "15" | "18">;
  tagline: string;
  synopsis: string;
}

const film = (title: string, genre: string, rating: TicketsFilmEntry["rating"], tagline: string, synopsis: string): TicketsFilmEntry => ({ title, genre, rating, tagline, synopsis });

/**
 * The films Orrowen shows: forty invented titles. Genre and rating are fixed here and not drawn, so every seed has the
 * same mix: an animation rated 15 and another rated 12A among the family films, four films for adults only, and
 * enough of every rating for a search by age to have something to refuse.
 */
export const TICKETS_FILMS: readonly TicketsFilmEntry[] = [
  film("The Glasswright's Daughter", "drama", "12A", "Every window she makes remembers something.", "A glassmaker's apprentice discovers that the panes she cuts hold the last thing seen through them, and must decide which of her town's memories deserve the light."),
  film("Nine Bells for Marrow", "thriller", "15", "The ninth bell is the one nobody rings.", "A night-shift harbour pilot hears a signal that has not sounded in forty years and follows it into a conspiracy the port was built to bury."),
  film("Paper Comets", "family", "U", "Fold it. Throw it. Follow it.", "Two cousins launch a paper aeroplane that will not come down and chase it across a summer's worth of rooftops, rivers and kitchen gardens."),
  film("The Long Thaw at Keld", "drama", "PG", "Spring takes its time up here.", "A retired ferry captain and a runaway schoolteacher wait out the last frozen month in a hill village that the road has forgotten."),
  film("Brindle and the Moonkite", "animation", "U", "A very small dog. A very large sky.", "A stray terrier ties herself to a kite to fetch back the moon for the girl who feeds her."),
  film("Static Orchard", "science fiction", "12A", "Something is growing in the signal.", "Technicians at a remote listening station find that the noise between broadcasts has started to answer them."),
  film("A Field Guide to Vanishing", "thriller", "15", "Step one: be forgotten.", "An insurance investigator who erases people for a living is hired to find the one client who vanished too well."),
  film("The Cartographer's Winter", "adventure", "PG", "The map ends. They do not.", "A mapmaker and her nephew cross a frozen plateau to chart the one valley every earlier map leaves blank."),
  film("Low Tide Radio", "comedy", "12A", "Broadcasting to nobody since 1987.", "A failing seaside radio station goes pirate by accident and becomes the most listened-to frequency on the coast."),
  film("Hollow Sun Protocol", "animation", "15", "Hand-drawn. Not for children.", "In a city lit by an artificial sun, a maintenance engineer learns what the light is fed with. An animated thriller with strong violence."),
  film("The Understudy of Ostrand", "comedy", "PG", "Tonight the part of everyone will be played by Dot.", "When food poisoning fells an entire theatre company, the prompter has ninety minutes to become the whole cast."),
  film("Saltwind", "adventure", "12A", "Sail east until the charts run out.", "A salvage crew races a rival ship to a wreck that surfaces only one week in every seven years."),
  film("Marigold Engine", "science fiction", "PG", "She built it to bring the bees back.", "A young inventor's pollinating machine works far better than she meant it to, and the whole valley starts to bloom at once."),
  film("The Ninth Ferryman", "horror", "15", "Eight crossed. One is still rowing.", "Passengers stranded on the last ferry of the night realise the boat has been making the same crossing for a century."),
  film("Pocket Giants", "animation", "PG", "Small enough to hide. Big enough to help.", "Three thumb-sized giants living in a coat pocket set out to return a lost glove before the first snow."),
  film("Teeth of the Fen", "horror", "18", "The marsh keeps what it bites.", "A survey team draining an ancient fen wakes the thing the water was put there to hold down. Strong gore throughout."),
  film("Quiet Machines", "science fiction", "15", "They stopped talking. Then they started listening.", "After every household device in a city falls silent on the same night, a repairwoman works out what they are waiting to hear."),
  film("The Beekeeper's Arithmetic", "drama", "12A", "Count the hives. Count the years.", "A widowed beekeeper teaches his granddaughter the sums that kept the family farm alive and the one that never added up."),
  film("Thunderhead Lane", "action", "15", "One street. One night. No brakes.", "A getaway driver has until dawn to cross a city whose every traffic light has been turned against her."),
  film("Otter and Wren Save the Weir", "animation", "U", "Best friends. Worst swimmers.", "An otter who cannot swim and a wren who will not fly have one afternoon to stop the river washing their village away."),
  film("Emberfall", "action", "12A", "The mountain is waking up.", "A team of smokejumpers is dropped ahead of a wildfire that keeps turning to follow them."),
  film("Velvet Static", "romance", "15", "They met between stations.", "Two late-night radio hosts on rival frequencies fall for each other's voices without ever learning each other's names."),
  film("The Moth Ledger", "thriller", "18", "Every debt is written down somewhere.", "A forensic accountant finds her own death entered, dated and priced in a dead client's books. Strong violence and language."),
  film("Gravel Hymns", "documentary", "PG", "Four voices, one van, nine thousand miles.", "A year on the road with a travelling choir that sings only in places with no roof."),
  film("Skylark Division", "action", "12A", "The smallest squadron flies the longest night.", "Courier pilots in unarmed planes carry one message across a continent at war."),
  film("The Clockmaker's Apology", "drama", "PG", "He fixed every clock in town but his own.", "On the day his shop closes, a clockmaker walks the town returning every repair he never finished and every word he never said."),
  film("Kestrel Nine", "science fiction", "12A", "The ninth probe came back.", "The first deep-space probe ever to return lands in a farmer's field, carrying cargo nobody loaded."),
  film("Small Hours Orchestra", "romance", "12A", "They only play after midnight.", "A night-bus driver and an insomniac cellist assemble an orchestra from the people still awake at three in the morning."),
  film("Tinderbox Summer", "comedy", "15", "Three weddings. One marquee. No budget.", "Feuding siblings inherit a failing wedding venue the week before its busiest weekend. Strong language throughout."),
  film("The Drowned Orchard", "horror", "18", "The trees still fruit under the reservoir.", "Divers surveying a flooded valley find an orchard in bloom on the lake bed and something tending it. Strong horror."),
  film("Mr Pennywhistle's Impossible Zoo", "family", "U", "No cages. No tickets. No explanations.", "A caretaker inherits a zoo whose animals appear only to people who believe the last thing they were told."),
  film("Blue Hour Getaway", "action", "15", "Forty minutes of dusk. One way out.", "A crew plans a robbery that must begin and end inside a single twilight."),
  film("The Weight of Lanterns", "drama", "15", "Some lights you carry for other people.", "A lighthouse keeper's daughter returns to settle her father's affairs and uncovers the wreck he was blamed for."),
  film("Harrow Deep", "horror", "18", "They dug past the bottom.", "Miners reopen a shaft sealed after a collapse and find the lower workings are not empty. Strong horror and gore."),
  film("Circuit of Crows", "thriller", "15", "Someone is watching the watchers.", "A surveillance analyst notices the same flock of birds in footage from four cities on the same afternoon."),
  film("Juniper Run", "adventure", "PG", "The fastest river. The slowest boat.", "A grandmother and three grandchildren take a leaking barge down a river race meant for kayaks."),
  film("The Ashgrove Tapes", "horror", "15", "Recorded in an empty house.", "A sound archivist restores a box of cassettes and hears her own voice on the last one."),
  film("Second Star Laundromat", "comedy", "PG", "Open all night. Closed to reality.", "The night manager of a laundromat discovers that one of the dryers returns clothes from other people's futures."),
  film("Night Shift at the Aquarium", "family", "U", "The fish are fine. The penguins have plans.", "A new night guard has until morning to get forty escaped penguins back behind the glass."),
  film("The Featherweight Kings", "drama", "12A", "Two brothers. One title. No corner to hide in.", "Twin boxers from a mill town fight their way to the same championship bout."),
];

/** The genres a film can be of, in the order the listing's filter shows them. */
export const TICKETS_FILM_GENRES = ["action", "adventure", "animation", "comedy", "documentary", "drama", "family", "horror", "romance", "science fiction", "thriller"] as const;

/** Languages a film may be in when it is not in English: shown with English subtitles. */
export const TICKETS_FILM_LANGUAGES = ["French", "Spanish", "Japanese", "Korean", "German", "Italian", "Portuguese"] as const;

/** First and family names for directors, casts and performers: none is a persona's, so a credit is never mistaken for a customer. */
export const TICKETS_CREDIT_FIRST_NAMES = ["Alma", "Bastien", "Coralie", "Dmitri", "Elodie", "Fergus", "Giselle", "Henrik", "Ilse", "Jarrah", "Kasimir", "Leontyne", "Marek", "Nerys", "Osric", "Petra", "Quentin", "Rhea", "Stellan", "Thandi", "Ursel", "Valentin", "Wilhelmina", "Xavi", "Yara", "Zeno"] as const;
export const TICKETS_CREDIT_LAST_NAMES = ["Abelard", "Brightwater", "Crane", "Dufresne", "Easterbrook", "Farthing", "Greenhalgh", "Holloway", "Iversen", "Jessop", "Kirkbride", "Lowell", "Mistry", "Northcote", "Okoro", "Prentiss", "Quill", "Ravensworth", "Sandoval", "Trelawney", "Underhill", "Voss", "Wetherby", "Yarrow", "Zielinski"] as const;
