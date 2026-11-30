import type { ArtLayout } from "./poster-canvas.js";
import { GRAPHIC } from "./poster-layouts-graphic.js";
import { LAND } from "./poster-layouts-land.js";
import { MORE } from "./poster-layouts-more.js";
import { STAGE } from "./poster-layouts-stage.js";

/** Every art layout. A new one is written beside these and listed in its family; nothing else changes. */
export const LAYOUTS: readonly ArtLayout[] = [...LAND, ...GRAPHIC, ...STAGE, ...MORE];
