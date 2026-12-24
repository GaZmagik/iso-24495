import { headings, readerProseBlocks, type Heading, type Reading } from "./parse.ts";
import { safeCell, safePathCell } from "./safe-text.ts";

/** One offline Markdown finding at a source line counted from 1. */
export interface LocalFinding { line: number; rule: string; detail: string }
/** A local finding with its path relative to the project directory. */
export type FileFinding = LocalFinding & { file: string };

/** The first level-1 heading and the line range for its body, with an exclusive end. */
export interface OpeningSection { title: Heading; firstBodyLine: number; nextHeadingLine: number }

/** Find the opening using the same heading boundaries as the calibrated request. */
export function openingSection(text: string, reading: Reading = {}): OpeningSection | undefined {
  const found = headings(text, reading);
  const index = found.findIndex(heading => heading.level === 1);
  const title = found[index];
  if (title === undefined) return undefined;
  return {
    title,
    firstBodyLine: title.line + title.lines + Number(title.setext),
    nextHeadingLine: found[index + 1]?.line ?? Infinity,
  };
}

const COLOUR_WORD = /\b(?:red|orange|yellow|green|blue|purple|pink|brown|black|white|grey|gray)\b/i;
const PROSE = /[\p{L}\p{N}]/u;

/** Check the opening's structure and prompt for common colour words in visible prose. */
export function designFindings(text: string, reading: Reading, section: OpeningSection | undefined): LocalFinding[] {
  const findings: LocalFinding[] = [];
  const prose = readerProseBlocks(text, reading);
  if (section === undefined) {
    findings.push({ line: 1, rule: "opening-title", detail: "Add a level-1 document title. Purpose assessment is skipped without one." });
  } else if (!prose.some(block => block.line >= section.firstBodyLine && block.line < section.nextHeadingLine && block.lines.some(line => PROSE.test(line)))) {
    findings.push({ line: section.title.line, rule: "opening-prose", detail: "No opening prose found after the title. Check whether readers need an opening sentence." });
  }
  for (const block of prose) {
    for (const [offset, line] of block.lines.entries()) {
      if (COLOUR_WORD.test(line)) {
        findings.push({ line: block.line + offset, rule: "colour-reference", detail: "Check this colour reference. Can readers identify what it refers to without relying on colour?" });
      }
    }
  }
  return findings;
}

const HEADER = ["| File | Line | Rule | Finding |", "|------|------|------|---------|"];

/** The local Markdown findings, with paths and wording safe to render in a table. */
export function formatLocal(findings: readonly FileFinding[]): string {
  return ["Local Markdown findings", ...HEADER,
    ...findings.map(finding => `| ${safePathCell(finding.file)} | ${finding.line} | ${finding.rule} | ${safeCell(finding.detail)} |`),
    "",
    "Local findings stay on this machine.",
  ].join("\n");
}
