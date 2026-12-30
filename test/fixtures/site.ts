/** A small site with two frameworks. The texts are invented for the tests. */
import type { Framework } from "../../src/site.ts";

const url = "https://comply.wiki";

export const soc2: Framework = {
  slug: "soc-2",
  designation: "SOC 2",
  revision: "2026-12",
  url: `${url}/soc-2`,
  scopeNotes: [{ kind: "warning", title: "A report is not a certificate", body: "It is an opinion." }],
  procedures: [
    {
      id: "before",
      title: "Before the window",
      kind: "checklist",
      intro: "Finish this first.",
      items: [
        { id: "scope", item: "System scope", response: "Defined", cite: "DC 200", detail: "Name the systems.", url: `${url}/soc-2#soc-2--scope` },
        { id: "auditor", item: "Audit firm", response: "Under contract", severity: "warning", detail: "Ask for the window.", url: `${url}/soc-2#soc-2--auditor` },
      ],
    },
    {
      id: "access",
      title: "Access control",
      kind: "checklist",
      items: [
        { id: "mfa", item: "MFA", response: "On", cite: "CC6.1", detail: "On each account.", url: `${url}/soc-2#soc-2--mfa` },
        { id: "reviews", item: "Access reviews", response: "Each quarter", url: `${url}/soc-2#soc-2--reviews` },
      ],
      notes: [
        { kind: "note", title: "Service accounts count", body: "They need an owner." },
        { kind: "caution", body: "A shared login has no owner." },
      ],
    },
    {
      id: "exception",
      title: "An exception",
      kind: "incident",
      items: [{ id: "cause", item: "Cause", response: "Known", detail: "Write it down.", url: `${url}/soc-2#soc-2--cause` }],
    },
  ],
};

export const gdpr: Framework = {
  slug: "gdpr",
  designation: "GDPR",
  revision: "2026-12",
  url: `${url}/gdpr`,
  procedures: [
    {
      id: "foundation",
      title: "Foundation",
      kind: "checklist",
      items: [{ id: "ropa", item: "Records of processing", response: "Written", cite: "Art. 30", detail: "One row for each purpose.", url: `${url}/gdpr#gdpr--ropa` }],
    },
  ],
};

/** The same framework after a change on the site: a new title, new texts, a new item, a new section and an item less. */
export function changedSoc2(): Framework {
  const next = structuredClone(soc2);
  next.revision = "2027-03";
  const [before, access] = next.procedures;
  if (!before || !access) throw new Error("The fixture has two sections.");
  before.title = "Before the observation window";
  before.intro = "Finish this before day one.";
  before.items[0] = { ...before.items[0]!, response: "Defined and signed", detail: "Name the systems and the people." };
  before.items.splice(1, 0, { id: "policies", item: "Policies", response: "Approved", detail: "All of them.", url: `${url}/soc-2#soc-2--policies` });
  access.items.pop();
  next.scopeNotes = [{ kind: "warning", title: "A report is an opinion", body: "It is not a certificate." }];
  access.notes = [
    { kind: "warning", title: "Service accounts count", body: "They need an owner and a review." },
    { kind: "note", title: "Contractors", body: "The same rules hold." },
  ];
  next.procedures.splice(2, 0, {
    id: "vendors",
    title: "Vendors",
    kind: "checklist",
    items: [{ id: "vendor-list", item: "Vendor list", response: "Current", url: `${url}/soc-2#soc-2--vendor-list` }],
  });
  return next;
}

export const frameworks = {
  frameworks: [
    { slug: "soc-2", designation: "SOC 2", fullName: "System and Organization Controls 2" },
    { slug: "gdpr", designation: "GDPR", fullName: "General Data Protection Regulation" },
  ],
};

export const dates = {
  dates: [
    { date: "2018-05-25", label: "GDPR applies", tentative: false, slug: "gdpr", designation: "GDPR", url: `${url}/gdpr` },
    { date: "2099-07-01", label: "A rule is due", tentative: true, slug: "gdpr", designation: "GDPR", url: `${url}/gdpr` },
    { date: "2098-01-01", label: "New rules apply", tentative: false, slug: "gdpr", designation: "GDPR", url: `${url}/gdpr` },
  ],
};
