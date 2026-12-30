import { type App, debounce, MarkdownRenderChild, type TFile } from "obsidian";
import { findItems, type FoundItem } from "./checklist.ts";
import type { Client } from "./client.ts";
import { countProgress, type Progress, type ProgressBlock, type Row } from "./progress.ts";
import type { Framework } from "./site.ts";

/** A `comply` code block: the progress of one or more frameworks. It follows the ticks. */
export class ProgressView extends MarkdownRenderChild {
  private readonly app: App;
  private readonly client: Client;
  private readonly block: ProgressBlock;
  private readonly file: TFile | null;
  private shown = "";

  constructor(element: HTMLElement, app: App, client: Client, block: ProgressBlock, path: string) {
    super(element);
    this.app = app;
    this.client = client;
    this.block = block;
    this.file = app.vault.getFileByPath(path);
  }

  onload() {
    const refresh = debounce(() => void this.refresh(), 200);
    this.registerEvent(this.app.metadataCache.on("changed", refresh));
    this.registerEvent(this.app.metadataCache.on("deleted", refresh));
    this.registerEvent(this.app.metadataCache.on("resolved", refresh));
    this.register(() => refresh.cancel());
    void this.refresh();
  }

  private async refresh() {
    try {
      const frameworks = await this.client.progressData(this.block.slugs);
      const items = await this.items(frameworks);
      this.show(frameworks.map((framework) => countProgress(framework, items)));
    } catch (error) {
      this.shown = "";
      this.containerEl.empty();
      this.containerEl.createEl("p", { text: error instanceof Error ? error.message : String(error) });
    }
  }

  private async items(frameworks: readonly Framework[]): Promise<FoundItem[]> {
    const starts = frameworks.map(({ slug }) => `${slug}--`);
    const files = this.block.scope === "vault" ? this.app.vault.getMarkdownFiles() : this.file ? [this.file] : [];
    const texts = await Promise.all(
      files
        .filter((file) =>
          this.app.metadataCache
            .getFileCache(file)
            ?.listItems?.some(({ id }) => id && starts.some((start) => id.toLowerCase().startsWith(start))),
        )
        .map((file) => this.app.vault.cachedRead(file)),
    );
    return texts.flatMap((text) => findItems(text.split("\n")));
  }

  private show(frameworks: readonly Progress[]) {
    const next = JSON.stringify(frameworks);
    if (next === this.shown) return;
    this.shown = next;
    this.containerEl.empty();
    for (const framework of frameworks) this.showFramework(framework);
  }

  private showFramework({ title, url, found, done, total, sections, incidents }: Progress) {
    const element = this.containerEl.createDiv({ cls: "comply-progress" });
    const name = element.createDiv({ cls: "comply-progress-name" });
    name.createEl("a", { text: title, href: url, cls: "external-link" });
    if (!found) {
      const place = this.block.scope === "note" ? "This note" : "This vault";
      element.createEl("p", {
        text: `${place} has no ${title} checklist. Run the command “Insert a checklist” in a note.`,
      });
      return;
    }
    name.createSpan({ text: `${done} of ${total}` });
    element.createEl("progress", { attr: { max: String(total || 1), value: String(done), "aria-label": title } });
    showRows(element, sections);
    if (incidents.length) {
      element.createDiv({ cls: "comply-progress-note", text: "When something goes wrong, not in the total" });
      showRows(element, incidents);
    }
  }
}

function showRows(element: HTMLElement, rows: readonly Row[]) {
  for (const { title, done, total } of rows) {
    const row = element.createDiv({ cls: "comply-progress-row" });
    row.createSpan({ text: title });
    row.createSpan({ text: total ? `${done} of ${total}` : "Does not apply" });
  }
}
