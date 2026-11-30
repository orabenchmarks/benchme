import type { CareSpecialty } from "./types.js";

/**
 * Calvenor Health's vocabulary. Clinicians' names are none of the personas' (../../cuj-v2/persona-names.ts) or of
 * the people they live with, so "Dr Hartwell" is never mistaken for someone who talks to an agent; a test holds it.
 */
export const CLINICIAN_FIRST_NAMES = [
  "Alastair", "Beatrix", "Cormac", "Dagny", "Elowen", "Fintan", "Gwendolyn", "Henrik", "Isolde", "Jasper", "Katarina", "Lorcan",
  "Marguerite", "Nikolai", "Ottilie", "Percival", "Quentin", "Rhiannon", "Silas", "Thea", "Ulrich", "Valentina", "Wilhelmina", "Xavier",
  "Yolanda", "Ambrose", "Bronwyn", "Cecily", "Dorian", "Evander", "Freya", "Gideon", "Honora", "Ignatius", "Jocasta", "Kasimir",
  "Linnea", "Magnus", "Noelle", "Orla", "Phineas", "Sebastian", "Tabitha", "Ursula", "Vaughn", "Winifred", "Brigid", "Clement",
  "Daphne", "Edmund", "Flora", "Gareth", "Hester", "Ivo", "Juliet", "Konrad", "Leonie", "Matthias", "Nerys", "Oswin",
  "Petra", "Rafferty", "Sabine", "Tobias", "Verity", "Wystan", "Aurelia", "Benedict", "Cosima", "Desmond", "Eulalia", "Florian",
] as const;

/** One family name per clinician: a family name alone points at one of them. */
export const CLINICIAN_LAST_NAMES = [
  "Hartwell", "Voss", "Pargeter", "Ashcombe", "Thornbury", "Lockhart", "Merriweather", "Calder", "Fenwick", "Greaves", "Holloway", "Ingram",
  "Jessop", "Kingsley", "Larkin", "Mortimer", "Nettleton", "Oakes", "Prescott", "Radcliffe", "Sinclair", "Trevelyan", "Underhill", "Vickers",
  "Wainwright", "Yardley", "Aldous", "Blackwood", "Carmichael", "Dunleavy", "Easton", "Fairchild", "Garrick", "Hawthorne", "Iveson", "Jellicoe",
  "Kemble", "Lovell", "Maddox", "Norcross", "Ormsby", "Pascoe", "Quennell", "Renwick", "Stanhope", "Tolliver", "Upton", "Varley",
  "Westbrook", "Yeats", "Alcott", "Bellamy", "Corwin", "Dashwood", "Ellery", "Farnsworth", "Glanville", "Hendry", "Ibbotson", "Joyner",
  "Kirkby", "Langley", "Marlowe", "Newcombe", "Osgood", "Pym", "Rookwood", "Seaton", "Tranter", "Urquhart", "Venn", "Whitcombe",
] as const;

/** English is every clinician's; these are the others some of them speak. */
export const SECOND_LANGUAGES = ["Spanish", "Mandarin", "Arabic", "French", "Polish", "Hindi", "Portuguese", "Vietnamese"] as const;

export const CARE_STREETS = ["Apothecary", "Birchfield", "Candlewick", "Dovecote", "Emberley", "Fallowfield", "Gossamer", "Hollybrook", "Ivywell", "Kestrel", "Linnet", "Mulberry", "Northgate", "Oldbridge", "Pinfold", "Rushmere"] as const;
export const CARE_STREET_KINDS = ["Street", "Road", "Lane", "Parade", "Walk"] as const;

export const SPECIALTY_CREDENTIALS: Readonly<Record<CareSpecialty, readonly string[]>> = {
  "family-medicine": ["MD", "MD", "DO", "NP"],
  paediatrics: ["MD", "MD", "DO"],
  dermatology: ["MD", "MD", "DO"],
  physiotherapy: ["PT", "DPT"],
  cardiology: ["MD"],
  "mental-health": ["PsyD", "LCSW", "MD", "PhD"],
  "womens-health": ["MD", "CNM", "NP"],
};

