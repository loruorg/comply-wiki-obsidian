import type { FoundItem } from "./checklist.ts";
import type { Framework } from "./site.ts";

/** What a `comply` code block asks for. */
export interface ProgressBlock {
  slugs: string[];
  scope: "vault" | "note";
}

export interface Row {
  title: string;
  done: number;
  total: number;
}

export interface Progress extends Row {
  url: string;
  /** False when no item of the framework is in the notes. */
  found: boolean;
  sections: Row[];
  /** The sections for when something went wrong. They are not in the total. */
  incidents: Row[];
}

/** Reads framework names, one or several on a line, and `scope: note` or `scope: vault`. */
export function readBlock(source: string): ProgressBlock | undefined {
  const block: ProgressBlock = { slugs: [], scope: "vault" };
  for (const line of source.toLowerCase().split("\n")) {
    const scope = /^\s*scope:\s*(.*?)\s*$/.exec(line)?.[1];
    if (scope === "note" || scope === "vault") block.scope = scope;
    else if (scope !== undefined) return undefined;
    else block.slugs.push(...line.split(/[\s,]+/).filter(Boolean));
  }
  block.slugs = [...new Set(block.slugs.map((slug) => slug.replace(/^https:\/\/comply\.wiki\//, "")))];
  return block.slugs.length ? block : undefined;
}

/**
 * Counts the ticks. An item in several notes is done when one of them has the tick. `[-]` is the
 * usual mark for a task that does not apply, so it is not in the total.
 */
export function countProgress(framework: Framework, items: readonly FoundItem[]): Progress {
  const states = new Map<string, string[]>();
  for (const { slug, id, state } of items)
    if (slug === framework.slug) states.set(id, [...(states.get(id) ?? []), state ?? " "]);

  const rows = framework.procedures.map(({ title, kind, items: wanted }) => {
    const row = { title, kind, done: 0, total: 0 };
    for (const { id } of wanted) {
      const state = states.get(id) ?? [" "];
      const done = state.some((mark) => mark.toLowerCase() === "x");
      if (done) row.done++;
      if (done || !state.every((mark) => mark === "-")) row.total++;
    }
    return row;
  });
  const sections = rows.filter(({ kind }) => kind !== "incident");
  return {
    title: framework.designation,
    url: framework.url,
    found: states.size > 0,
    done: sections.reduce((sum, { done }) => sum + done, 0),
    total: sections.reduce((sum, { total }) => sum + total, 0),
    sections,
    incidents: rows.filter(({ kind }) => kind === "incident"),
  };
}
