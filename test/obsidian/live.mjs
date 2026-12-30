/**
 * Runs the plugin in a real Obsidian against comply.wiki, on a desktop and in the mobile layout.
 *
 *   xvfb-run -a node test/obsidian/live.mjs OBSIDIAN_PROGRAM [SCREENSHOT_FOLDER]
 */
import assert from "node:assert/strict";
import { checklistText, findItems } from "../../src/checklist.ts";
import { startObsidian } from "./session.mjs";

const [program, shots] = process.argv.slice(2);
if (!program) throw new Error("Give the path of the Obsidian program.");
const read = async (path) => (await fetch(`https://comply.wiki/api/${path}`)).json();
const [soc2, { frameworks }] = await Promise.all([read("soc-2.json"), read("frameworks.json")]);

const obsidian = await startObsidian({
  program,
  shots,
  notes: { "Audit checklist": "", "First audit": "What is left before the audit.\n\n```comply\nsoc-2\n```\n", All: "", Phone: "" },
});
try {
  const { page, errors, open, text, cursorTo, run, choose, notice, until, shot, theme } = obsidian;
  await obsidian.size(1200, 800);

  const tick = (marker) =>
    page.evaluate((id) => {
      const { editor } = window.app.workspace.activeEditor;
      const line = editor.getValue().split("\n").findIndex((text) => text.endsWith(` ${id}`));
      editor.setLine(line, editor.getLine(line).replace("- [ ]", "- [x]"));
    }, marker);

  await open("Audit checklist");
  await run("comply-wiki:insert-checklist");
  await obsidian.listOpens();
  assert.equal(await page.locator(".suggestion-item").count(), frameworks.length);
  await shot("insert");
  await choose("soc 2");
  await until(async () => (await text()).includes("^soc-2--exc-response"), "the checklist is in the note");
  assert.equal(await text(), `${checklistText(soc2, { detail: true, tag: "" })}\n`);
  const [before, access] = soc2.procedures.map(({ items }) => items);
  for (const { id } of [before[0], before[3], before[4], access[0], access[1]]) await tick(`^soc-2--${id}`);
  await run("comply-wiki:update-checklists");
  await notice("SOC 2: no changes.");
  await page.evaluate(() => void window.app.workspace.getLeaf("split"));
  await open("First audit");
  await page.getByText("5 of 30").waitFor();
  await cursorTo("What is left");
  await shot("light");
  await theme(true);
  await shot("dark");
  // The picture for the README: the checklist as a reader sees it, next to its progress.
  await page.evaluate(async () => {
    window.app.workspace.leftSplit.collapse();
    const { leaf } = window.app.workspace.getLeavesOfType("markdown").find(({ view }) => view.file.path === "Audit checklist.md").view;
    await leaf.setViewState({ ...leaf.getViewState(), state: { ...leaf.getViewState().state, mode: "preview" } });
  });
  await obsidian.size(1280, 800);
  await shot("checklist-dark");
  await theme(false);
  await shot("checklist");
  console.log("ok: SOC 2 on the desktop");

  // Each framework of the site goes in and is current.
  await open("All");
  for (const { slug, designation } of frameworks) {
    await cursorTo("");
    await run("comply-wiki:insert-checklist");
    await choose(designation);
    await until(async () => (await text()).includes(`^${slug}--`), `${designation} is in the note`);
  }
  const all = findItems((await text()).split("\n"));
  assert.equal(all.length, frameworks.reduce((sum, { itemCount }) => sum + itemCount, 0));
  await until(
    async () =>
      (await page.evaluate(() => {
        const cache = window.app.metadataCache.getFileCache(window.app.workspace.getActiveFile());
        return cache?.listItems?.filter(({ id }) => id?.includes("--")).length;
      })) === all.length,
    "Obsidian reads each marker as a block ID",
  );
  await run("comply-wiki:update-checklists");
  await notice(/NIST CSF 2\.0.*: no changes\./);
  await run("comply-wiki:insert-dates");
  const modal = page.locator(".modal").filter({ hasText: "Insert dates ahead" });
  await modal.getByRole("button", { name: "Insert" }).click();
  await until(async () => /^- \d{4}-\d\d-\d\d \[/m.test(await text()), "the dates are in the note");
  console.log(`ok: ${frameworks.length} frameworks, ${all.length} items, dates`);

  // The mobile layout, at the width of a phone.
  await page.evaluate(() => window.app.emulateMobile(true));
  await page.waitForFunction(() => document.body.classList.contains("is-mobile") && window.app?.workspace?.layoutReady && window.app.plugins.plugins["comply-wiki"]);
  await obsidian.size(390, 800);
  await open("Phone");
  await run("comply-wiki:insert-checklist");
  await choose("dora");
  await until(async () => (await text()).includes("^dora--"), "the DORA checklist is in the note");
  await shot("phone");
  await run("comply-wiki:insert-dates");
  await modal.getByRole("button", { name: "Insert" }).waitFor();
  await shot("phone-dates");
  await page.keyboard.press("Escape");
  await open("First audit");
  await page.getByText("30").first().waitFor();
  await shot("phone-progress");
  await theme(true);
  await shot("phone-progress-dark");
  console.log("ok: mobile layout");

  assert.deepEqual(errors, []);
} catch (error) {
  await obsidian.shot("failure").catch(() => {});
  throw error;
} finally {
  await obsidian.stop();
}
process.exit();
