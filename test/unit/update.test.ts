import assert from "node:assert/strict";
import { test } from "node:test";
import { checklistText } from "../../src/checklist.ts";
import type { Framework } from "../../src/site.ts";
import { remember, type Update, updateNote, type Written } from "../../src/update.ts";
import { changedSoc2, gdpr, soc2 } from "../fixtures/site.ts";

const style = { detail: true, tag: "" };
const written = remember({}, soc2);
const inserted = checklistText(soc2, style);

function apply(text: string, { edits }: Update): string {
  const lines: (string | string[])[] = text.split("\n");
  for (const { line, lines: next } of edits) lines[line] = next;
  return lines.flat().join("\n");
}
const run = (text: string, frameworks: Framework[] = [changedSoc2()], known: Written = written, look = style) => {
  const update = updateNote(text, frameworks, known, look);
  return { text: apply(text, update), ...update };
};

test("a note that is current does not change", () => {
  const { edits, added, changed, removed } = run(inserted, [soc2]);
  assert.deepEqual({ edits, added, changed, removed }, { edits: [], added: 0, changed: 0, removed: 0 });
});

test("an update of a note without edits gives the new checklist, with the removed item marked", () => {
  const { text, added, changed, removed } = run(inserted);
  const reviews = "- [ ] Access reviews: Each quarter ^soc-2--reviews\n\t- [comply.wiki](https://comply.wiki/soc-2#soc-2--reviews)";
  assert.ok(text.includes(`${reviews}\n\t- No longer in the checklist on comply.wiki\n`), text);
  assert.equal(
    text.replace(`${reviews}\n\t- No longer in the checklist on comply.wiki\n`, "").trimEnd(),
    checklistText(changedSoc2(), style),
  );
  assert.deepEqual([added, changed, removed], [2, 6, 1]);
});

test("a second update changes nothing", () => {
  const first = run(inserted);
  assert.deepEqual(run(first.text, [changedSoc2()], remember(written, changedSoc2())).edits, []);
});

