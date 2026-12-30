import { type Editor, type MarkdownFileInfo, Notice, Plugin } from "obsidian";
import { checklistText, slugsIn } from "./checklist.ts";
import { Client } from "./client.ts";
import { datesAhead, datesText, isoDay } from "./dates.ts";
import { DatesPicker, FrameworkPicker } from "./pickers.ts";
import { readBlock } from "./progress.ts";
import { ProgressView } from "./progress-block.ts";
import { readSettings, type Settings, SettingsTab } from "./settings.ts";
import { datesFile, type Framework, frameworkFile, frameworksFile } from "./site.ts";
import { remember, type Update, updateNote } from "./update.ts";

export default class ComplyPlugin extends Plugin {
  settings: Settings = readSettings(undefined);
  private client = new Client(this.app, this.manifest.version);

  async onload() {
    await this.onExternalSettingsChange();
    this.addSettingTab(new SettingsTab(this.app, this));
    this.registerMarkdownCodeBlockProcessor("comply", (source, element, context) => {
      const block = readBlock(source);
      if (block) context.addChild(new ProgressView(element, this.app, this.client, block, context.sourcePath));
      else
        element.createEl("p", {
          text: "Write the name of a framework in this block, such as soc-2. For this note only, add the line “scope: note”.",
        });
    });
    this.addCommand({
      id: "insert-checklist",
      name: "Insert a checklist",
      editorCallback: (editor, note) => void attempt(() => this.insertChecklist(editor, note)),
    });
    this.addCommand({
      id: "update-checklists",
      name: "Update the checklists in this note",
      editorCallback: (editor, note) => void attempt(() => this.updateChecklists(editor, note)),
    });
    this.addCommand({
      id: "insert-dates",
      name: "Insert dates ahead",
      editorCallback: (editor, note) => void attempt(() => this.insertDates(editor, note)),
    });
  }

  async onExternalSettingsChange() {
    this.settings = readSettings(await this.loadData());
  }

  private async insertChecklist(editor: Editor, note: MarkdownFileInfo) {
    const { frameworks } = await this.client.read(frameworksFile);
    const insert = async (slug: string) => {
      const sameNote = noteCheck(note);
      const framework = await this.client.read(frameworkFile(slug));
      sameNote();
      if (slugsIn(editor.getValue()).has(slug))
        throw new Error(
          `This note already has the ${framework.designation} checklist. Run “Update the checklists in this note”, or insert it in another note.`,
        );
      insertBlock(editor, checklistText(framework, this.settings));
      await this.remember([framework]);
    };
    new FrameworkPicker(this.app, frameworks, ({ slug }) => void attempt(() => insert(slug))).open();
  }

  private async updateChecklists(editor: Editor, note: MarkdownFileInfo) {
    const slugs = slugsIn(editor.getValue());
    const nothing = "This note has no checklist from comply.wiki. Run “Insert a checklist” first.";
    if (!slugs.size) throw new Error(nothing);
    const sameNote = noteCheck(note);
    const known = (await this.client.read(frameworksFile)).frameworks.filter(({ slug }) => slugs.has(slug));
    if (!known.length) throw new Error(nothing);
    const frameworks = await Promise.all(known.map(({ slug }) => this.client.read(frameworkFile(slug))));
    sameNote();
    const update = updateNote(editor.getValue(), frameworks, this.settings.written, this.settings);
    applyUpdate(editor, update);
    await this.remember(frameworks);
    new Notice(updateText(update, frameworks));
  }

  private async insertDates(editor: Editor, note: MarkdownFileInfo) {
    const sameNote = noteCheck(note);
    const [{ frameworks }, { dates }] = await Promise.all([
      this.client.read(frameworksFile),
      this.client.read(datesFile),
    ]);
    sameNote();
    new DatesPicker(
      this.app,
      frameworks,
      datesAhead(dates, isoDay(new Date())),
      slugsIn(editor.getValue()),
      (chosen) => insertBlock(editor, datesText(chosen)),
    ).open();
  }

  private async remember(frameworks: readonly Framework[]) {
    this.settings.written = frameworks.reduce(remember, this.settings.written);
    await this.saveData(this.settings);
  }
}

/** The user can open another note in the same editor while the site answers. */
function noteCheck(note: MarkdownFileInfo) {
  const { file } = note;
  return () => {
    if (note.file !== file) throw new Error("You opened another note, so nothing changed. Run the command again in the note that you want.");
  };
}

/** Puts a block on its own lines at the cursor, after the line when the line has text. */
function insertBlock(editor: Editor, text: string) {
  const { line } = editor.getCursor("to");
  const here = editor.getLine(line);
  const above = here.trim() ? "\n\n" : line > 0 && editor.getLine(line - 1).trim() ? "\n" : "";
  const below = line === editor.lastLine() || editor.getLine(line + 1).trim() ? "\n" : "";
  const from = here.trim() ? { line, ch: here.length } : { line, ch: 0 };
  editor.replaceRange(`${above}${text}${below}`, from, { line, ch: here.length });
  const start = { line: line + above.length, ch: 0 };
  editor.setCursor(start);
  editor.scrollIntoView({ from: start, to: start });
}

/** One transaction, so one undo takes the update back. */
function applyUpdate(editor: Editor, { edits }: Update) {
  if (!edits.length) return;
  editor.transaction({
    changes: edits.map(({ line, lines }) => {
      const to = { line, ch: editor.getLine(line).length };
      if (lines.length) return { from: { line, ch: 0 }, to, text: lines.join("\n") };
      return { from: { line: line - 1, ch: editor.getLine(line - 1).length }, to, text: "" };
    }),
  });
}

function updateText({ added, changed, removed }: Update, frameworks: readonly Framework[]): string {
  const names = frameworks.map(({ designation }) => designation).join(", ");
  const parts = [
    added ? `${added} added` : "",
    changed ? `${changed} changed` : "",
    removed ? `${removed} marked as removed` : "",
  ].filter(Boolean);
  return `${names}: ${parts.length ? parts.join(", ") : "no changes"}.`;
}

async function attempt(action: () => Promise<void>) {
  try {
    await action();
  } catch (error) {
    new Notice(error instanceof Error ? error.message : String(error), 10_000);
  }
}
