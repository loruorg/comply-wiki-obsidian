import type { ComingDate } from "./site.ts";

/** The day in the user's time zone as an ISO date. */
export function isoDay(now: Date): string {
  const two = (part: number) => String(part).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export const datesAhead = (dates: readonly ComingDate[], today: string) =>
  dates.filter(({ date }) => date >= today).sort((a, b) => a.date.localeCompare(b.date));

export const datesText = (dates: readonly ComingDate[]) =>
  dates
    .map(
      ({ date, label, tentative, designation, url }) =>
        `- ${date} [${designation}](${url}): ${label}${tentative ? " (tentative)" : ""}`,
    )
    .join("\n");
