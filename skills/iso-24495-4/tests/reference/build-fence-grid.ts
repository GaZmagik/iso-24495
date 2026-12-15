// Rebuild `../fixtures/fence-grid-renderings.ts` from the CommonMark reference
// and from the base of pull request 104.
//
// The reference is not a dependency of this project, so it is installed
// outside the repository, as for `build-fixture.ts`. The base is a copy of
// design-audit at 3ad36ca, also outside the repository:
//
//   cd <a directory outside this repository>
//   bun add commonmark@0.31.2
//   mkdir base && git -C <repo> archive 3ad36ca skills scripts | tar -x -C base
//   NODE_PATH="$PWD/node_modules" bun <repo>/skills/iso-24495-4/tests/reference/build-fence-grid.ts "$PWD/base"
//
// For each document of `../fixtures/fence-grid-documents.ts` it records which
// planted headings the reference shows, and what the base reported through
// `auditText` with front matter read and with it switched off. The test in
// `../fence-grid.test.ts` reads that record beside Bun's renderer and the
// current parser, which need nothing installed.

import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { HtmlRenderer, Parser } from "commonmark";
import { documentsDigest, fenceGridDocuments, flagsDigit, PLANTED_HEADINGS, shownHeadings } from "../fixtures/fence-grid-documents.ts";

const baseRoot = process.argv[2];
if (baseRoot === undefined) throw new Error("Name the directory that holds the base's skills folder.");
const scripts = join(resolve(baseRoot), "skills", "iso-24495-4", "scripts");
const { auditText } = await import(pathToFileURL(join(scripts, "audit-corpus.ts")).href);
const { blocksInDoubt } = await import(pathToFileURL(join(scripts, "lib", "block-doubt.ts")).href);

interface Finding { rule: string; line: number }

const parser = new Parser();
const renderer = new HtmlRenderer();
const documents = fenceGridDocuments();
let shown = "";
let base = "";
const disagreed: Record<number, [string, string]> = {};
for (const [index, { text }] of documents.entries()) {
  const reference = shownHeadings(renderer.render(parser.parse(text)));
  const bun = shownHeadings(Bun.markdown.html(text));
  shown += flagsDigit(reference);
  const lines = text.split("\n");
  const outcomes: string[] = [];
  for (const reading of [{}, { frontMatter: false }]) {
    const setAside: boolean = blocksInDoubt(text, reading);
    const findings: Finding[] = setAside ? [] : auditText(text, { markdown: true, fileName: "guide.md", ...reading });
    base += flagsDigit([
      setAside,
      findings.some(finding => finding.rule === "empty-signpost"),
      findings.some(finding => finding.rule === "opening-version-date" && lines[finding.line - 1] === `# ${PLANTED_HEADINGS[0]}`),
      findings.some(finding => finding.rule === "uncited-numbering"),
    ]);
    outcomes.push(setAside ? "set aside" : findings.map(finding => `${finding.rule}:${finding.line}`).sort().join(" "));
  }
  if (String(reference) !== String(bun)) disagreed[index] = [outcomes[0] ?? "", outcomes[1] ?? ""];
}

const fixture = [
  "// Which planted headings the CommonMark reference, commonmark.js 0.31.2, shows",
  "// in each document of `fence-grid-documents.ts`, and what design-audit at",
  "// 3ad36ca reported there. Bun's renderer was asked too, and where the two",
  "// renderers disagree the base's whole report is kept.",
  "//",
  "// Rebuild this file with `../reference/build-fence-grid.ts`. Never edit it by hand.",
  `// ${documents.length} documents, ${Object.keys(disagreed).length} where the renderers disagree.`,
  "",
  "/** The digest of the documents this record is of, from `documentsDigest`. */",
  `export const FENCE_GRID_DOCUMENTS_DIGEST = "${documentsDigest(documents)}";`,
  "",
  "/** One digit for each document: the planted headings the reference shows, as `flagsDigit` writes them. */",
  "export const REFERENCE_SHOWN = [",
  ...rows(shown),
  "].join(\"\");",
  "",
  "/**",
  " * Two digits for each document, with front matter read and then switched off:",
  " * whether the base set it aside, reported `empty-signpost`, gave the edition",
  " * advisory on the planted title, and asked `uncited-numbering`.",
  " */",
  "export const BASE_OUTCOMES = [",
  ...rows(base),
  "].join(\"\");",
  "",
  "/** The base's whole report, rule and line, where the renderers disagree, in both readings. */",
  `export const BASE_REPORTS_WHERE_RENDERERS_DISAGREE: Readonly<Record<number, readonly [string, string]>> = ${JSON.stringify(disagreed, null, 2)};`,
  "",
].join("\n");
writeFileSync(join(import.meta.dir, "..", "fixtures", "fence-grid-renderings.ts"), fixture);
console.log(`${documents.length} documents, ${Object.keys(disagreed).length} where the renderers disagree.`);

/** The letters split into quoted lines of 96, for the fixture. */
function rows(letters: string): string[] {
  const out: string[] = [];
  for (let at = 0; at < letters.length; at += 96) {
    out.push(`  "${letters.slice(at, at + 96)}",`);
  }
  return out;
}