test("ticks and the words and lines of the user stay", () => {
  const mine = inserted
    .replace("- [ ] System scope: Defined (DC 200) ^soc-2--scope", "- [x] #sec System scope: Defined (DC 200) with Sam 📅 2027-02-01 ✅ 2027-01-20 ^soc-2--scope\n\t- [ ] my own step")
    .replace("- [ ] MFA: On (CC6.1)", "- [/] MFA: On (CC6.1)")
    .replace("- [ ] Access reviews", "- [X] Access reviews")
    .replace("### Access control", "My note between the sections.\n\n### Access control");
  const { text } = run(mine);
  assert.match(text, /^- \[x\] #sec System scope: Defined and signed \(DC 200\) with Sam 📅 2027-02-01 ✅ 2027-01-20 \^soc-2--scope\n\t- \[ \] my own step\n\t- Name the systems and the people\. /m);
  assert.match(text, /^- \[\/\] MFA/m);
  assert.match(text, /^- \[X\] Access reviews/m);
  assert.match(text, /My note between the sections\.\n\n### Access control/);
});

test("words after the marker do not break the match", () => {
  const { text } = run(inserted.replace("^soc-2--scope", "^soc-2--scope asked Sam"));
  assert.match(text, /^- \[ \] System scope: Defined and signed \(DC 200\) asked Sam \^soc-2--scope$/m);
  assert.equal(text.split("^soc-2--scope").length, 2);
});

test("an item without its marker gets it back", () => {
  const { text, added } = run(inserted.replace(" ^soc-2--scope", "").replace("- [ ] System", "- [x] System"));
  assert.match(text, /^- \[x\] System scope: Defined and signed \(DC 200\) \^soc-2--scope$/m);
  assert.equal(added, 2);
});

test("text that the user wrote again stays, with the new text under it one time", () => {
  const mine = inserted.replace("System scope: Defined (DC 200)", "Our scope is signed");
  const first = run(mine);
  assert.match(first.text, /^- \[ \] Our scope is signed \^soc-2--scope$/m);
  assert.match(first.text, /^\t- New text on comply\.wiki: System scope: Defined and signed \(DC 200\)$/m);
  assert.deepEqual(run(first.text, [changedSoc2()], remember(written, changedSoc2())).edits, []);
  assert.deepEqual(run(mine, [soc2]).edits, []);
});

test("without the memory of an earlier text the line of the user stays", () => {
  const { text } = run(inserted, [changedSoc2()], {});
  assert.match(text, /^- \[ \] System scope: Defined \(DC 200\) \^soc-2--scope$/m);
  assert.match(text, /New text on comply\.wiki: System scope: Defined and signed/);
});

test("a text that holds another one is changed whole", () => {
  const shorter = structuredClone(soc2);
  delete shorter.procedures[0]!.items[0]!.cite;
  assert.match(run(inserted, [shorter]).text, /^- \[ \] System scope: Defined \^soc-2--scope$/m);
  const known = remember(remember({}, shorter), soc2);
  assert.match(run(checklistText(shorter, style), [soc2], known).text, /^- \[ \] System scope: Defined \(DC 200\) \^soc-2--scope$/m);
});

test("a detail that the user deleted stays away, and the option holds for new items", () => {
  const { text } = run(inserted.replace(/\t- Name the systems.*\n/, ""), undefined, written, { detail: false, tag: "#task" });
  assert.doesNotMatch(text, /Name the systems/);
  assert.match(text, /^- \[ \] #task Policies: Approved \^soc-2--policies\n- \[ \] Audit firm/m);
});

test("an item that comes back loses the mark", () => {
  const removed = run(inserted).text;
  const { text, removed: count } = run(removed, [soc2], remember(written, changedSoc2()));
  assert.doesNotMatch(text.split("### Vendors")[0]!.replace(/Policies[^]*?No longer[^\n]*/, ""), /No longer/);
  assert.equal(count, 2);
});

test("a checklist in a callout stays in the callout", () => {
  const quoted = `> [!todo]- SOC 2\n${inserted.split("\n").map((line) => `> ${line}`.trimEnd()).join("\n")}\n\nMy text.`;
  const { text } = run(quoted);
  assert.match(text, /^> - \[ \] Policies: Approved \^soc-2--policies\n> \t- All of them\./m);
  assert.match(text, /^>\n> ### Vendors\n>\n> - \[ \] Vendor list/m);
  assert.ok(text.endsWith("\n\nMy text."));
  assert.ok(text.split("\n").slice(0, -2).every((line) => line.startsWith(">")), text);
});

test("the last section goes before the next framework, and each one keeps its own items", () => {
  const next = structuredClone(soc2);
  next.procedures.push({ id: "end", title: "The end", kind: "checklist", items: [{ id: "report", item: "Report", response: "Sent", url: "https://comply.wiki/soc-2#soc-2--report" }] });
  const { text } = run(`${inserted}\n\n${checklistText(gdpr, style)}\n`, [next, gdpr], remember(written, gdpr));
  assert.match(text, /\^soc-2--report\n\t- [^\n]*\n\n## GDPR\n/);
});

test("a new first section and a new first item go to the start", () => {
  const next = structuredClone(soc2);
  next.procedures[0]!.items.unshift({ id: "goal", item: "Goal", response: "Set", url: "https://comply.wiki/soc-2#soc-2--goal" });
  next.procedures.unshift({ id: "start", title: "Start", kind: "checklist", items: [{ id: "why", item: "Why", response: "Clear", url: "https://comply.wiki/soc-2#soc-2--why" }] });
  assert.equal(run(inserted, [next]).text, checklistText(next, style));
});

const note = "> [!note] Service accounts count\n> They need an owner.";
const newNote = "> [!warning] Service accounts count\n> They need an owner and a review.";

test("a note follows the site, and the lines that the user wrote in it stay", () => {
  const { text } = run(inserted.replace(note, `${note}\n> Ours: see the list.`));
  assert.ok(text.includes(`${newNote}\n> Ours: see the list.\n\n> [!note] Contractors`), text);
});

test("a note with other words of the user stays, with the new text under it one time", () => {
  const first = run(inserted.replace("They need an owner.", "Sam owns them."));
  assert.match(first.text, /> \[!warning\] Service accounts count\n> Sam owns them\.\n> New text on comply\.wiki: They need an owner and a review\.\n\n/);
  assert.deepEqual(run(first.text, [changedSoc2()], remember(written, changedSoc2())).edits, []);
});

test("a note that the site no longer has goes away, but not the callouts of the user", () => {
  const without = structuredClone(soc2);
  delete without.scopeNotes;
  without.procedures[1]!.notes = [];
  const mine = inserted.replace("\n\n### An exception", "\n\n> [!note]\n> My own callout.\n\n### An exception");
  const { text } = run(mine, [without]);
  assert.equal(text, checklistText(without, style).replace("\n\n### An exception", "\n\n> [!note]\n> My own callout.\n\n### An exception"));
});

test("notes come only with the detail, and a note that is missing comes back", () => {
  const short = checklistText(soc2, { detail: false, tag: "" });
  assert.doesNotMatch(short, /\[!/);
  assert.deepEqual(run(short, [soc2], written, { detail: false, tag: "" }).edits, []);
  assert.equal(run(inserted.replace(`${note}\n\n`, "").replace("> [!warning] A report is not a certificate\n> It is an opinion.\n\n", ""), [soc2]).text.split("> [!").length, 4);
});

test("the notes of a checklist in a callout stay in it", () => {
  const quoted = inserted.split("\n").map((line) => `> ${line}`.trimEnd()).join("\n");
  assert.deepEqual(run(quoted, [soc2]).edits, []);
  const { text } = run(quoted);
  assert.ok(text.includes(newNote.replace(/^/gm, "> ")), text);
  assert.ok(text.split("\n").every((line) => line.startsWith(">")), text);
});
