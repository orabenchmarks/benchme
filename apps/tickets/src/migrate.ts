import { createPool, migrate } from "@benchme/core";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SITE } from "./site.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const pool = createPool(url, 2);
const applied = await migrate(pool, SITE, join(dirname(fileURLToPath(import.meta.url)), "..", "migrations"));
console.log(JSON.stringify({ app: SITE, applied }));
await pool.end();
