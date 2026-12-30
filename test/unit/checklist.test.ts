import assert from "node:assert/strict";
import { test } from "node:test";
import { checklistText, findItems, markerLast, slugsIn } from "../../src/checklist.ts";
import { frameworkFile } from "../../src/site.ts";
import { gdpr, soc2 } from "../fixtures/site.ts";

const withDetail = { detail: true, tag: "" };

test("a checklist has a heading for each section and a task with a marker for each item", () => {
  assert.equal(
    checklistText(gdpr, withDetail),
    `## GDPR

Checklist from [comply.wiki](https://comply.wiki/gdpr), revision 2026-12. A reference, not legal advice.

### Foundation

- [ ] Records of processing: Written (Art. 30) ^gdpr--ropa
\t- One row for each purpose. [comply.wiki](https://comply.wiki/gdpr#gdpr--ropa)`,
  );
});

test("the option leaves out the detail, and the tag goes first", () => {
  const text = checklistText(soc2, { detail: false, tag: "#task" });
  assert.match(text, /^- \[ \] #task System scope: Defined \(DC 200\) \^soc-2--scope\n- \[ \] #task Audit firm/m);
  assert.doesNotMatch(text, /Name the systems|Finish this first/);
});

test("the severity goes before the detail", () => {
  assert.match(checklistText(soc2, withDetail), /\t- Warning: Ask for the window\. \[comply\.wiki\]/);
});

test("Markdown characters in a name stay text", () => {
  const odd = structuredClone(gdpr);
  odd.procedures[0]!.items[0]!.item = "[x] *all* #1 <b>";
  assert.match(checklistText(odd, withDetail), /\\\[x\\\] \\\*all\\\* \\#1 \\<b\\>: Written/);
});

test("an item is found by its marker, whatever the text is", () => {
  const items = findItems(
    [
      "- [x] mine ^soc-2--scope",
      "\t- a sub-item",
      "",
      "\ttext of the item",
      "> * [-] in a callout ^gdpr--ropa",
      "1. no box ^soc-2--mfa and words after it",
      "```",
      "- [ ] an example ^soc-2--auditor",
      "```",
      "- [ ] another block ID ^my-task",
    ],
  );
  assert.deepEqual(
    items.map(({ slug, id, line, end, state }) => [slug, id, line, end, state]),
    [
      ["soc-2", "scope", 0, 3, "x"],
      ["gdpr", "ropa", 4, 4, "-"],
      ["soc-2", "mfa", 5, 5, undefined],
    ],
  );
  assert.deepEqual([...slugsIn("- [ ] a ^soc-2--scope\n- [ ] b ^gdpr--ropa")], ["soc-2", "gdpr"]);
});

test("a marker goes back to the end of the line", () => {
  assert.equal(markerLast("- [x] Scope ^soc-2--scope done by Sam"), "- [x] Scope done by Sam ^soc-2--scope");
  assert.equal(markerLast("- [x] Scope ^soc-2--scope"), "- [x] Scope ^soc-2--scope");
});

test("a file with a missing field is refused", () => {
  const { accepts } = frameworkFile("soc-2");
  assert.ok(accepts(soc2));
  assert.ok(!accepts({ ...soc2, procedures: [{ id: "x", title: "X", kind: "checklist", items: [{ id: "a" }] }] }));
  assert.ok(!accepts(null));
});
