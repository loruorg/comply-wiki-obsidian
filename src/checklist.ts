import type { Framework, Item, Note, Section } from "./site.ts";

/** The Markdown of a checklist, and how to find its items in a note again. */
export interface Style {
  /** Puts the detail and the link under each item, and the notes of the site next to the items. */
  detail: boolean;
  /** A tag at the start of each item, or empty. */
  tag: string;
}

export interface FoundItem {
  slug: string;
  id: string;
  line: number;
  /** The last line that belongs to the item: its sub-items and the text under it. */
  end: number;
  /** The quote marks and the spaces before the bullet. */
  lead: string;
  /** The character in the checkbox, if the line has one. */
  state: string | undefined;
}

/** The names and states of the site are plain text, so their Markdown characters get a backslash. */
const plain = (text: string) => text.replace(/[\\*_`[\]<>#^~|$=]/g, "\\$&");
const oneLine = (text: string) => text.trim().replace(/\s*\n\s*/g, " ");
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const marker = (slug: string, id: string) => `^${slug}--${id}`;

export const itemText = ({ item, response, cite }: Item) =>
  oneLine(`${plain(item)}: ${plain(response)}${cite ? ` (${plain(cite)})` : ""}`);

export const detailText = ({ severity, detail, url }: Item) =>
  oneLine(`${severity ? `${capital(severity)}: ` : ""}${detail ?? ""} [comply.wiki](${url})`);

export const titleText = ({ title }: Section) => oneLine(plain(title));
export const introText = ({ intro }: Section) => (intro ? oneLine(intro) : "");

/** The first line of a callout, without its quote mark. */
export const noteHead = ({ kind, title }: Note) => `[!${kind}]${title ? ` ${oneLine(plain(title))}` : ""}`;
export const noteBody = ({ body }: Note) => oneLine(body);
export const noteLines = (note: Note) => [`> ${noteHead(note)}`, `> ${noteBody(note)}`];

const sourceStart = (url: string) => `Checklist from [comply.wiki](${url}), revision `;

export const isSource = (line: string, { url }: Framework) => line.includes(sourceStart(url));

/** Puts the revision of the site in the line that names the source. */
export function updateSource(line: string, { url, revision }: Framework): string {
  const start = sourceStart(url);
  const at = line.indexOf(start);
  if (at < 0) return line;
  const from = at + start.length;
  return line.slice(0, from) + line.slice(from).replace(/^[\w-]+/, revision);
}

export function itemLines(slug: string, item: Item, { detail, tag }: Style): string[] {
  return [
    `- [ ] ${tag ? `${tag} ` : ""}${itemText(item)} ${marker(slug, item.id)}`,
    ...(detail ? [`\t- ${detailText(item)}`] : []),
  ];
}

const noteBlocks = (notes: readonly Note[] | undefined, { detail }: Style) =>
  detail ? (notes ?? []).flatMap((note) => ["", ...noteLines(note)]) : [];

export function sectionLines(slug: string, section: Section, style: Style, level = 3): string[] {
  const intro = style.detail ? introText(section) : "";
  return [
    `${"#".repeat(level)} ${titleText(section)}`,
    "",
    ...(intro ? [intro, ""] : []),
    ...section.items.flatMap((item) => itemLines(slug, item, style)),
    ...noteBlocks(section.notes, style),
  ];
}

export function checklistText(framework: Framework, style: Style): string {
  const { slug, designation, url, revision, scopeNotes, procedures } = framework;
  return [
    `## ${plain(designation)}`,
    "",
    `${sourceStart(url)}${revision}. A reference, not legal advice.`,
    ...noteBlocks(scopeNotes, style),
    ...procedures.flatMap((section) => ["", ...sectionLines(slug, section, style)]),
  ].join("\n");
}

const bullet = /^([\s>]*)(?:[-*+]|\d+[.)])\s+(?:\[(.)\]\s)?/u;
const markerInLine = /\s\^([a-z0-9-]+?)--([a-z0-9-]+)(?=\s|$)/i;
const fence = /^[\s>]*(`{3,}|~{3,})/;
const newBlock = /^[\s>]*(?:[-*+]\s|\d+[.)]\s|#{1,6}\s|`{3}|~{3}|\||-{3})/;
export const heading = /^([\s>]*)(#{1,6})\s+(.*?)\s*$/;

export const isBlank = (line: string) => /^[\s>]*$/.test(line);
const quotesOf = (line: string) => (/^[\s>]*/.exec(line)?.[0] ?? "").replace(/[^>]/g, "").length;

/** The spaces after that many quote marks. A line with fewer quote marks is outside, so it gets -1. */
function indent(line: string, quotes: number): number {
  const start = new RegExp(`^(?:\\s*>){${quotes}}`).exec(line);
  if (!start) return -1;
  return (/^\s*/.exec(line.slice(start[0].length))?.[0] ?? "").replaceAll("\t", "    ").length;
}

/** Puts the marker at the end of the line, where Obsidian reads it. */
export function markerLast(line: string): string {
  const match = markerInLine.exec(line);
  if (!match) return line;
  const rest = line.slice(match.index + match[0].length).trim();
  return rest ? `${line.slice(0, match.index)} ${rest}${match[0].replace(/^\s/, " ")}` : line;
}

function endOfItem(lines: readonly string[], start: number): number {
  const quotes = quotesOf(lines[start] ?? "");
  const own = indent(lines[start] ?? "", quotes);
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (isBlank(line)) continue;
    const continues = end === i - 1 && quotesOf(line) === quotes && !newBlock.test(line);
    if (indent(line, quotes) <= own && !continues) break;
    end = i;
  }
  return end;
}

/** The lines outside code blocks that hold a list item. */
export function* listLines(lines: readonly string[]) {
  let open = "";
  for (const [line, text] of lines.entries()) {
    const mark = fence.exec(text)?.[1];
    if (mark && !open) open = mark;
    else if (mark && mark.startsWith(open)) open = "";
    else if (!open) {
      const match = bullet.exec(text);
      if (match) yield { line, text, lead: match[1] ?? "", state: match[2], end: () => endOfItem(lines, line) };
    }
  }
}

/** Finds each item by its marker, so the text around the marker can change. */
export function findItems(lines: readonly string[]): FoundItem[] {
  const found: FoundItem[] = [];
  for (const { line, text, lead, state, end } of listLines(lines)) {
    const match = markerInLine.exec(text);
    const [slug, id] = [match?.[1], match?.[2]];
    if (slug && id) found.push({ slug: slug.toLowerCase(), id: id.toLowerCase(), line, lead, state, end: end() });
  }
  return found;
}

export const slugsIn = (text: string) => new Set(findItems(text.split("\n")).map(({ slug }) => slug));
