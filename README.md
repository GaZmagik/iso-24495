# ISO 24495 Plain Language Skills

Eight [Agent Skills](https://code.claude.com/docs/en/skills) that support plain language writing, document audits, code, and organisational implementation. They apply principles inspired by the ISO 24495 *Plain language* series.

The skills are plain `SKILL.md` files with agent-neutral wording. Any tool that reads the Agent Skills format can use them.

This repository also packages them as a Claude Code plugin with an **ISO 24495 output style** (`output-styles/iso-24495.md`). Select the style with `/output-style` to hold every response to the core rules without relying on skill activation.

## Skills

| Skill | Scope |
|-------|-------|
| `iso-24495-1` | **Core principles.** Governs all user-facing output: no filler preambles, short sentences and paragraphs, active voice, scannable structure, concrete instructions. |
| `iso-24495-2` | **Legal writing.** Extends the core skill for contracts, licences, and compliance text: standardised modal verbs, no legalese, named actors, structured conditional clauses, defined terms, cross-references that name what they point at, stable clause identifiers, a summary layer over the operative text, and section names a reader can navigate by. |
| `iso-24495-3` | **Science and technical writing.** Extends the core skill for documentation, architecture, and code review: progressive disclosure, exact file citations, defined acronyms, text alternatives for diagrams, and the stages placed inside the document levels of `iso-24495-5`. |
| `iso-24495-4` | **Organisational implementation (provisional).** A task skill for plain language gap analysis in organisations: a process-artefact sweep, a corpus audit, a five-dimension maturity model with deterministic scoring, and an append-only audit trend. Ships TypeScript tooling run with [Bun](https://bun.sh) (`bun test` covered). Based on the unpublished ISO/CD 24495-4 committee draft. |
| `iso-24495-5` | **Document design (provisional).** Extends the core skill for structuring complex documents: an opening block, visual hierarchy, navigation aids, layered detail, comparisons, consistent signalling, and a signpost for the reader who wanted a different document. Ships a decision record, a runbook and a design document template. Based on the unpublished ISO/WD 24495-5 working draft. |
| `iso-24495-code` | **Plain language in code.** Applies the principles to what a person reads in source: the order units appear in, their names, what comments say, and what an error tells the reader who hits it. Measured to change how Claude structures a file, at no cost to correctness. |
| `iso-24495-text-audit` | **User-invoked text audit.** Checks a selected `.md`, `.markdown`, or `.txt` file or directory. Reports mechanical findings with locations, without deciding validity or compliance. |
| `iso-24495-design-audit` | **User-invoked design audit.** Checks selected Markdown offline. On request, Jev gives a second opinion on opening purpose. A send needs agreement and a TypeSafe API key. |

The core skill activates the relevant writing skills automatically. It triggers `iso-24495-2` for legal content, `iso-24495-3` for technical content, and `iso-24495-5` for complex documents. A legal document always pairs with `iso-24495-5`, and a technical one does whenever its output is a document. Neither `iso-24495-text-audit` nor `iso-24495-design-audit` activates automatically.

All skills exempt internal reasoning. The writing skills preserve code blocks, commands, and logs untouched; `iso-24495-code` is the exception, because governing code is its subject. Technical and legal accuracy always supersede formatting rules.

## Installation (Claude Code)

Add this repository as a plugin marketplace, then install the plugin:

```
/plugin marketplace add https://github.com/GaZmagik/iso-24495.git
/plugin install iso-24495-plain-language@iso-24495
```

Use the full HTTPS address as shown. The short `owner/repo` form makes some Claude Code versions clone over SSH, which fails without GitHub SSH keys.

Or from a local clone:

```
/plugin marketplace add ./path/to/this/repo
/plugin install iso-24495-plain-language@iso-24495
```

## Installation (Codex CLI)

Codex reads the same marketplace manifest, so the plugin installs from the same address:

```
codex plugin marketplace add https://github.com/GaZmagik/iso-24495.git
codex plugin add iso-24495-plain-language@iso-24495
```

Or from a local clone, where `.` is the repository root:

```
codex plugin marketplace add .
codex plugin add iso-24495-plain-language@iso-24495
```

Every skill carries `agents/openai.yaml`, which gives Codex its display name, its short description, and the prompt Codex offers for it. Invoke a skill by name, as in `$iso-24495-1`, or ask for it in words.

Codex has no output style, so the same rules are a skill there: `iso-24495-style` holds the output style word for word, and a test keeps the two identical. It lives in `codex-skills/` rather than `skills/`, because Claude Code scans `skills/` and would otherwise offer a skill its output style already covers. Codex reads both directories, named in `.codex-plugin/plugin.json`.

Name the skill in your `AGENTS.md` to apply it to every response:

```
Apply `iso-24495-style` to every response.
```

Put that in your project's `AGENTS.md` or in `~/.codex/AGENTS.md`. An `AGENTS.md` inside a plugin is ignored, so a plugin cannot apply itself.

## Usage

Once installed, the agent loads the writing skills when their descriptions match the task. To apply one explicitly, ask for it by name, for example: "Apply `iso-24495-2` to this licence text."

Invoke `iso-24495-text-audit` directly and supply one file or directory. The skill reads only that path and leaves every change to the user:

```text
/iso-24495-plain-language:iso-24495-text-audit docs/policy.md
```

Invoke `iso-24495-design-audit` the same way. The offline audit and preview need no key. A TypeSafe API key is needed only to send an eligible opening after agreement.

```text
/iso-24495-plain-language:iso-24495-design-audit docs/guide.md
```

**Part 4 gap reports.** Use separate files for `--state` and `--out`. On Windows, two names for a new file, such as `report` and `report::$DATA`, can let the report overwrite the audit history. See [issue #51](https://github.com/GaZmagik/iso-24495/issues/51).

To enforce the core skill on every response, add a line to your agent's instruction file (`CLAUDE.md`, `AGENTS.md`, or equivalent):

```markdown
- ALWAYS activate and adhere to the `iso-24495-1` Plain Language skill across all responses
```

For agents without a plugin system, copy the `skills/` subdirectories into wherever the tool discovers skills.

## Disclaimer

This unofficial project is not affiliated with, endorsed by, or approved by the International Organization for Standardization (ISO). The skills contain original guidance inspired by the ISO 24495 series. They do not reproduce the text of any ISO standard.

Publication status: Part 1 published 2023, Part 2 August 2025, Part 3 May 2026. Parts 4 and 5 remain unpublished drafts (ISO/CD 24495-4 and ISO/WD 24495-5). Their skills are provisional guidance from public scope statements, to be revised when ISO publishes.

**Conformance disclaimer.** The full ISO 24495 texts are licensed and have not been consulted. These skills are built from public principles, published scopes, and common plain-language practice.

The principles derive from the International Plain Language Federation's freely published framework. Every quantitative rule here (sentence length, paragraph density, legalese, heading depth) is this project's own proxy. No rule is a clause of any standard.

Nothing this plugin produces is a statement of ISO conformance. No certification scheme exists for ISO 24495. "Aligned" in the skills means aligned with this project's interpretation, nothing more.

## Reference

Read the standard rather than this project's reading of it.

- **[ISO 24495-1:2023, Plain language, Part 1: Governing principles and guidelines](https://www.iso.org/standard/78907.html)**, the published standard these skills interpret. The ISO catalogue also carries Part 2 (legal writing) and Part 3 (science and technical communication).
- **[The International Plain Language Federation's definition and framework](https://www.iplfederation.org/iso-standard/)**, freely published, and the source of the four governing principles used here.
- **[Plain Language Association International on the ISO standard](https://plainlanguage.com/what-is-plain-language/iso-plain-language-standard/)**, background on how the standard was drafted and what it covers.

The ISO texts are licensed, so the standards themselves cost money. The guidance here is built from the freely published material above. Test documents that other people wrote are listed, with their licences, in `skills/iso-24495-4/tests/fixtures/known-good/SOURCES.md`.

## What the engine reads

A rule can only be as right as the text it reads. So the engine parses Markdown the way CommonMark describes it: each line is matched against the containers already open, then against any container it starts. What remains is the block a rule measures. That is what lets a wrapped list item, a quotation continuing without its marker, and a heading written inside a list all be read correctly.

**Measured, because a reader reads them:**

- paragraphs, wherever they sit;
- list items, which are often the longest sentences in a document;
- quotations, including GitHub alerts such as `> [!WARNING]`;
- headings, at any depth and in any container, through the heading rules, `link-text`, `image-alt`, `generic-alt`, `provisional-label` and the five word rules named below. `acronym-undefined` reads a definition in a heading and reports uses in prose, while `heading-acronym-undefined` reads headings as [Heading acronyms](#heading-acronyms) describes. Seven layout rules read headings too: `opening-version-date`, `contents-list` and `overview-label` find a title and sections, and `empty-signpost` an empty referral heading, and `uncited-numbering` checks numbered headings. `adjacent-alerts` reads an underline that may make an alert one, `bullet-paragraphs` reads a heading or underline that leaves an item unread. Given `--before`, the two-version comparison counts the headings a restructure adds or removes, once for each heading.

The user-invoked audits also read headings to check for a title and opening prose.

**Not measured, because they are not sentences:**

- fenced and indented code, which is a specimen rather than advice to give back to the writer. `adjacent-alerts` reads no alert below a `<` in it, nor any of a kind whose marker it defines as a link label. Nor does it read one below a line in it that opens an empty quotation or list item, such as `>>`. `bullet-paragraphs` reads no item below a line in it shaped like a fence, or one that starts HTML running past a blank line, such as `<!--`. `heading-acronym-undefined` can count a definition in it;
- tables, whose cells belong to a grid. Five rules read their cells and report findings in them: `table-header`, `link-text`, `image-alt`, `generic-alt` and `provisional-label`. `acronym-undefined` reads a definition in a cell, `adjacent-alerts` reads no alert below a `<` in one, and `bullet-paragraphs` no item below one holding `<!--`. Two layout rules, `opening-version-date` and `contents-list`, read an edition field or a contents list set out in a table, and `empty-signpost` counts a table beneath a referral heading as content. Given `--before`, the two-version comparison compares their cells too;
- YAML front matter, which is metadata, unless the audit is told the text has none. `adjacent-alerts` reads no alert below a `<` in it, or below a line in it that opens an empty list item. Nor does `bullet-paragraphs` read an item below a line in it shaped like a fence, starting HTML that runs past a blank line, or opening an empty list item. `heading-acronym-undefined` can count a definition in it;
- a GitHub alert label, which is a label, though `adjacent-alerts` reads it to tell one kind of alert from another;
- a task marker, which is a control rather than two words.

The parser is checked against the CommonMark reference implementation. 302 documents are recorded in `skills/iso-24495-4/tests/fixtures/reference-blocks.ts`, and every one that this engine reads differently carries the reason why. The reference is not a dependency: it was installed outside the repository, asked once, and its answers kept.

Four conditions on a document's plain text are known to go with this engine reading its structure differently from CommonMark or a browser. One is a fence straight after the end of a comment, a processing instruction or a declaration on the same line. Another is a line shaped like a fence inside front matter, which CommonMark, having no front matter, may read as a fence. A third is a raw element start tag, such as pre, whose end lines differ. After it, the first line holding any raw element's exact end tag is not the first holding its own end tag, spaced or not (either may be missing).

The fourth is a tag or further markup after a comment, an instruction, a declaration or a `<![CDATA[` section, in the HTML block that it starts. An example is `<!-- note --><span hidden>`. A browser can hide or show such text in ways the engine does not follow. Such a line shown as code, in a fence or indented, does not count.

Every audit sets aside a document that meets one of these conditions. It names the file and the reason, and gives it no finding and no Jev request. The text, corpus and design audits count it as a skipped entry, not a file read. The pull request audit says it did not check such a description, and still exits 0.

Given `--before`, a comparison with any such version compares nothing, and names each such version and its reason. The conditions are broad, so some documents that only resemble them are set aside too, such as one with a raw element start tag in inline code. They are not every way the two readers differ, and issue #95 records others.

Three kinds of difference are now fixed. A fence inside a generic HTML block, such as one that `<div>` opens, now ends where the block ends. Where a comment, a processing instruction, a declaration or a `<![CDATA[` section starts an HTML block, the rest of its closing line is read as text, as CommonMark reads it. It holds no fence, Markdown link, image, table row or heading, and it joins no line below it.

The first condition above still sets aside a document with a fence after a comment, an instruction or a declaration. A fence after a `<![CDATA[` section is read as text.

A list item whose line ends at its marker now takes its content from one column past the marker, and no line below continues it lazily. A blank line straight after any empty list item ends it.

These differences remain. The engine does not know when it meets one:

- [Issue #46](https://github.com/GaZmagik/iso-24495/issues/46) covers table rows without pipe characters. The audit can read them as prose. Put pipes around each row to avoid this.
- A `##` line inside a generic HTML block counts as a heading, though it shows as text. Other Markdown in such a block is read as it was before, too.
- A list marker followed by spaces or a tab and nothing else still takes its content column from those spaces. The renderers agree on text below such a marker, but disagree on a fence that closes outside the item.
- Text below an empty quotation, such as a line holding only `>`, is read as part of the quotation. Both renderers show it outside.
- A browser hides everything after an unclosed comment. The engine stops hiding at the end of the list item or quotation that holds the comment.
- A `<![CDATA[` section inside a generic HTML block is read as a line of that block. A browser hides it up to its first `>`.
- Words inside hidden HTML in a paragraph or an HTML block, such as a span or a div marked hidden, can reach the findings and the Jev opening.
- Words that a stylesheet or a class hides can reach the findings and the Jev opening.
- Where commonmark.js and Bun disagree, the engine may follow either. Known cases are `<Div >`, `<Div` followed by a no-break space, an empty item inside another such as `- -` above a fence, tabs, byte order marks and lowercase declarations.

## User-invoked text audit

The `iso-24495-text-audit` skill audits a selected `.md`, `.markdown`, or `.txt` file or directory. It uses the same rule engine as the Part 4 corpus audit. It reports each finding with its file, line, rule, and explanation.

The audit is written for English and supports English only. The skills and output style are instructions a model interprets, so they are not limited to English in the same way.

Its word rules match English words and phrases: `legalese`, `doublet`, `wordy-phrase`, `filler-opening`, `complex-word`, `double-negative`, and the phrases `link-text`, `provisional-label` and `generic-alt` look for. The `filler-opening` rule checks only the opening prose. The `link-text` rule also flags empty labels and labels that are bare web addresses.

Five word rules read headings as well as prose: `legalese`, `doublet`, `wordy-phrase`, `complex-word`, and `double-negative`. The rules about sentences and paragraphs read prose only, because a heading is not a sentence.

Those five rules, `acronym-undefined` and `prose-enumeration` read through paired emphasis marks, so `in **order** to` is the phrase `in order to`. A block whose lines hold `[`, `<`, `://` or `www.` is the exception: its marks stay, because pairing them around a link reported words no reader sees. A phrase split by emphasis is therefore missed in a block that holds a link, a bare web address, a task marker, an HTML tag or a bracket in code.

The `sentence-length` and `sentence-average` rules count words separated by whitespace, including spaces and line breaks, and use English benchmarks. The `paragraph-length` rule counts sentences, with a limit of five.

The `prose-enumeration` rule flags three or more distinct ranks in a prose block, including rank one. It recognises English ordinal words and numbered markers from one to six.

The audit reads Markdown as written and does not interpret raw HTML. It sets HTML tags aside and reads the text between them, even where GitHub would hide or change that text.

A leading `---` block is front matter, which the prose checks set aside as metadata. Text that cannot carry metadata, such as a pull request description, takes `--no-front-matter`, and the block is then read as text.

Eight Markdown layout rules add contents navigation, an edition metadata advisory, unordered bullet depth and one paragraph to a bullet. They also add an overview before detail, an empty signpost check, an adjacent alerts check and a question about heading numbers.
Their [recognition limits](skills/iso-24495-text-audit/SKILL.md#markdown-layout-recognition) remain unmeasured on a corpus, with four exceptions. The `empty-signpost`, `adjacent-alerts` and `bullet-paragraphs` rules were run on one, as their paragraphs below say.

On 822 third-party Markdown files, `uncited-numbering` asked 11 questions and abstained on 197 files. Without its empty-container guard it abstained on 164 and asked the same 11. Whether those questions were right was not measured.

The edition advisory applies only to titled documents and asks whether readers need a version or date.
Files named `readme`, `contributing`, `security` or `pull_request_template` are exempt in any folder, regardless of case or extension.
Text audited with `--no-front-matter` is also exempt.
Front-matter keys `version`, `date`, `updated` and `last_updated` satisfy it at the top level or directly under `metadata`.
Visible opening fields still require a recognised version or date.

Front matter is parsed once; aliases resolve before checking for a declared field.
A non-empty trimmed string, finite number or date counts, including `version: banana`.
The field's format is not validated, because YAML can change number spelling and resolve aliases.
Booleans, null, empty strings, maps, lists, other nesting and malformed front matter do not count.

The `empty-signpost` rule reports a heading worded as a referral, such as `See also`, with nothing beneath it up to the next heading at its level or above.
A deeper heading, a comment, a one-line link definition, a thematic break or invisible text alone leaves it empty.
Any other line counts as content, raw HTML other than a comment included, so some sections that show nothing go unreported.
To clear it, list where else to go beneath the heading, or remove the heading when nothing else exists.
It found none in 822 third-party Markdown files or in this repository's own documents, so its precision is unmeasured.

The `adjacent-alerts` rule reports a GitHub alert, such as `> [!NOTE]`, that follows an alert of the same kind with only blank lines between.
Alerts of different kinds, and alerts with anything else between them, are not reported.
It reports only alerts it is sure of, so it misses some, such as any below a `<` or straight below a line that is not blank.
Nor does it read any below a line that opens an empty quotation or list item, such as `> >` or `-`, because its parser misreads what follows one.

To clear it, merge the two alerts; when they serve different purposes, the finding can stand, because the rule does not read what they say.
It found 2 in 1 of 822 third-party Markdown files, each two alerts of one kind with only a blank line between, and none in this repository's own documents.

The `bullet-paragraphs` rule reports an unordered list item that holds two or more paragraphs and nothing else, and names how many.
Blank lines between items do not count, so a loose list of one-paragraph items is not reported, and ordered items are not read.
An item that holds anything else is not read, such as code, a quotation, a nested list, a table or a paragraph that is one code span.
It misses some items, such as any four or more columns in and any below a line shaped like a fence, fenced code included.
On the corpus named below, that fence guard alone leaves unread 7 of the 18 items it would otherwise report.

To clear it, join the paragraphs into one paragraph on one idea, or promote the item to a subsection.
It found 11 in 4 of 822 third-party Markdown files, 8 of them in one file, and none in this repository's own documents.
Each of the 11 was read and judged a true finding.

### Heading acronyms

The `heading-acronym-undefined` rule reads Markdown alone. It is a heuristic that looks for an acronym of 2 to 4 capitals that a heading of level 2 to 6 uses before the document explains it.
It can report an acronym on a shipped list of 1342, and an acronym that `acronym-undefined` reports can go unreported here.
It judges where a heading sits by the heading's first source line, so it can report some headings inside lists and quotations, and skips others.
Some words it flags are names, such as `TODO`, `PHP` and `AMD`, and its finding says so; leave a name as it is.

It was measured once on 63 warnings sampled from public READMEs and contributing guides. It kept 44, and 38 were right: a strict precision of 86.4 per cent, with a 95 per cent interval of 72.7 to 94.8 per cent.
It misses acronyms off its list, such as `PVC` and `NFT`, and it passes over some headings to avoid false warnings.
Clause 2c's limits in the checklist say more. The list is frozen measurement data, and changing it voids the figure.

### Heading numbering and declared facts

The `uncited-numbering` rule asks whether readers need to cite numbered headings when it finds no citation by number in the file.
It needs at least two numbered headings outside lists and quotations, including a neighbouring pair such as `1.` and `2.`.
It excludes the first level-1 heading and can check a document without a title.
References such as `see section 2`, `the second step` and `#2-setup` count, even across a line break.
The check searches code, comments and front matter for citations and skips contents sections, including `On this page`.

If front matter, HTML, a table or a fence makes the heading reading uncertain, the report names the file and explains why it skipped the numbering check.
An empty list item or quotation, such as `-` or `>` alone, has the same effect when a line shaped like a fence stands anywhere below it, however far down.
The JavaScript Object Notation (JSON) report lists these files under `numberingSetAside`.
The other checks use the ordinary audit rules for those files.

The text, design and corpus audits read `.iso-24495-4/document-facts.json` under the project directory.
Use version `1` and the file's exact report path, with forward slashes.

```json
{"version": 1, "documents": {"docs/guide.md": {"headingNumbers": "cited"}}}
```

Use `cited` when readers cite the numbers, including from outside the file.
Use `not-cited` for advice to remove the numbers when the check would otherwise ask a question.
The report lists each applicable declaration and counts what it changed, including when it changed nothing.
The JSON report holds this information under `declared`.
The pull request description check has no project declarations.

### Other text checks

The existing rules cover sentence length, sentence averages, paragraph length, legalese, and heading depth. They also cover `heading-skip`, `heading-style`, `acronym-undefined`, `doublet`, `prose-enumeration`, `link-text`, `image-alt`, `generic-alt`, `wordy-phrase`, `complex-word`, `double-negative`, `filler-opening`, `table-header`, and `provisional-label`.

The `provisional-label` rule asks a document that cites ISO 24495-5 or its skill to say that the standard is an unpublished draft. One paragraph, list item, heading or table row that cites it must say so, and code and quoted text are skipped.

The `generic-alt` rule reports alternative text that is only one word naming the kind of image, such as `image` or `logo`, or only a file name, such as `IMG_0042.jpg`. It reads Markdown images and the alt attribute of HTML images, and code is skipped. It can miss some spellings of an image and report text that renders no image. Clause 12b's limits name examples.

The `link-text`, `image-alt` and `generic-alt` rules serve readers who hear or touch a document rather than look at it. A screen reader can list every link with no sentence around it, and an image without alternative text is silence. Alternative text such as `image` tells them only that an image is there.

The result reports zero findings when no implemented rule fires. That result does not prove the text suits its audience or purpose.

The shipped acronym list stays universal, so a technical vocabulary needs naming per project. Create `.iso-24495-4/acronyms.json` with the terms your readers already know:

```json
["SQL", "SDK", "CSS", "IDE"]
```

An unreadable or malformed file leaves the shipped list alone, because an advisory tool must never be the reason a document cannot be checked.

The skill never runs automatically. It requires Bun and does not alter the selected text.

Directory audits skip selected or nested symbolic links and directory junctions. The result reports each skipped entry instead of reading beyond the selected path or following a cycle.

Given `--before`, the audit also compares one restructured file with its original, as the [two-version comparison](skills/iso-24495-text-audit/SKILL.md#two-version-comparison) describes. It lists the wording dropped, added or reworded, and each number and code span not found as written in the new version or in readings of its markup. Where the new version leaves markup open across a block's end, as the comparison reads blocks, it lists no value and says so. Where markup a renderer drops or moves, such as an HTML tag, splits a value a reader sees whole, the value may be listed until it is written whole. It also lists kept wording that moved or that stands in a new order against its neighbouring steps.

It reads wording, not meaning, and the design audit does not take `--before`. It refuses a file reached through a symbolic link or a directory junction anywhere on its path when it checks that path. A link put there while it runs is not caught.

## User-invoked design audit

Both audits run locally by default.
For Markdown, they check for a level-1 title, ask whether a title without opening prose needs an opening sentence, and prompt the reader to check common colour words in prose.
The [recognition limits](skills/iso-24495-text-audit/SKILL.md#local-markdown-checks) explain what those rules miss.
The prompts leave purpose and colour reliance to the reader's judgement.

The design audit covers part of Part 5, an unpublished draft.
The text audit also accepts `.txt` files for its mechanical checks.

Opt in to a Jev second opinion on opening purpose.
Use `--jev-preview` in either audit to preview a send.
The design audit uses `--send` to request a send and the text audit uses `--jev --send`.

The preview shows the exact opening text for each request, with invisible characters escaped.
Each request carries the opening text shown in the preview, the model ID and the full wording of the purpose and reader questions.
Only the purpose answer produces a decision.
The client validates the reader answer and discards it.

If a closed leading `---` block fails the calibration's front matter check, the preview names the file and queues no request for it.
Both audits still report local findings for that file.

Both audits use the arm A request with `jev-1.16.0` and reject replies from other models.
The purpose question asks whether the opening states the reader's task, the document's scope, both or neither.
The audit compares exact decimals without rounding.

- It flags a failure only when the probability of "both" is exactly 0.00. Otherwise it reports "unsure" and asserts no fault.
- Within failures, it reports "neither" only when that option wins outright with a probability of at least 0.93.

The original cut-offs failed on 3,000 openings in revision 12.
We used those results to choose new cut-offs and fixed them before drawing a fresh sample.
Both decisions passed once on 2,000 fresh openings in revision 13.
They also passed when we counted all errors but credited correct answers only for unique openings.

We used GitHub's MIT or Apache-2.0 licence label without screening the content.
Three model families provided labels. The owner labelled five items.

Model behaviour may drift. [TypeSafe also warns that probabilities can change between versions](https://docs.typesafe.ai/changelog).
The [one-sided 95% lower bounds](skills/iso-24495-design-audit/SKILL.md#checks-and-calibration) measure agreement with the labels, assuming independent clusters.
They give no probability of success for an individual document.
Only opening purpose has calibration evidence for this model.

The preview counts requests, not attempts, and each request may be sent up to six times.
A request sent again for any reason may be charged again.

[TypeSafe rates](https://docs.typesafe.ai/models) follow Coordinated Universal Time (UTC).
A million input tokens cost $0.021 through 31 December 2026 and $0.042 from 1 January 2027.
Output tokens are free. The preview measures bytes, so it cannot give an exact cost.

Retention and live transport behaviour have not been checked.
Read the [privacy policy](https://typesafe.ai/legal/privacy-policy) and [Data Processing Agreement](https://typesafe.ai/legal/data-processing).

Show the disclosure and wait for the user's agreement before each send. Agents must never add `--yes`.

When there are requests to send, the command shows its own plan.
If standard input and output are both terminals, type exactly `yes` at the controlling terminal, even with `--yes`.
If either is not a terminal, the command requires `--yes` and skips the prompt.
Only the user may supply that flag, though the command cannot tell who supplied it.

`--send` alone never gives agreement. The command does not compare its plan with a separate `--jev-preview` run.

After agreement it rechecks the selected paths, openings and reasons for refusing documents once before sending.
If any differ, it stops without sending. Retries use the same captured bytes.

The reports list mechanical findings, local Markdown findings and any Jev results in separate sections and JSON properties.
JSON defaults to excerpts and state hashes.
Full judged opening text requires `--include-judged-text --json <requested-report-path>`. The preview discloses the local export.

Credentials and raw responses are never saved.
A local send log records transmission rather than proof of agreement.

Sending requires Bun and a key in `TYPESAFE_API_KEY`.
Bun can load `TYPESAFE_API_KEY` from a `.env` file in the working directory. You still need to agree before sending.

The client permits four concurrent requests and six attempts for each request, with a 30-second timeout per attempt.
It retries connection failures, timeouts, 429, 5xx and answers that fail a value check, and never replaces an accepted answer.

The client checks the probability sum first with floating-point arithmetic and then with exact decimals.
Both checks allow a difference of 0.01 from 1.
Rounding in the first check can cause a retry even when the exact sum is 0.99 or 1.01.
See [issue #98](https://github.com/GaZmagik/iso-24495/issues/98).

A reply that is not JSON, or that names another model, ends its request with no further attempt.
Once a request fails, no new request starts, but up to three requests already started still finish.
A failed request discards every Jev verdict and the report states incomplete execution. Local findings stay available through catalogue or service failure.

The line after "Execution: incomplete." gives the first failure in fixed words, and the JSON report holds the same words in `jev.failure`.
Separate words cover a rejected key or permission, any other HTTP refusal, a rate-limited or unavailable service, no answer, no valid answer, another model, a malformed reply and cancellation.
The words never include the service's reply or the key. An unexpected error prints a generic line instead of its own message.

Exit codes are 0 for completed or preview, 1 for local failure, and 2 for invalid arguments or missing agreement.
Code 3 covers service, response, model and calibration failures, including HTTP 401 and 403.
It also covers unexpected errors, whose messages stay hidden.

Code 4 means the key is missing, blank or contains a control character. The client checks this locally.
Findings and unsure results never change a completed audit's exit code.

## Testing policy

Run `bash scripts/check.sh` before you push. That script is the whole gate, and GitHub Actions runs the same file on every pull request. A failure on the server therefore reproduces locally with one command. New checks belong in the script, never in the workflow.

Run `bun install` once after you clone, and have Node on your path. The gate runs a type check and a linter before the tests, and both are development dependencies. The linter starts on Node. The gate installs exactly what `bun.lock` records, and stops when that file and `package.json` disagree.

Four tests need the historical calibration documents. They check the file hashes, extraction and request bytes, allowing only the model ID to change. The plugin omits those documents because they contain other people's text. To run the four tests, set `ISO_24495_CALIBRATION_FIXTURES` to a folder holding `requests.json` and `extraction.json`. Without those files, the four tests are skipped, and the test run shows them as skipped.

A user of the plugin installs none of this. So the gate copies the working tree to a place with nothing installed, and runs every shipped command there, in each documented mode that works offline. Bun is told not to fetch a missing package during that run.

Each command there runs in an environment the gate builds, not the one in your shell. It holds the option above, and a home and a temporary directory of the gate's own. One thing is inherited: the path the system searches for programs, so that `bun`, `bash`, `git` and `env` are found. A different `bun` on that path is a different result.

The copy needs a place with no `node_modules` directory above it. The gate uses `TMPDIR` when that is set and clean. Otherwise it tries the system's temporary directory, then the directory holding the repository. It uses the first clean one and says which.

Where none of the three can be written to and is clean, the gate stops and says so. Then set `TMPDIR` to a directory you can write to, with no `node_modules` in it or above it. One likely cause is a stray `node_modules` directory in your home directory, above both your checkout and your temporary directory.

That run proves each command loads and runs in those modes with nothing installed. It does not prove that every path through a command does. A send and a live fetch are not run. A test also refuses a package named outright in a shipped import, which catches the plain mistake early.

These guards catch accidents. The gate catches a package import written by name in shipped code. It also catches any shipped command that fails to load or run with nothing installed, in its documented offline modes.

It does not defend against a deliberate evasion, of which there are three kinds. A name can be computed while the code runs. A failure can be caught and hidden by the code. An edit to the lint configuration can change what a rule does without changing its entry, through inline configuration or a processor.

The person who reviews the diff covers those, because each is visible in the change that introduces it.

The rule on written imports reads five forms. They are a static `import` and an `export ... from`, and the calls `import()`, `require()` and `import.meta.require()` with the name as their first argument. A name handed to any other loader is not read by the rule, even when it is written out. `createRequire` and `require.resolve` are two such loaders. The run with nothing installed still catches such a load on any path it runs.

A pull request description is text a reader receives, so it is audited as well. It is not in the tree, so `scripts/check.sh` cannot reach it and a second workflow fetches it instead. The rule above still holds, because that workflow decides nothing: it hands the text to a checked-in script, which you can run over any file.

```bash
bash scripts/audit-pull-request-text.sh <file>
```

Findings are advice, and never fail the check. The script lists them in its log, and on the job's summary page when it runs on GitHub. No explanation of why a text suits its readers could satisfy a check that failed on findings.

The check fails in two cases only. It fails a description that is empty, because there is nothing to audit. It also fails when the audit does not run.

Empty means the source holds only white space, control or format characters, lone surrogates, characters marked default ignorable by Unicode, or U+FFFC.
U+FFFC is the object replacement character.
The check reads source characters and does not render the description.
So a description holding only an HTML comment, or only the braille blank, is not empty, and it passes.

A pass means only that the audit ran on a description that is not empty. It does not mean the description is clear.

A description has no front matter, so the check tells the audit there is none. A leading `---` block is then read as text, rather than set aside as metadata the way a repository file's is.

A file the script cannot read stops it with a different code, rather than any verdict about text. A review found the reason for that: a mistyped name beginning with a dash reached `dirname` as an option, and the script audited a neighbouring file and passed. A check that passes for the wrong target is worse than one that fails.

The script only starts one program, `scripts/audit-pull-request-text.ts`, which reads the file once. The text it tests for emptiness is therefore the text it audits. A directory or a symbolic link is refused like a file that cannot be read.

The file is opened once. Its text is read from that open file, and only where that is the regular file the path names. So a link put in its place between the check and the read is not followed.

Both workflows are required status checks on main, so a pull request merges only once each reports a pass. Each check takes its name from the job key inside its workflow, which is why those keys carry a warning against renaming them. Renaming one leaves a required check waiting for a report that never arrives, and every merge stops.

`bun test` always measures coverage. Every measured source file must cover 100% of lines and functions. Test files are excluded from those totals.

The current suite covers 100% of measured source lines and functions.

Bun reports line and function coverage only in this toolchain. We make no branch-coverage claim.

Logic-free composition roots are separate entry files. Tests never import them, so Bun excludes them from the coverage report. End-to-end tests still exercise those entries.

Every new test receives a mutation check. The implementation is deliberately broken, the test must fail, and the correct behaviour is then restored.

## TypeScript style

This project follows the [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html). It uses kebab-case filenames instead of snake_case and double quotes instead of single quotes. Both deviations match the wider ecosystem.

Two tools in the gate enforce the guide. The TypeScript compiler checks every file with `strict` on. It also has `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `noImplicitOverride` on. ESLint applies the rules in `eslint.config.mjs`: those Google's own `gts` package switches on, less its formatter, and each further rule of the guide that a linter can state. These cover names, braces, switch statements, assertions, exceptions and the disallowed features.

ESLint also refuses a cast on a read by index, because the cast would undo `noUncheckedIndexedAccess`.

Eight of these ESLint rules are deprecated, and ESLint 11.0.0 removes them: `eol-last`, `no-trailing-spaces`, `no-tabs`, `new-parens`, `no-extra-semi`, `brace-style`, `semi` and `multiline-comment-style`. No installed package replaces them, so they stay until that upgrade.

A lint that finds nothing proves little when a rule is switched off or weakened by mistake. So `eslint.config.mjs` states the enforced rules once, and a test reads that list.

The test asks ESLint which configuration applies to each TypeScript file. Every enforced rule must be set there as that list states it: an error, with the same options. It also gives the linter one deliberate breach of each rule, and requires an error for each.

A test holds the rules about comments, which a linter cannot see. Every top-level export needs a JSDoc comment, and no JSDoc comment may state a type. As configured, a comment in a file cannot change a rule or switch one off, and the gate fails on a warning. The testing policy above says what these guards do not defend against. Rules of the guide that no tool here checks are left to review.

## Why this project holds itself to these rules

This repository is both the tool and a user of the tool. Its shared gate audits every supported document, including this file.

That is deliberate. A plain language project that exempts itself has no claim on anyone else. The Part 4 maturity audit runs against this repository first, and its findings are acted on here first.

## Roadmap

All eight skills, the output style and the Codex style skill ship in v0.8.0. What remains:

- **When ISO publishes Part 4:** revise the provisional `iso-24495-4` skill against the published text. Its committee-draft text is not public, so the current maturity model is original guidance.
- **When ISO publishes Part 5:** revise the provisional `iso-24495-5` skill against the published text.

Plain-language checks on script comments were once planned for v0.5.0. That plan is cancelled. Comments are fragments, and checking them well would cost more machinery than the advice is worth.

## Licence

MIT
