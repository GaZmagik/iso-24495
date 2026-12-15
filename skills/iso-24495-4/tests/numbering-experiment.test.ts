import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditText, runCli as runCorpus } from "../scripts/audit-corpus.ts";
import { runCli as runText } from "../../iso-24495-text-audit/scripts/audit-text.ts";
import { runCli as runDesign } from "../../iso-24495-design-audit/scripts/design-audit.ts";
import { realDependencies, runCli as runPr } from "../../../scripts/audit-pull-request-text.ts";
import type { DeclaredReport } from "../scripts/lib/document-facts.ts";
import type { Findings } from "../scripts/lib/types.ts";

const sections = "## 1. Prepare\n## 2. Open\n";
const guide = "# Guide\n\nOpen the green door.\n\n";
const wordyGuide = "# Guide\n\nIn order to open the green door, turn the handle.\n\n";
const emptyListAndFences = "-\n ~~~\n~~~\n~~~\n\n";
const emptyContainerReason = "a possible code fence follows an empty list item or quotation";

function numbering(text: string): number[] {
  return auditText(text, { markdown: true }).filter(({ rule }) => rule === "uncited-numbering").map(({ line }) => line);
}

interface ExperimentReport extends Findings { mechanical?: Findings; declared: DeclaredReport }

function readReport(report: string): ExperimentReport {
  return JSON.parse(readFileSync(report, "utf8"));
}

function textReport(argv: string[], report: string): ExperimentReport {
  expect(runText(argv, () => {}, () => {})).toBe(0);
  return readReport(report);
}

function questions(report: Findings) {
  return report.files["guide.md"]?.violations.filter(({ rule }) => rule === "uncited-numbering");
}

test("counts real headings in ordinary YAML documents, including list and scalar values", () => {
  const yaml = "---\ntags:\n  - guide\ndescription: |\n  <span>Read me</span>\n---\n\n";
  expect(numbering(yaml + guide + sections)).toEqual([12]);
  expect(numbering("---\nlabel: Guide\n...\nUse a | b.\n\n" + guide + sections)).toEqual([10]);
});

test("only a visible heading can be the target of a citation to this document", () => {
  const text = guide + sections + "\n~~~markdown\n## 8. Checks\n~~~\n\nSee section 8 of the supplier manual.\n";
  expect(numbering(text)).toEqual([5]);
  expect(numbering(text + "\nSee section 2.\n")).toEqual([]);
});

test("a navigation section headed On this page does not cite the headings", () => {
  const index = "## On this page\n\n- [Prepare](#1-prepare)\n- [Open](#2-open)\n\n";
  expect(numbering(guide + index + sections)).toEqual([10]);
  expect(numbering(guide + index + sections + "\nSee section 2.\n")).toEqual([]);
});

test("the long s in a number word has the same value as an ordinary s", () => {
  expect(numbering(guide + "## 0. Start\n## 1. Open\n\nSee section \u017Fecond.\n")).toEqual([5]);
  expect(numbering(guide + sections + "\nSee section \u017Fecond.\n")).toEqual([]);
});

test("only the numbering check abstains when a block may cross the metadata boundary", () => {
  const cases = [
    "---\nnote: |\n  <!-- open comment\n---\n\n" + guide + sections,
    "---\nnote: |\n  <div>\n---\n" + sections,
  ];
  for (const text of cases) {
    const notices: unknown[] = [];
    const findings = auditText(text, { markdown: true, onNumbering: outcome => notices.push(outcome) });
    expect(notices).toEqual([{ kind: "abstention", reason: expect.stringContaining("front matter") }]);
    expect(findings).not.toContainEqual(expect.objectContaining({ rule: "uncited-numbering" }));
  }
  expect(numbering("---\nnote: |\n  <div>\n---\n\n" + sections)).toEqual([6]);
  const notices: unknown[] = [];
  auditText("---\nnote: |\n  <div>\n---", { markdown: true, onNumbering: outcome => notices.push(outcome) });
  expect(notices).toEqual([]);
});

