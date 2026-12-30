/** The public files of comply.wiki. This file needs no Obsidian, so Node can test it. */
export const site = "https://comply.wiki";

export interface Item {
  id: string;
  item: string;
  /** The state that the item must be in. */
  response: string;
  cite?: string;
  severity?: string;
  /** Markdown. */
  detail?: string;
  url: string;
}

/** A text that changes how the items or the framework apply. */
export interface Note {
  /** `warning`, `caution` or `note`. */
  kind: string;
  title?: string;
  /** Markdown. */
  body: string;
}

export interface Section {
  id: string;
  title: string;
  /** `checklist` is standing work, `incident` is for when something went wrong. */
  kind: string;
  /** Markdown. */
  intro?: string;
  items: Item[];
  notes?: Note[];
}

export interface Summary {
  slug: string;
  designation: string;
  fullName: string;
}

export interface Framework {
  slug: string;
  designation: string;
  revision: string;
  url: string;
  /** Notes on who the framework is for. */
  scopeNotes?: Note[];
  procedures: Section[];
}

export interface ComingDate {
  date: string;
  label: string;
  tentative: boolean;
  slug: string;
  designation: string;
  url: string;
}

/** A file of the site and the check that this version can read it. */
export interface SiteFile<T> {
  path: string;
  accepts: (data: unknown) => data is T;
}

type Fields = Record<string, unknown>;

const isObject = (data: unknown): data is Fields => typeof data === "object" && data !== null;
const hasTexts = (data: Fields, ...keys: string[]) => keys.every((key) => typeof data[key] === "string");
const mayHaveTexts = (data: Fields, ...keys: string[]) =>
  keys.every((key) => data[key] === undefined || typeof data[key] === "string");
const isListOf = <T>(data: unknown, accepts: (entry: unknown) => entry is T): data is T[] =>
  Array.isArray(data) && data.every(accepts);

const isItem = (data: unknown): data is Item =>
  isObject(data) &&
  hasTexts(data, "id", "item", "response", "url") &&
  mayHaveTexts(data, "cite", "severity", "detail");

const isNote = (data: unknown): data is Note =>
  isObject(data) && hasTexts(data, "kind", "body") && mayHaveTexts(data, "title");

const mayBeNotes = (data: unknown) => data === undefined || isListOf(data, isNote);

const isSection = (data: unknown): data is Section =>
  isObject(data) &&
  hasTexts(data, "id", "title", "kind") &&
  mayHaveTexts(data, "intro") &&
  mayBeNotes(data.notes) &&
  isListOf(data.items, isItem);

const isSummary = (data: unknown): data is Summary =>
  isObject(data) && hasTexts(data, "slug", "designation", "fullName");

const isComingDate = (data: unknown): data is ComingDate =>
  isObject(data) &&
  hasTexts(data, "date", "label", "slug", "designation", "url") &&
  typeof data.tentative === "boolean";

export const frameworksFile: SiteFile<{ frameworks: Summary[] }> = {
  path: "/api/frameworks.json",
  accepts: (data): data is { frameworks: Summary[] } => isObject(data) && isListOf(data.frameworks, isSummary),
};

export const datesFile: SiteFile<{ dates: ComingDate[] }> = {
  path: "/api/deadlines.json",
  accepts: (data): data is { dates: ComingDate[] } => isObject(data) && isListOf(data.dates, isComingDate),
};

export const frameworkFile = (slug: string): SiteFile<Framework> => ({
  path: `/api/${slug}.json`,
  accepts: (data): data is Framework =>
    isObject(data) &&
    hasTexts(data, "slug", "designation", "revision", "url") &&
    mayBeNotes(data.scopeNotes) &&
    isListOf(data.procedures, isSection),
});
