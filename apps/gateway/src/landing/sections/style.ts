/** The front page's sections' style, in the order they come on the page. */
import { FRAME_CSS } from "../frame.js";
import { CLOSING_CSS } from "./closing.js";
import { DOORS_CSS } from "./doors.js";
import { HERO_CSS } from "./hero.js";
import { HOW_CSS } from "./how.js";
import { SCENARIOS_CSS } from "./scenarios.js";
import { SITES_CSS } from "./sites.js";

export const SECTIONS_CSS = [HERO_CSS, HOW_CSS, FRAME_CSS, DOORS_CSS, SITES_CSS, SCENARIOS_CSS, CLOSING_CSS].join("");
