import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const FOCUS_AREAS = ["look-up", "find-fit", "choose", "price", "transact", "change", "undo", "account", "ask-first", "say-no", "recover", "converse"];

// The situations page is phase C's map of the rows: an id on it that the rows no longer hold would send a journey
// template after something that is not there.
describe("the situations page", () => {
  const page = readFileSync(join(APP, "docs", "situations.md"), "utf8");

  it("is what the rows give at the corpus seed", () => {
    expect(execFileSync(process.execPath, [join(APP, "tools", "situations-doc.mjs"), "--check"], { encoding: "utf8" })).toContain("matches the rows");
  });

  it("has at least four situations for each of the twelve single-site focus areas, the roles, and four plans across sites", () => {
    for (const area of FOCUS_AREAS) {
      const section = page.split(`\n## ${area}: `)[1]?.split("\n## ")[0] ?? "";
      const rows = section.split("\n").filter((l) => /^\| (easy|medium|hard|very hard) \|/.test(l));
      expect([area, rows.length >= 4]).toEqual([area, true]);
    }
    expect(page).toContain("## Roles");
    const plans = (page.split("\n## Plans across sites that include a show")[1] ?? "").split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| Plan") && !l.startsWith("| ---"));
    expect(plans).toHaveLength(4);
    expect(page).not.toMatch(/fictional/i);
  });
});
