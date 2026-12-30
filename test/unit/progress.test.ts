import assert from "node:assert/strict";
import { test } from "node:test";
import { findItems } from "../../src/checklist.ts";
import { datesAhead, datesText, isoDay } from "../../src/dates.ts";
import { countProgress, readBlock } from "../../src/progress.ts";
import { dates, soc2 } from "../fixtures/site.ts";

test("a block takes names, links and a scope", () => {
  assert.deepEqual(readBlock("soc-2\n"), { slugs: ["soc-2"], scope: "vault" });
  assert.deepEqual(readBlock("SOC-2, gdpr\nhttps://comply.wiki/hipaa\nscope: note"), {
    slugs: ["soc-2", "gdpr", "hipaa"],
    scope: "note",
  });
  assert.equal(readBlock(""), undefined);
  assert.equal(readBlock("soc-2\nscope: folder"), undefined);
});

const count = (...lines: string[]) => countProgress(soc2, findItems(lines));

test("ticks count, and a task that does not apply is not in the total", () => {
  const progress = count(
    "- [x] a ^soc-2--scope",
    "- [/] b ^soc-2--auditor",
    "- [-] c ^soc-2--mfa",
    "- [X] d ^soc-2--cause",
    "- [x] e ^gdpr--ropa",
    "- [x] f ^soc-2--gone",
  );
  assert.deepEqual([progress.done, progress.total], [1, 3]);
  assert.deepEqual(
    progress.sections.map(({ done, total }) => [done, total]),
    [
      [1, 2],
      [0, 1],
    ],
  );
  assert.deepEqual(
    progress.incidents.map(({ done, total }) => [done, total]),
    [[1, 1]],
  );
});

test("one tick is enough when an item is in several notes", () => {
  assert.equal(count("- [ ] a ^soc-2--scope", "- [x] a ^soc-2--scope").done, 1);
  assert.equal(count("- [ ] a ^soc-2--scope", "- [-] a ^soc-2--scope").total, 4);
});

test("no items means no checklist", () => {
  assert.equal(count("- [ ] a ^gdpr--ropa").found, false);
});

test("dates start today, in order, in the time zone of the user", () => {
  assert.equal(isoDay(new Date(2027, 0, 5, 23, 59)), "2027-01-05");
  assert.equal(
    datesText(datesAhead(dates.dates, "2098-01-01")),
    "- 2098-01-01 [GDPR](https://comply.wiki/gdpr): New rules apply\n- 2099-07-01 [GDPR](https://comply.wiki/gdpr): A rule is due (tentative)",
  );
  assert.equal(datesAhead(dates.dates, "2098-01-02").length, 1);
});
