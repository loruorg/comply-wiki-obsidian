# comply.wiki for Obsidian

The plugin reads `/api/frameworks.json`, `/api/<slug>.json` and `/api/deadlines.json` of comply.wiki. The site adds
fields and never renames or removes one. Read the text at run time. Never put it in the package.

- `src/site.ts`, `checklist.ts`, `update.ts`, `progress.ts` and `dates.ts` import no `obsidian`, so Node tests them.
- Never send anything from the vault.
- The marker `^<framework>--<item>` is in the notes of users. Never change its form.
- The settings file keeps each text that the plugin wrote. An update needs it to tell the text of the site from the
  words of the user.
- iOS 15 has no lookbehind in regular expressions.

Before a push: `npm run lint`, `npm run build` and `npm test`. `test/obsidian/fixture.mjs` and `live.mjs` run the plugin
in a real Obsidian on Linux.

Release: raise the version in `manifest.json`, `package.json` and `versions.json`, push, then push the tag `X.Y.Z` (no
`v`). The release workflow builds the files, attests them and makes the GitHub release.
