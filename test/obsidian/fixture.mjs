/**
 * Runs the plugin in a real Obsidian against a local copy of comply.wiki, so the site can change
 * and go away during the test.
 *
 *   xvfb-run -a node test/obsidian/fixture.mjs OBSIDIAN_PROGRAM [SCREENSHOT_FOLDER] [OTHER_PLUGIN_FOLDER]
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { checklistText } from "../../src/checklist.ts";
import { changedSoc2, dates, frameworks, gdpr, soc2 } from "../fixtures/site.ts";
import { startObsidian } from "./session.mjs";

const [program, shots, tasksPlugin] = process.argv.slice(2);
if (!program) throw new Error("Give the path of the Obsidian program.");
const { version } = JSON.parse(await readFile(new URL("../../manifest.json", import.meta.url), "utf8"));

// The local site. Obsidian gets its address and accepts its certificate through flags.
const keys = await mkdtemp(join(tmpdir(), "comply-"));
execFileSync(
  "openssl",
  ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "2", "-subj", "/CN=comply.wiki", "-keyout", join(keys, "key.pem"), "-out", join(keys, "cert.pem")],
  { stdio: "ignore" },
);
const site = { "frameworks.json": frameworks, "deadlines.json": dates, "soc-2.json": soc2, "gdpr.json": gdpr };
let down = false;
const requests = [];
const server = createServer({ key: await readFile(join(keys, "key.pem")), cert: await readFile(join(keys, "cert.pem")) }, (request, response) => {
  requests.push(`${request.method} ${request.url} ${request.headers["user-agent"]}`);
  const data = site[request.url?.replace("/api/", "") ?? ""];
  response.writeHead(down ? 503 : data ? 200 : 404, { "content-type": "application/json" });
  response.end(JSON.stringify(data ?? {}));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

const style = { detail: true, tag: "" };
// The cursor starts in the first line, and a block with the cursor in it shows its source.
const progressNote = "Our progress.\n\n```comply\nsoc-2\ngdpr\n```\n";
let obsidian;
try {
  obsidian = await startObsidian({
    program,
    shots,
    plugins: tasksPlugin ? [tasksPlugin] : [],
    flags: [`--host-resolver-rules=MAP comply.wiki 127.0.0.1:${server.address().port}`, "--ignore-certificate-errors"],
    notes: {
      "SOC 2": "Before the list.\n\nAfter the list.\n",
      Progress: progressNote,
      "This note": "The first line.\n\n```comply\nsoc-2\nscope: note\n```\n",
      Wrong: "The first line.\n\n```comply\nsoc2\n```\n\n```comply\nscope: folder\n```\n",
      Dates: "- [ ] Records ^gdpr--ropa\n\n",
      Empty: "",
      Tasks: "The first line.\n\n```tasks\nnot done\npath includes SOC 2\n```\n",
    },
  });
  // The process that sends the requests does not read the certificate flag.
  await obsidian.page.evaluate(() =>
    window.require("electron").remote.session.defaultSession.setCertificateVerifyProc((_, answer) => answer(0)),
  );
  const { page, errors, open, text, edit, cursorTo, run, history, choose, notice, until, shot } = obsidian;
  await obsidian.size(1200, 800);
  const insertSoc2 = async () => {
    await run("comply-wiki:insert-checklist");
    await choose("soc 2");
  };

  // Insert at the cursor, on lines of its own.
  await open("SOC 2");
  await cursorTo("After the list.");
  await edit("After the list.", "\nAfter the list.");
  await cursorTo("\nAfter the list.");
  await insertSoc2();
  await until(async () => (await text()).includes("^soc-2--cause"), "the checklist is in the note");
  assert.equal(await text(), `Before the list.\n\n${checklistText(soc2, style)}\n\nAfter the list.\n`);
  await insertSoc2();
  await notice("This note already has the SOC 2 checklist");
  console.log("ok: insert");

  // A click on a checkbox is a tick, and the progress in another note follows.
  await page.locator(".cm-line").filter({ hasText: "System scope" }).locator("input[type=checkbox]").click();
  await until(async () => (await text()).includes("- [x] System scope"), "the tick is in the note");
  const rows = () =>
    page.locator(".comply-progress").evaluateAll((all) =>
      all.map((one) => [...one.querySelectorAll(".comply-progress-name, .comply-progress-row")].map((row) => [...row.children].map((part) => part.textContent).join(": "))),
    );
  await open("Progress");
  const oneTick = ["SOC 2: 1 of 4", "Before the window: 1 of 2", "Access control: 0 of 2", "An exception: 0 of 1"];
  await until(async () => isDeepStrictEqual((await rows())[0], oneTick), "the progress has the tick");
  await page.evaluate(async () => {
    const file = window.app.vault.getFileByPath("SOC 2.md");
    await window.app.vault.process(file, (note) => note.replace("- [ ] MFA", "- [x] MFA").replace("- [ ] Access reviews", "- [-] Access reviews"));
  });
  await until(async () => (await rows())[0]?.[0] === "SOC 2: 2 of 3", "the open block follows new ticks");
  await until(async () => (await rows())[1]?.[0] === "GDPR: 0 of 1", "the second framework shows");
  await open("This note");
  await page.getByText("This note has no SOC 2 checklist.").waitFor();
  await open("Wrong");
  await page.getByText("comply.wiki has no framework with the name soc2. Use one of these: soc-2, gdpr.").waitFor();
  await page.getByText("Write the name of a framework in this block").waitFor();
  console.log("ok: ticks and progress");

  // The Tasks plugin reads the items, and its own command keeps the marker.
  if (tasksPlugin) {
    await open("Tasks");
    const tasks = page.locator(".plugin-tasks-list-item");
    await until(async () => (await tasks.count()) === 2, "the Tasks query lists the open items");
    await tasks.filter({ hasText: "Audit firm" }).locator("input[type=checkbox]").click();
    await open("SOC 2");
    await until(async () => /- \[x\] Audit firm: Under contract ✅ [\d-]{10} \^soc-2--auditor/.test(await text()), "Tasks ticked the item");
    console.log("ok: Tasks plugin");
  }

  // The site changes. The update keeps ticks and the words of the user, and one undo takes it back.
  await open("SOC 2");
  await edit("^soc-2--scope", "^soc-2--scope with Sam");
  await edit("### Access control", "My own line.\n\n### Access control");
  const mine = await text();
  await run("comply-wiki:update-checklists");
  await notice("SOC 2: 1 changed.");
  await history("undo");
  site["soc-2.json"] = changedSoc2();
  await cursorTo("My own line.");
  await run("comply-wiki:update-checklists");
  assert.equal((await notice("marked as removed")).trim(), "SOC 2: 2 added, 6 changed, 1 marked as removed.");
  const updated = await text();
  for (const line of [
    " with Sam ^soc-2--scope\n\t- Name the systems and the people. [comply.wiki](https://comply.wiki/soc-2#soc-2--scope)",
    "- [ ] Policies: Approved ^soc-2--policies",
    "My own line.\n\n### Access control",
    "- [x] MFA: On (CC6.1) ^soc-2--mfa",
    "- [-] Access reviews: Each quarter ^soc-2--reviews",
    "\t- No longer in the checklist on comply.wiki\n\n> [!warning] Service accounts count\n> They need an owner and a review.\n\n> [!note] Contractors\n> The same rules hold.\n\n### Vendors\n\n- [ ] Vendor list: Current ^soc-2--vendor-list",
    "### Before the observation window\n\nFinish this before day one.\n",
    "revision 2027-03. A reference",
    "\n\nAfter the list.\n",
  ])
    assert.ok(updated.includes(line), `missing: ${line}\n\n${updated}`);
  // The done date is from the Tasks plugin.
  assert.match(updated, /^- \[x\] System scope: Defined and signed \(DC 200\)( ✅ [\d-]{10})? with Sam \^soc-2--scope$/m);
  assert.equal(await page.evaluate(() => {
    const { editor } = window.app.workspace.activeEditor;
    return editor.getLine(editor.getCursor().line);
  }), "My own line.");
  await shot("update");
  await history("undo");
  assert.equal(await text(), mine);
  await history("redo");
  assert.equal(await text(), updated);
  await run("comply-wiki:update-checklists");
  await notice("SOC 2: no changes.");
  assert.equal(await text(), updated);
  console.log("ok: update");

  // Dates ahead: the framework of the note is on, the one without dates is off.
  await open("Dates");
  await cursorTo("");
  await run("comply-wiki:insert-dates");
  const modal = page.locator(".modal").filter({ hasText: "Insert dates ahead" });
  await modal.getByText("2 dates ahead").waitFor();
  assert.equal(await modal.locator(".checkbox-container.is-enabled").count(), 1);
  await shot("dates");
  await modal.getByRole("button", { name: "Insert" }).click();
  await until(async () => (await text()).includes("(tentative)"), "the dates are in the note");
  assert.match(await text(), /\n- 2098-01-01 \[GDPR\]\(https:\/\/comply\.wiki\/gdpr\): New rules apply\n- 2099-07-01 .*: A rule is due \(tentative\)\n$/);
  console.log("ok: dates");

  // The settings hold for the next checklist.
  await page.evaluate(() => {
    window.app.setting.open();
    window.app.setting.openTabById("comply-wiki");
  });
  // Newer versions open the settings in a window of their own, older ones in a dialog.
  let settings;
  await until(async () => {
    for (const one of page.context().pages()) if (await one.getByText("Details and notes", { exact: true }).count()) settings = one;
    return settings;
  }, "the settings open");
  const setting = (name) => settings.locator(".setting-item").filter({ has: settings.getByText(name, { exact: true }) });
  await setting("Details and notes").locator(".checkbox-container").click();
  await setting("Tag").locator("input").fill("task");
  await settings.getByText("Write one tag that starts with #").waitFor();
  await setting("Tag").locator("input").fill("#task");
  await setting("Tag").locator("input").press("Tab");
  await until(async () => page.evaluate(() => window.app.plugins.plugins["comply-wiki"].settings.tag === "#task"), "the tag is saved");
  await shot("settings", settings);
  await page.evaluate(() => window.app.setting.close());
  await until(() => page.context().pages().length === 1, "the settings window closes");
  await open("Empty");
  await run("comply-wiki:insert-checklist");
  await choose("gdpr");
  await until(async () => (await text()).includes("^gdpr--ropa"), "the GDPR checklist is in the note");
  assert.equal(await text(), `${checklistText(gdpr, { detail: false, tag: "#task" })}\n`);
  console.log("ok: settings");

  // Without the site, the commands say what to do and the progress still shows.
  down = true;
  await run("comply-wiki:update-checklists");
  await notice("comply.wiki answered with the error 503. Try again in some minutes.");
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await run("comply-wiki:insert-checklist");
  await notice("Cannot reach comply.wiki. Check your connection, then try again.");
  await open("Progress");
  await until(async () => (await rows())[0]?.[0]?.startsWith("SOC 2: "), "the progress shows without a connection");
  await open("Wrong");
  await cursorTo("The first line.");
  await run("comply-wiki:update-checklists");
  await notice("This note has no checklist from comply.wiki.");
  console.log("ok: no connection");

  const agent = `comply-wiki-obsidian/${version}`;
  for (const request of requests)
    assert.match(request, new RegExp(`^GET /api/(frameworks|deadlines|soc-2|gdpr)\\.json ${agent.replaceAll(".", "\\.")}$`));
  console.log(`ok: ${requests.length} requests, only for the files of the site`);
  assert.deepEqual(
    errors.filter((error) => !/ERR_CONNECTION_REFUSED|503/.test(error)),
    [],
  );
} catch (error) {
  await obsidian?.shot("failure").catch(() => {});
  throw error;
} finally {
  await obsidian?.stop();
  server.close();
  server.closeAllConnections();
  await rm(keys, { recursive: true, force: true });
}
process.exit();