test.each([
  ["bare bullet with tildes", "-", " ", "~~~"],
  ["bare bullet with backticks", "-", " ", "```"],
  ["bare ordered marker", "1.", "  ", "~~~"],
  ["ordered marker with trailing spaces", "1.  ", "    ", "~~~"],
  ["nested bullet", "- -", "   ", "~~~"],
  ["indented bullet", "  +", "   ", "~~~"],
  ["ordered parenthesis", "12)", "   ", "```"],
  ["bullet in a block quote", "> -", ">  ", "~~~"],
  ["nested block quote", "> >", "> > ", "```"],
  ["lone quote marker", ">", "> ", "~~~"],
  ["lone quote marker with padding", ">  ", "1. ", "```"],
])("a fence after an empty container makes K abstain for %s", (name, marker, indent, fence) => {
  const text = ["# Guide", "", marker, indent + fence, fence, fence, "", sections].join("\n");
  for (const frontMatter of [true, false]) {
    const outcomes: unknown[] = [];
    const findings = auditText(text, { markdown: true, frontMatter, onNumbering: outcome => outcomes.push(outcome) });
    expect(findings.filter(({ rule }) => rule === "uncited-numbering")).toEqual([]);
    expect(outcomes, name).toEqual([{ kind: "abstention", reason: emptyContainerReason }]);
  }
});

test("a body fence after a marker in front matter only makes K abstain when front matter is read as text", () => {
  const text = "---\nnote: |\n  -\n---\n\n~~~\nexample\n~~~\n\n" + sections;
  expect(numbering(text)).toEqual([10]);
  const outcomes: unknown[] = [];
  const findings = auditText(text, { markdown: true, frontMatter: false, onNumbering: outcome => outcomes.push(outcome) });
  expect(findings.filter(({ rule }) => rule === "uncited-numbering")).toEqual([]);
  expect(outcomes).toEqual([{ kind: "abstention", reason: emptyContainerReason }]);
});

test("K still reads headings when the empty container has no later fence", () => {
  expect(numbering("# Guide\n\n-\n\n" + sections)).toEqual([5]);
  expect(numbering("# Guide\n\n~~~\nexample\n~~~\n\n-\n\n" + sections)).toEqual([9]);
});

test("a lone quote marker without a fence and a filled list item before a fence let K check headings", () => {
  expect(numbering("# Guide\n\n>\n\n" + sections)).toEqual([5]);
  expect(numbering("# Guide\n\n- example\n\n~~~\nexample\n~~~\n\n" + sections)).toEqual([9]);
});

