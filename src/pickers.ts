import { type App, type ButtonComponent, FuzzySuggestModal, Modal, Setting } from "obsidian";
import type { ComingDate, Summary } from "./site.ts";

export class FrameworkPicker extends FuzzySuggestModal<Summary> {
  private readonly frameworks: Summary[];
  private readonly choose: (framework: Summary) => void;

  constructor(app: App, frameworks: Summary[], choose: (framework: Summary) => void) {
    super(app);
    this.frameworks = frameworks;
    this.choose = choose;
    this.setPlaceholder("Choose a framework");
  }

  getItems = () => this.frameworks;
  getItemText = ({ designation, fullName }: Summary) => `${designation}: ${fullName}`;
  onChooseItem = (framework: Summary) => this.choose(framework);
}

/** One switch for each framework. Those of the note are on. */
export class DatesPicker extends Modal {
  constructor(
    app: App,
    frameworks: readonly Summary[],
    dates: readonly ComingDate[],
    inNote: ReadonlySet<string>,
    choose: (dates: ComingDate[]) => void,
  ) {
    super(app);
    this.setTitle("Insert dates ahead");
    const chosen = new Set(dates.map(({ slug }) => slug).filter((slug) => inNote.has(slug)));
    let insert: ButtonComponent | undefined;
    for (const { slug, designation } of frameworks) {
      const count = dates.filter((date) => date.slug === slug).length;
      new Setting(this.contentEl)
        .setName(designation)
        .setDesc(count ? `${count} ${count === 1 ? "date" : "dates"} ahead` : "No dates ahead")
        .addToggle((toggle) =>
          toggle
            .setValue(chosen.has(slug))
            .setDisabled(!count)
            .onChange((on) => {
              if (on) chosen.add(slug);
              else chosen.delete(slug);
              insert?.setDisabled(!chosen.size);
            }),
        );
    }
    new Setting(this.contentEl).addButton((button) => {
      insert = button
        .setButtonText("Insert")
        .setCta()
        .setDisabled(!chosen.size)
        .onClick(() => {
          this.close();
          choose(dates.filter(({ slug }) => chosen.has(slug)));
        });
    });
  }
}
