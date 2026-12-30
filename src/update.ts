import {
  detailText,
  findItems,
  type FoundItem,
  heading,
  introText,
  isBlank,
  itemLines,
  itemText,
  listLines,
  marker,
  markerLast,
  sectionLines,
  type Style,
  titleText,
  updateSource,
} from "./checklist.ts";
import type { Framework, Item, Section } from "./site.ts";

/**
 * Each text that the plugin wrote in a note, by its place on the site. It tells the text of the site
 * from the words of the user, so an update can change one and keep the other.
 */
export type Written = Record<string, string[]>;

/** New lines in the place of one line of the note. No lines: the line goes away. */
export interface LineEdit {
  line: number;
  lines: string[];
}

export interface Update {
  edits: LineEdit[];
  added: number;
  changed: number;
  removed: number;
}

const removedNote = "No longer in the checklist on comply.wiki";
const newTextNote = "New text on comply.wiki: ";

const itemKey = (slug: string, id: string) => `${slug}--${id}`;
const detailKey = (slug: string, id: string) => `${slug}--${id}/detail`;
const titleKey = (slug: string, id: string) => `${slug}/${id}`;
const introKey = (slug: string, id: string) => `${slug}/${id}/intro`;

/** Adds the current text of a framework to the texts that the plugin wrote. */
export function remember(written: Written, { slug, procedures }: Framework): Written {
  const next = { ...written };
  const add = (key: string, text: string) => {
    if (text && !next[key]?.includes(text)) next[key] = [...(next[key] ?? []), text];
  };
  for (const section of procedures) {
    add(titleKey(slug, section.id), titleText(section));
    add(introKey(slug, section.id), introText(section));
    for (const item of section.items) {
      add(itemKey(slug, item.id), itemText(item));
      add(detailKey(slug, item.id), detailText(item));
    }
  }
  return next;
}

/** The lines of a note, with the new lines around each one. Line numbers stay those of the note. */
class Draft {
  readonly lines: string[];
  private readonly original: readonly string[];
  private readonly before = new Map<number, string[]>();
  private readonly after = new Map<number, string[]>();
  private readonly dropped = new Set<number>();

  constructor(original: readonly string[]) {
    this.original = original;
    this.lines = [...original];
  }

  addBefore(line: number, added: readonly string[]) {
    this.before.set(line, [...(this.before.get(line) ?? []), ...added]);
  }

  addAfter(line: number, added: readonly string[]) {
    this.after.set(line, [...(this.after.get(line) ?? []), ...added]);
  }

  drop(line: number) {
    this.dropped.add(line);
  }

  edits(): LineEdit[] {
    return this.lines.flatMap((text, line) => {
      const before = this.before.get(line) ?? [];
      const after = this.after.get(line) ?? [];
      const dropped = this.dropped.has(line);
      if (!before.length && !after.length && !dropped && text === this.original[line]) return [];
      return [{ line, lines: [...before, ...(dropped ? [] : [text]), ...after] }];
    });
  }
}

/**
 * Puts `now` in the place of the text that an earlier run wrote. The longest text wins, because one
 * text can hold another. "own" means that the user changed the text.
 */
function replaceText(draft: Draft, places: readonly number[], old: readonly string[], now: string) {
  for (const text of [...new Set([...old, now])].sort((a, b) => b.length - a.length)) {
    const line = places.find((place) => draft.lines[place]?.includes(text));
    if (line === undefined) continue;
    if (text === now) return "same";
    draft.lines[line] = draft.lines[line]?.replace(text, () => now) ?? now;
    return "changed";
  }
  return "own";
}

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

export function updateNote(text: string, frameworks: readonly Framework[], written: Written, style: Style): Update {
  const draft = new Draft(text.split("\n"));
  const items = findItems(draft.lines);
  const counts = { added: 0, changed: 0, removed: 0 };
  for (const framework of frameworks) updateFramework(draft, items, framework, written, style, counts);
  return { edits: draft.edits(), ...counts };
}

type Counts = Omit<Update, "edits">;

function updateFramework(
  draft: Draft,
  items: readonly FoundItem[],
  framework: Framework,
  written: Written,
  style: Style,
  counts: Counts,
) {
  const { slug, procedures } = framework;
  const current = new Map(procedures.flatMap((section) => section.items.map((item) => [item.id, item] as const)));
  const found = new Map<string, FoundItem>();
  for (const place of items) {
    if (place.slug !== slug) continue;
    if (!found.has(place.id)) found.set(place.id, place);
    const item = current.get(place.id);
    if (item) updateItem(draft, place, item, written, counts);
    else markRemoved(draft, place, counts);
  }
  for (const item of current.values()) {
    const place = found.has(item.id) ? undefined : withoutMarker(draft, slug, item, written);
    if (!place) continue;
    draft.lines[place.line] = `${draft.lines[place.line]?.trimEnd()} ${marker(slug, item.id)}`;
    found.set(item.id, place);
    updateItem(draft, place, item, written, counts);
  }

  // A checklist can be in a callout, so a new section takes the quote marks of the headings.
  let top: Heading = { level: 3, quote: "" };
  let last: FoundItem | undefined;
  const missing: Section[] = [];
  const addMissing = (at: number) => {
    for (const section of missing.splice(0)) {
      addSection(draft, at, sectionLines(slug, section, style, top.level), top.quote);
      counts.added += section.items.length;
    }
  };
  for (const section of procedures) {
    const first = section.items.map(({ id }) => found.get(id)).find((place) => place !== undefined);
    if (!first) {
      missing.push(section);
      continue;
    }
    const title = headingAbove(draft.lines, first.line);
    if (title) {
      top = title;
      updateTitle(draft, title.line, first.line, section, slug, written, counts);
    }
    addMissing(last ? endOfSection(draft.lines, last.end, top) : (title?.line ?? first.line));
    last = addItems(draft, section, found, first, slug, style, counts);
  }
  if (last) addMissing(endOfSection(draft.lines, last.end, top));

  for (const [line, content] of draft.lines.entries()) draft.lines[line] = updateSource(content, framework);
}