test.each([
  ["HTML", "<div>\n~~~\n> marker\n>\n~~~\n\n~~~\n\n", "a code fence may belong to HTML or a table"],
  ["an empty list item", emptyListAndFences, emptyContainerReason],
])("K abstains visibly after %s while other findings remain", async (name, opening, reason) => {
  const project = mkdtempSync(join(tmpdir(), "iso-numbering-doubt-"));
  try {
    const input = join(project, "guide.md");
    const report = join(project, "report.json");
    writeFileSync(input, wordyGuide + opening + sections);
    mkdirSync(join(project, ".iso-24495-4"));
    writeFileSync(join(project, ".iso-24495-4", "document-facts.json"), JSON.stringify({
      version: 1, documents: { "guide.md": { headingNumbers: "not-cited" } },
    }));
    const routes = [
      (out: (line: string) => void) => runText(["bun", "cli", input, "--project-dir", project, "--json", report], out, () => {}),
      (out: (line: string) => void) => runText(["bun", "cli", input, "--project-dir", project, "--no-front-matter", "--json", report], out, () => {}),
      (out: (line: string) => void) => runCorpus(["bun", "cli", project, "--json", report], out, () => {}),
      (out: (line: string) => void) => runDesign(["bun", "cli", input, "--project-dir", project, "--json", report], out, () => {}, { env: {} }),
    ];
    for (const run of routes) {
      const output: string[] = [];
      expect(await run(line => output.push(line))).toBe(0);
      expect(output.join("\n")).toContain("Heading numbering was not checked");
      expect(output.join("\n")).toContain("guide.md");
      expect(output.join("\n"), name).toContain(reason);
      const json = readReport(report);
      const mechanical = json.mechanical ?? json;
      expect(mechanical.setAside).toBeUndefined();
      expect(mechanical.numberingSetAside).toEqual([{ path: "guide.md", reason }]);
      expect(mechanical.files["guide.md"]?.violations).toContainEqual(expect.objectContaining({ rule: "wordy-phrase" }));
      expect(questions(mechanical)).toEqual([]);
      expect(json.declared.effects).toEqual([expect.objectContaining({ questionsNotRaised: 0, questionsMadeFindings: 0 })]);
    }
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test.each([
  ["HTML", "<div>", "Heading numbering was not checked"],
  ["an empty list item", emptyListAndFences, emptyContainerReason],
])("a pull request description reports its abstention after %s and still reports other findings", (name, opening, notice) => {
  const project = mkdtempSync(join(tmpdir(), "iso-numbering-pr-"));
  try {
    const input = join(project, "description.md");
    const output: string[] = [];
    const introduction = "# Guide\n\nIn order to open the door, turn the handle.\n\n";
    writeFileSync(input, introduction + opening + "\n" + sections);
    expect(runPr(["bun", "cli", input], line => output.push(line), () => {}, realDependencies(project))).toBe(0);
    expect(output.join("\n")).toContain("Heading numbering was not checked");
    expect(output.join("\n"), name).toContain(notice);
    expect(output.join("\n")).toContain("wordy-phrase");
    expect(output.join("\n")).not.toContain("uncited-numbering");

    output.length = 0;
    writeFileSync(input, introduction + sections);
    expect(runPr(["bun", "cli", input], line => output.push(line), () => {}, realDependencies(project))).toBe(0);
    expect(output.join("\n")).not.toContain("Heading numbering was not checked");
    expect(output.join("\n")).toContain("uncited-numbering");
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test("the declaration reports its actual effect when metadata is read as Markdown", () => {
  const project = mkdtempSync(join(tmpdir(), "iso-numbering-front-"));
  try {
    const input = join(project, "guide.md");
    const report = join(project, "report.json");
    writeFileSync(input, "---\nnote: |\n  ~~~\n---\n~~~\n\n" + guide + sections);
    const argv = ["bun", "cli", input, "--project-dir", project, "--no-front-matter", "--json", report];
    expect(questions(textReport(argv, report))).toEqual([expect.objectContaining({ line: 11 })]);
    mkdirSync(join(project, ".iso-24495-4"));
    const facts = join(project, ".iso-24495-4", "document-facts.json");
    for (const [value, suppressed, converted] of [["cited", 1, 0], ["not-cited", 0, 1]] as const) {
      writeFileSync(facts, JSON.stringify({ version: 1, documents: { "guide.md": { headingNumbers: value } } }));
      const json = textReport(argv, report);
      expect(questions(json)).toHaveLength(converted);
      expect(json.declared.effects).toEqual([expect.objectContaining({
        questionsNotRaised: suppressed, questionsMadeFindings: converted,
      })]);
    }
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test("a malformed facts file explains the problem without rendering an empty facts table", () => {
  const project = mkdtempSync(join(tmpdir(), "iso-numbering-invalid-"));
  try {
    const input = join(project, "guide.md");
    writeFileSync(input, guide + sections);
    mkdirSync(join(project, ".iso-24495-4"));
    writeFileSync(join(project, ".iso-24495-4", "document-facts.json"), "{");
    const output: string[] = [];
    expect(runText(["bun", "cli", input, "--project-dir", project], line => output.push(line), () => {})).toBe(0);
    const shown = Bun.markdown.html(output.join("\n"));
    expect(shown).toContain("uncited-numbering");
    expect(shown).toContain("is not valid JSON");
    expect(shown).not.toContain("<th>Effect</th>");
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test("a numbering abstention ends before the comparison and checklist in rendered Markdown", () => {
  const project = mkdtempSync(join(tmpdir(), "iso-numbering-layout-"));
  try {
    const input = join(project, "guide.md");
    const before = join(project, "before.md");
    writeFileSync(before, guide + "Turn the handle.\n");
    writeFileSync(input, guide + "<div>\n" + sections);
    const output: string[] = [];
    const argv = ["bun", "cli", input, "--project-dir", project, "--before", before];
    expect(runText(argv, line => output.push(line), () => {})).toBe(0);
    const shown = Bun.markdown.html(output.join("\n"));
    const list = /<li>Heading numbering was not checked[^]*?<\/li>/.exec(shown)?.[0];
    expect(list).toContain("guide.md");
    expect(list).not.toContain("Restructure comparison");
    expect(list).not.toContain("checklist reading");
    expect(shown).toContain("<th>Kind</th>");
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});
