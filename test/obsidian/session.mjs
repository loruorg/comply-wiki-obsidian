/** Starts a real Obsidian with the plugin in an empty vault and gives a page to drive it. */
import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = fileURLToPath(new URL("../..", import.meta.url));

/**
 * @param {{ program: string, shots?: string, notes: Record<string, string>, plugins?: string[], flags?: string[] }} options
 * `plugins` are folders of other plugins to turn on.
 */
export async function startObsidian({ program, shots, notes, plugins = [], flags = [] }) {
  const work = await mkdtemp(join(tmpdir(), "obsidian-"));
  const vault = join(work, "Notes");
  const own = join(vault, ".obsidian/plugins/comply-wiki");
  await mkdir(own, { recursive: true });
  for (const file of ["main.js", "manifest.json", "styles.css"]) await cp(join(root, file), join(own, file));
  const ids = ["comply-wiki"];
  for (const folder of plugins) {
    const { id } = JSON.parse(await readFile(join(folder, "manifest.json"), "utf8"));
    await cp(folder, join(vault, ".obsidian/plugins", id), { recursive: true });
    ids.push(id);
  }
  await writeFile(join(vault, ".obsidian/community-plugins.json"), JSON.stringify(ids));
  for (const [name, text] of Object.entries(notes)) await writeFile(join(vault, `${name}.md`), text);
  await mkdir(join(work, "config/obsidian"), { recursive: true });
  await writeFile(
    join(work, "config/obsidian/obsidian.json"),
    JSON.stringify({ vaults: { test: { path: vault, ts: Date.now(), open: true } }, updateDisabled: true }),
  );

  const port = await freePort();
  const obsidian = spawn(
    program,
    [
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${join(work, "config/obsidian")}`,
      ...flags,
    ],
    { env: { ...process.env, XDG_CONFIG_HOME: join(work, "config") }, stdio: "ignore", detached: true },
  );
  const stop = async () => {
    try {
      process.kill(-obsidian.pid, "SIGKILL");
    } catch {
      // It stopped by itself.
    }
    await sleep(500);
    await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };

  let page;
  try {
    page = await connect(port);
    page.setDefaultTimeout(20_000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    await page.getByRole("button", { name: /trust author/i }).click({ timeout: 60_000 });
    await page.waitForFunction((all) => all.every((id) => id in window.app.plugins.plugins), ids);
    // Obsidian opens the settings now. In newer versions they are a window that would take each dialog.
    const windows = () => page.context().pages().length;
    for (let i = 0; i < 20 && windows() < 2; i++) await sleep(100);
    await page.evaluate(() => window.app.setting.close());
    for (let i = 0; i < 50 && windows() > 1; i++) await sleep(100);
    if (windows() > 1) throw new Error("The settings window did not close.");
    await page.evaluate(() => window.app.changeTheme("moonstone"));
    return { page, errors, stop, vault, ...drive(page, shots) };
  } catch (error) {
    if (page) await drive(page, shots).shot("start").catch(() => {});
    await stop();
    throw error;
  }
}

function drive(page, shots) {
  const evaluate = (work, value) => page.evaluate(work, value);
  const listOpens = async () => {
    const said = page.locator(".notice").first();
    const input = page.locator(".prompt-input");
    await input.or(said).first().waitFor();
    if (!(await input.isVisible())) throw new Error(`No list opened. The plugin said: ${await said.innerText()}`);
  };
  return {
    listOpens,
    size: (width, height) =>
      evaluate(
        ([w, h]) => window.require("electron").remote.getCurrentWindow().setContentBounds({ x: 0, y: 0, width: w, height: h }),
        [width, height],
      ),
    open: async (name) => {
      await evaluate((path) => window.app.workspace.openLinkText(path, "", false), name);
      await page.waitForFunction((path) => window.app.workspace.getActiveFile()?.path === `${path}.md`, name);
    },
    text: () => evaluate(() => window.app.workspace.activeEditor?.editor?.getValue() ?? ""),
    edit: (from, to) =>
      evaluate(
        ([before, after]) => {
          const { editor } = window.app.workspace.activeEditor;
          const at = editor.getValue().indexOf(before);
          if (at < 0) throw new Error(`The note does not have: ${before}`);
          editor.replaceRange(after, editor.offsetToPos(at), editor.offsetToPos(at + before.length));
        },
        [from, to],
      ),
    cursorTo: (text) =>
      evaluate((part) => {
        const { editor } = window.app.workspace.activeEditor;
        editor.setCursor(part ? editor.offsetToPos(editor.getValue().indexOf(part)) : { line: editor.lastLine(), ch: 0 });
      }, text),
    history: (step) => evaluate((name) => window.app.workspace.activeEditor.editor[name](), step),
    run: (command) => evaluate((id) => window.app.commands.executeCommandById(id), command),
    choose: async (query) => {
      await listOpens();
      await page.locator(".prompt-input").fill(query);
      await page.locator(".suggestion-item").first().waitFor();
      await page.keyboard.press("Enter");
    },
    /** Waits for a notice with this text, then closes it. */
    notice: async (pattern) => {
      const notice = page.locator(".notice").filter({ hasText: pattern }).first();
      await notice.waitFor();
      const text = await notice.innerText();
      await notice.click();
      return text;
    },
    until: async (check, what) => {
      for (let i = 0; i < 80; i++) {
        if (await check()) return;
        await sleep(200);
      }
      throw new Error(`Did not happen: ${what}`);
    },
    theme: (dark) => evaluate((name) => window.app.changeTheme(name), dark ? "obsidian" : "moonstone"),
    shot: async (name, target = page) => {
      if (!shots) return;
      await mkdir(shots, { recursive: true });
      await sleep(600);
      await target.screenshot({ path: join(shots, `${name}.png`) });
    },
  };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function connect(port) {
  for (let i = 0; i < 80; i++) {
    try {
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      for (let j = 0; j < 40; j++) {
        const page = browser.contexts()[0]?.pages().find((p) => p.url().startsWith("app://obsidian.md"));
        if (page) return page;
        await sleep(250);
      }
    } catch {
      await sleep(500);
    }
  }
  throw new Error("Obsidian did not start.");
}
