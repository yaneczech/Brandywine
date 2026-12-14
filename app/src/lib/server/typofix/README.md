# Typofix data

- Source: [Typofix data](https://github.com/Typofix-org/typofix-data), release **2.0.0**
- Licence: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) — see `data/LICENSE`
- Copied files: `data/json/main/*/rules.json`, `data/json/supplemental/languages.json`, `data/json/supplemental/variables.json`
- Modifications: none to the data files. Brandywine uses each rule's `resolved.ecma` form, resolves remaining
  `@{Variable}` placeholders and layers brand settings (variant choice, switched-off rules, brand exceptions) on top.
- Variable resolution (per rule set): values = `variables.json` + the rule set's own `variables[].extend.ecma`
  (regex fragments, joined as `(?:a|b)` when matching; nested `@{…}` expanded). In a replacement a variable becomes
  the rule set's `preference.defaultValue.ecma`, or its single value; several values with no stated default are
  **not** guessed. `\u{…}`/`\x{…}` in replacements are decoded to characters.
- Unavailable rules (reported, never offered as binding): no value for a variable in that rule set, an ambiguous
  replacement variable, an upstream ECMAScript pattern with an escaped placeholder (`@\{QL1\}`, e.g. cs-CZ-x-01 #77,
  21 of the 26 sets), or a pattern the running JavaScript engine rejects (its message is kept as the reason).

Credit shown to readers (the `typofix_rules` block, Markdown export): the project name, version, repository and
CC BY 4.0 link above, and whether the data files were changed. The data files name no author or copyright holder, so
none is shown. `tests/unit/typofix-block.test.ts` checks `TYPOFIX_SOURCE` against this file and `data/LICENSE`;
if you change a data file, set `TYPOFIX_SOURCE.dataModified` to `true` and update the Modifications line.

To update: replace `data/json` with the new release, bump `TYPOFIX_SOURCE.version` in `index.ts` and run
`npm test -- typofix` (it compiles every rule of all shipped sets and checks each unavailable rule's reason
against the raw data).


New languages appear in Localization and Brand Settings after rebuilding with the updated
data. The catalogue lists entries that have a matching rule file in the bundle. Rule sets
that share a language are selected in Typography, where the manual can also set exceptions.
The catalogue controls typesetting coverage. Interface translations are maintained separately.


The public typesetting block uses the original rule names, descriptions and
example pairs supplied by this dataset, including when a description is in
English for a non-English rule set. It selects a short list of frequently
useful rules by stable rule ID from the active set and presents the remaining
rules in a separate expandable list. Both lists respect disabled rules.