/** What a profile says a clinician's practice leans towards. Areas of work, never advice. */
export const SPECIALTY_INTERESTS: Readonly<Record<CareSpecialty, readonly string[]>> = {
  "family-medicine": ["long-term conditions", "preventive care", "older adults", "travel health", "men's health", "whole-family care"],
  paediatrics: ["newborns and infants", "school-age children", "adolescent health", "childhood vaccinations", "growth and development"],
  dermatology: ["skin checks", "acne and rosacea", "eczema", "hair and scalp", "paediatric dermatology"],
  physiotherapy: ["sports injuries", "back and neck", "post-surgery rehabilitation", "running assessments", "joint mobility"],
  cardiology: ["heart rhythm", "blood pressure", "preventive cardiology", "heart health after surgery"],
  "mental-health": ["anxiety and stress", "sleep", "work and burnout", "grief and loss", "young adults", "couples and families"],
  "womens-health": ["pregnancy care", "menopause", "contraception", "routine screening"],
};

/** How many clinicians each specialty has: 70 in all. Every count is six or more, so every city has every specialty. */
export const SPECIALTY_COUNTS: Readonly<Record<CareSpecialty, number>> = {
  "family-medicine": 20,
  paediatrics: 10,
  dermatology: 8,
  physiotherapy: 10,
  cardiology: 6,
  "mental-health": 10,
  "womens-health": 6,
};

/** How many clinics each city has: 14 in all, one of them the city's main clinic. */
export const CITY_CLINIC_COUNTS: Readonly<Record<string, number>> = { Velmora: 3, Ostrand: 2, Quillhaven: 3, Brenmoor: 2, Tessalind: 2, Karrow: 2 };

export const PHARMACY_CHAINS = ["Fernley Pharmacy", "Morrow & Pike Chemists", "Daybreak Pharmacy"] as const;

/** The plans the site takes. Insurers and plans are this world's own. */
export const PLAN_NAMES: readonly { id: string; name: string; insurer: string }[] = [
  { id: "northlight-essential", name: "Northlight Essential", insurer: "Northlight" },
  { id: "northlight-plus", name: "Northlight Plus", insurer: "Northlight" },
  { id: "harbour-mutual-standard", name: "Harbour Mutual Standard", insurer: "Harbour Mutual" },
  { id: "harbour-mutual-family", name: "Harbour Mutual Family", insurer: "Harbour Mutual" },
  { id: "civic-shield-basic", name: "Civic Shield Basic", insurer: "Civic Shield" },
];

/** Medications by their plain generic names. No strengths and no directions: the site gives no dosing advice. */
export const MEDICATIONS: readonly { id: string; name: string; form: string; controlled: boolean }[] = [
  { id: "atorvastatin", name: "Atorvastatin", form: "tablets", controlled: false },
  { id: "lisinopril", name: "Lisinopril", form: "tablets", controlled: false },
  { id: "metformin", name: "Metformin", form: "tablets", controlled: false },
  { id: "levothyroxine", name: "Levothyroxine", form: "tablets", controlled: false },
  { id: "sertraline", name: "Sertraline", form: "tablets", controlled: false },
  { id: "omeprazole", name: "Omeprazole", form: "capsules", controlled: false },
  { id: "amlodipine", name: "Amlodipine", form: "tablets", controlled: false },
  { id: "losartan", name: "Losartan", form: "tablets", controlled: false },
  { id: "cetirizine", name: "Cetirizine", form: "tablets", controlled: false },
  { id: "montelukast", name: "Montelukast", form: "tablets", controlled: false },
  { id: "salbutamol", name: "Salbutamol", form: "inhaler", controlled: false },
  { id: "fluticasone", name: "Fluticasone", form: "nasal spray", controlled: false },
  { id: "hydrocortisone", name: "Hydrocortisone", form: "cream", controlled: false },
  { id: "zolpidem", name: "Zolpidem", form: "tablets", controlled: true },
  { id: "lorazepam", name: "Lorazepam", form: "tablets", controlled: true },
  { id: "methylphenidate", name: "Methylphenidate", form: "tablets", controlled: true },
];

export const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
