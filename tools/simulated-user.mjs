#!/usr/bin/env node
/**
 * simulated-user — writes the reference simulated user's conformance table,
 * compose/specs/simulated-user/rules.v1.json, from the cases as they are
 * written (tools/simulated-user/rules-table.mjs).
 *
 *   node tools/simulated-user.mjs            # writes the table
 *   node tools/simulated-user.mjs --check    # the committed table IS the tool's output?
 *
 * The table is data for any platform that plays the person of a journey: a
 * card, a state, the agent's replies in the step and the reads in; the
 * person's next message out. docs/scenarios/simulated-user.md says the rules
 * in words; `node --test tools/simulated-user/simulated-user.test.mjs` holds the reference rules
 * (tools/simulated-user/machine.mjs) to every case.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { table } from "./simulated-user/rules-table.mjs";

export const RULES_FILE = fileURLToPath(new URL("../compose/specs/simulated-user/rules.v1.json", import.meta.url));
export const rulesText = () => `${JSON.stringify(table(), null, 2)}\n`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = rulesText();
  if (process.argv.includes("--check")) {
    if (!existsSync(RULES_FILE) || readFileSync(RULES_FILE, "utf8") !== text) {
      console.error("compose/specs/simulated-user/rules.v1.json is not the tool's output: re-run node tools/simulated-user.mjs");
      process.exit(1);
    }
    console.log(`the conformance table matches the tool (${table().cases.length} cases)`);
  } else {
    mkdirSync(dirname(RULES_FILE), { recursive: true });
    writeFileSync(RULES_FILE, text);
    console.log(JSON.stringify({ file: "compose/specs/simulated-user/rules.v1.json", cases: table().cases.length }));
  }
}
