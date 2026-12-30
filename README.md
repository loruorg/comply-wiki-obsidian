# comply.wiki for Obsidian

Put a compliance checklist in a note, tick the items and see how much is left.

![The SOC 2 checklist next to a note with its progress](https://raw.githubusercontent.com/loruorg/comply-wiki-obsidian/main/store/checklist.png)

[comply.wiki](https://comply.wiki) is a free reference to 12 frameworks that SaaS companies get asked for: SOC 2,
ISO 27001, ISO 27701, HITRUST, FedRAMP, GDPR, CCPA, HIPAA, PCI DSS, EU AI Act, DORA and NIST CSF 2.0. You need no
account. It is a reference, not legal advice.

## Checklists

Run “Insert a checklist” and choose a framework. Each item is a task with the state it must be in and the clause:

```markdown
- [ ] System scope and boundary: Defined (DC section 200) ^soc-2--scope
```

The text is plain Markdown, so you can read and tick it without the plugin, and the Tasks plugin works with it. The
notes that go with a section are callouts after its items. In the settings you can leave out the details, links and
notes, or add a tag such as `#task`.

`^soc-2--scope` is an Obsidian block ID. The plugin finds the item by it, so keep it when you change the line. You can
also link to it: `[[SOC 2#^soc-2--scope]]`.

## Updates

“Update the checklists in this note” gets the current text from comply.wiki. It adds new items, changes the text that
changed and marks the items that the site no longer has. Your ticks, dates, tags and own lines stay. If you wrote an
item again in your own words, your words stay and the new text goes under them. One undo takes the update back.

To know its own text from yours, the plugin keeps the text it wrote in its `data.json`. On a device that does not have
that file, a changed text goes under the item too.

An item or a note that you deleted comes back. If an item does not apply to you, write `[-]` in its checkbox.

## Progress

Name one or more frameworks in a `comply` code block:

````markdown
```comply
soc-2
gdpr
```
````

The block counts the ticks in the vault, for each section. Items with `[-]` are not in the total, nor are the
sections for when something goes wrong. For the ticks of one note only, add the line `scope: note`.

## Dates

“Insert dates ahead” adds the coming dates of the frameworks you choose as a list, such as
`2027-12-02 EU AI Act: Annex III high-risk rules apply`.

## Network use

The plugin reads the checklists and dates from `https://comply.wiki/api/` when you run a command, and at most one time a
day for a progress block. Each request has the name and version of the plugin. It sends nothing from your vault and
has no telemetry. Progress works offline with the last copy.

## Install

Download `main.js`, `manifest.json` and `styles.css` from the
[latest release](https://github.com/loruorg/comply-wiki-obsidian/releases/latest) into
`.obsidian/plugins/comply-wiki` of your vault. Then turn on comply.wiki in Settings, Community plugins. It needs Obsidian
1.13 or later, on a computer, phone or tablet.

## Develop

```sh
npm install
npm run lint
npm run build
npm test
xvfb-run -a node test/obsidian/fixture.mjs /path/to/obsidian
xvfb-run -a node test/obsidian/live.mjs /path/to/obsidian
```

The last two run the plugin in a real Obsidian: one against a local site that changes, one against comply.wiki.

A mistake in a checklist goes to corrections@comply.wiki, a problem with the plugin to the
[issues](https://github.com/loruorg/comply-wiki-obsidian/issues). [The guide](https://comply.wiki/integrations/obsidian)
has each step.

## Star History

<a href="https://gitdebt.com/loruorg/comply-wiki-obsidian?ref=readme">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.gitdebt.com/api/repos/loruorg/comply-wiki-obsidian/chart.svg?theme=dark&animate=1" />
    <img alt="Cumulative GitHub stars for loruorg/comply-wiki-obsidian over time" src="https://api.gitdebt.com/api/repos/loruorg/comply-wiki-obsidian/chart.svg?theme=light&animate=1" />
  </picture>
</a>

## Contributors

<a href="https://gitdebt.com/loruorg/comply-wiki-obsidian?ref=readme">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.gitdebt.com/api/repos/loruorg/comply-wiki-obsidian/stats/contributors.svg?theme=dark&animate=1" />
    <img alt="Everyone who has landed commits in loruorg/comply-wiki-obsidian, ranked by commit count" src="https://api.gitdebt.com/api/repos/loruorg/comply-wiki-obsidian/stats/contributors.svg?theme=light&animate=1" />
  </picture>
</a>

## License

The code is MIT. The checklist text is under the [terms of comply.wiki](https://comply.wiki/terms): free to use and adapt
in your own work, client work included.
