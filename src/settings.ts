import { type App, PluginSettingTab, type SettingDefinitionItem } from "obsidian";
import type { Style } from "./checklist.ts";
import type ComplyPlugin from "./main.ts";
import type { Written } from "./update.ts";

export interface Settings extends Style {
  written: Written;
}

/** Reads the saved settings. A value of a wrong type gets its default. */
export function readSettings(saved: unknown): Settings {
  const { detail, tag, written } = (saved ?? {}) as Partial<Record<keyof Settings, unknown>>;
  return {
    detail: typeof detail === "boolean" ? detail : true,
    tag: typeof tag === "string" ? tag : "",
    written: typeof written === "object" && written !== null ? (written as Written) : {},
  };
}

export class SettingsTab extends PluginSettingTab {
  private readonly comply: ComplyPlugin;

  constructor(app: App, plugin: ComplyPlugin) {
    super(app, plugin);
    this.comply = plugin;
  }

  getSettingDefinitions(): SettingDefinitionItem<keyof Style>[] {
    return [
      {
        name: "Details and notes",
        desc: "Put the explanation and the link under each item, and the notes of a section after its items.",
        control: { type: "toggle", key: "detail" },
      },
      {
        name: "Tag",
        desc: "Goes at the start of each new item. Use it when a task plugin reads only the tasks with a tag, such as #task.",
        control: {
          type: "text",
          key: "tag",
          placeholder: "#task",
          validate: (tag) =>
            /^(#[^\s#]+)?$/.test(tag.trim()) ? undefined : "Write one tag that starts with #, or leave it empty.",
        },
      },
    ];
  }

  getControlValue(key: keyof Style) {
    return this.comply.settings[key];
  }

  async setControlValue(key: keyof Style, value: unknown) {
    const { settings } = this.comply;
    if (key === "detail") settings.detail = value === true;
    else settings.tag = String(value).trim();
    await this.comply.saveData(settings);
  }
}