function updateItem(draft: Draft, place: FoundItem, item: Item, written: Written, counts: Counts) {
  const { slug, id, line, end, lead } = place;
  const block = range(line, end);
  const under = block.slice(1);
  let changed = false;

  const tidy = markerLast(draft.lines[line] ?? "");
  if (tidy !== draft.lines[line]) {
    draft.lines[line] = tidy;
    changed = true;
  }
  const update = (places: number[], key: string, now: string) => {
    const old = written[key] ?? [];
    const result = replaceText(draft, places, old, now);
    // Words that the user changed stay. The new text goes under them, one time.
    if (result === "own" && !old.includes(now)) draft.addAfter(end, [`${lead}\t- ${newTextNote}${now}`]);
    if (result === "changed" || (result === "own" && !old.includes(now))) changed = true;
  };
  update(block, itemKey(slug, id), itemText(item));
  // A detail that the user deleted does not come back.
  if (under.some((child) => draft.lines[child]?.includes(`](${item.url})`)))
    update(under, detailKey(slug, id), detailText(item));

  const note = under.find((child) => draft.lines[child]?.trim() === `- ${removedNote}`);
  if (note !== undefined) {
    draft.drop(note);
    changed = true;
  }
  if (changed) counts.changed++;
}

function markRemoved(draft: Draft, { line, end, lead }: FoundItem, counts: Counts) {
  if (range(line, end).some((place) => draft.lines[place]?.includes(removedNote))) return;
  draft.addAfter(end, [`${lead}\t- ${removedNote}`]);
  counts.removed++;
}

/** An item whose marker the user deleted, found by its text. */
function withoutMarker(draft: Draft, slug: string, item: Item, written: Written): FoundItem | undefined {
  const texts = [...(written[itemKey(slug, item.id)] ?? []), itemText(item)];
  for (const { line, text, lead, state, end } of listLines(draft.lines))
    if (state !== undefined && !/\s\^[\w-]+\s*$/.test(text) && texts.some((known) => text.includes(known)))
      return { slug, id: item.id, line, lead, state, end: end() };
  return undefined;
}

interface Heading {
  level: number;
  /** The quote marks before the heading. */
  quote: string;
}

function headingAbove(lines: readonly string[], from: number): (Heading & { line: number }) | undefined {
  for (let line = from; line >= 0; line--) {
    const match = heading.exec(lines[line] ?? "");
    if (match) return { line, level: match[2]?.length ?? 3, quote: match[1] ?? "" };
  }
  return undefined;
}

/** The line before which a new section goes: the next heading of the same or a higher level. */
function endOfSection(lines: readonly string[], from: number, { level, quote }: Heading): number {
  for (let line = from + 1; line < lines.length; line++) {
    const text = lines[line] ?? "";
    const match = heading.exec(text);
    if (match?.[2] && match[2].length <= level) return line;
    if (quote.includes(">") && !text.trimStart().startsWith(">")) return line;
  }
  return lines.length;
}

function addSection(draft: Draft, at: number, section: readonly string[], quote: string) {
  const lines = section.map((line) => (quote + line).trimEnd());
  const blank = quote.trimEnd();
  const gap = isBlank(draft.lines[at - 1] ?? "") ? [] : [blank];
  if (at < draft.lines.length) draft.addBefore(at, [...gap, ...lines, blank]);
  else draft.addAfter(at - 1, [...gap, ...lines, ""]);
}

function updateTitle(
  draft: Draft,
  line: number,
  firstItem: number,
  section: Section,
  slug: string,
  written: Written,
  counts: Counts,
) {
  const same = (places: number[], old: readonly string[], now: string, textOf: (text: string) => string | undefined) => {
    const place = places.find((at) => old.includes(textOf(draft.lines[at] ?? "") ?? ""));
    const text = place === undefined ? undefined : textOf(draft.lines[place] ?? "");
    if (place === undefined || !text || !now || text === now) return;
    draft.lines[place] = draft.lines[place]?.replace(text, () => now) ?? now;
    counts.changed++;
  };
  same([line], written[titleKey(slug, section.id)] ?? [], titleText(section), (text) => heading.exec(text)?.[3]);
  same(range(line + 1, firstItem - 1), written[introKey(slug, section.id)] ?? [], introText(section), (text) =>
    text.replace(/^[\s>]+/, "").trimEnd(),
  );
}

/** Adds the items that the note does not have, each one after the item before it on the site. */
function addItems(
  draft: Draft,
  section: Section,
  found: ReadonlyMap<string, FoundItem>,
  first: FoundItem,
  slug: string,
  style: Style,
  counts: Counts,
): FoundItem {
  let anchor: FoundItem | undefined;
  let last = first;
  for (const item of section.items) {
    const place = found.get(item.id);
    if (place) {
      anchor = place;
      if (place.end > last.end) last = place;
      continue;
    }
    const { lead } = anchor ?? first;
    const lines = itemLines(slug, item, style).map((text) => lead + text);
    if (anchor) draft.addAfter(anchor.end, lines);
    else draft.addBefore(first.line, lines);
    counts.added++;
  }
  return last;
}
