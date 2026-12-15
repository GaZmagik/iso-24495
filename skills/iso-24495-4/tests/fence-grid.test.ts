import { beforeAll, describe, expect, test } from "bun:test";
import { auditText } from "../scripts/audit-corpus.ts";
import { blocksInDoubt } from "../scripts/lib/block-doubt.ts";
import { designFindings } from "../scripts/lib/design-checks.ts";
import { compareVersions } from "../scripts/lib/restructure.ts";
import type { Reading } from "../scripts/lib/parse.ts";
import {
  digitFlags,
  documentsDigest,
  flagsDigit,
  fenceGridDocuments,
  PLANTED_HEADINGS,
  shownHeadings,
  type FenceGridDocument,
} from "./fixtures/fence-grid-documents.ts";
import {
  BASE_OUTCOMES,
  BASE_REPORTS_WHERE_RENDERERS_DISAGREE,
  FENCE_GRID_DOCUMENTS_DIGEST,
  REFERENCE_SHOWN,
} from "./fixtures/fence-grid-renderings.ts";

// The second review of pull request 104 built two grids of documents, HTML
// and fences in the body and in front matter, and found the audit reporting
// on headings a renderer shows as code and missing ones it shows. This holds
// the audit, as a command runs it, to what two renderers show:
//
// - Where both renderers show the same planted headings, a document the
//   audit reads gets `uncited-numbering` only when both numbered sections
//   show, `empty-signpost` exactly when "See also" shows, and the edition
//   advisory on the planted title only when the title shows.
// - It is never worse than design-audit at 3ad36ca, the base: no false
//   finding the base does not give, no true signpost the base gives and the
//   audit misses, and no document set aside that the base reads.
// - Where the renderers disagree, the audit gives the base's report or sets
//   the document aside, so no reading the base avoided is new here.
//
// The CommonMark reference, commonmark.js 0.31.2, and the base are not
// installed here, so what they show and report was recorded by
// `reference/build-fence-grid.ts`. Bun's renderer is asked each time.

/** What one reading of one document gave, and what the renderers and the base said of it. */
interface Cell extends FenceGridDocument {
  index: number;
  reading: "front matter read" | "front matter off";
  agreed: boolean;
  shown: boolean[];
  base: { setAside: boolean; signpost: boolean; edition: boolean };
  setAside: boolean;
  report: string;
  numbering: boolean;
  signpost: boolean;
  edition: boolean;
}

const READINGS: ReadonlyArray<[Cell["reading"], Reading]> = [
  ["front matter read", {}],
  ["front matter off", { frontMatter: false }],
];

let cells: Cell[] = [];

beforeAll(() => {
  const documents = fenceGridDocuments();
  expect(documentsDigest(documents)).toBe(FENCE_GRID_DOCUMENTS_DIGEST);
  cells = documents.flatMap((document, index) => {
    const shown = shownHeadings(Bun.markdown.html(document.text));
    const reference = digitFlags(REFERENCE_SHOWN.charAt(index));
    const lines = document.text.split("\n");
    return READINGS.map(([name, reading], at) => {
      const [baseSetAside = false, baseSignpost = false, baseEdition = false] = digitFlags(BASE_OUTCOMES.charAt(index * 2 + at));
      const setAside = blocksInDoubt(document.text, reading);
      const findings = setAside ? [] : auditText(document.text, { markdown: true, fileName: "guide.md", ...reading });
      return {
        ...document,
        index,
        reading: name,
        agreed: String(shown) === String(reference),
        shown,
        base: { setAside: baseSetAside, signpost: baseSignpost, edition: baseEdition },
        setAside,
        report: setAside ? "set aside" : findings.map(finding => `${finding.rule}:${finding.line}`).sort().join(" "),
        numbering: findings.some(finding => finding.rule === "uncited-numbering"),
        signpost: findings.some(finding => finding.rule === "empty-signpost"),
        edition: findings.some(finding => finding.rule === "opening-version-date" && lines[finding.line - 1] === `# ${PLANTED_HEADINGS[0]}`),
      };
    });
  });
}, 120_000);

/** A cell as a line a failure can show, with what each side said. */
function describeCell(cell: Cell): string {
  return `#${cell.index} ${cell.reading} ${JSON.stringify(cell.text)} shown ${cell.shown.map(Number).join("")}: ${cell.report}`;
}

/** The cells of one grid and reading where both renderers show the same planted headings. */
function agreed(grid: Cell["grid"], reading: Cell["reading"]): Cell[] {
  return cells.filter(cell => cell.grid === grid && cell.reading === reading && cell.agreed);
}

describe.each([["body"], ["front matter"]] as const)("the %s grid", grid => {
  describe.each(READINGS.map(([name]) => [name] as const))("with %s", reading => {
    test("asks the numbering question only where both numbered sections show", () => {
      const wrong = agreed(grid, reading).filter(cell => cell.numbering && !(cell.shown[1] === true && cell.shown[2] === true));
      expect(wrong.slice(0, 5).map(describeCell)).toEqual([]);
    });

    test("reports the empty signpost exactly where the renderers show it, in each document it reads", () => {
      const wrong = agreed(grid, reading).filter(cell => !cell.setAside && cell.signpost !== cell.shown[3]);
      expect(wrong.slice(0, 5).map(describeCell)).toEqual([]);
    });

    test("gives the edition advisory on the planted title only where the title shows", () => {
      const wrong = agreed(grid, reading).filter(cell => cell.edition && cell.shown[0] !== true);
      expect(wrong.slice(0, 5).map(describeCell)).toEqual([]);
    });

    test("sets aside no document the base reads", () => {
      const wrong = agreed(grid, reading).filter(cell => cell.setAside && !cell.base.setAside);
      expect(wrong.slice(0, 5).map(describeCell)).toEqual([]);
    });

    test("misses no signpost the base reports truly", () => {
      const wrong = agreed(grid, reading).filter(cell => !cell.signpost && cell.base.signpost && cell.shown[3] === true);
      expect(wrong.slice(0, 5).map(describeCell)).toEqual([]);
    });

    test("gives the base's report, or sets the document aside, where the renderers disagree", () => {
      const index = reading === "front matter read" ? 0 : 1;
      const disagreed = cells.filter(cell => cell.grid === grid && cell.reading === reading && !cell.agreed);
      expect(disagreed.length).toBeGreaterThan(0);
      const wrong = disagreed.filter(cell => {
        const base = BASE_REPORTS_WHERE_RENDERERS_DISAGREE[cell.index]?.[index];
        const report = cell.report.split(" ").filter(finding => !finding.startsWith("uncited-numbering:")).join(" ");
        return !cell.setAside && report !== base;
      });
      expect(wrong.slice(0, 5).map(describeCell)).toEqual([]);
    });
  });
});

describe("the record the grid is held to", () => {
  test("covers every document, and the renderers agree on most of them", () => {
    expect(REFERENCE_SHOWN).toHaveLength(13_200);
    expect(BASE_OUTCOMES).toHaveLength(26_400);
    expect(cells).toHaveLength(26_400);
    expect(Object.keys(BASE_REPORTS_WHERE_RENDERERS_DISAGREE)).toHaveLength(300);
    expect(cells.filter(cell => !cell.agreed)).toHaveLength(600);
  });
});

/**
 * The second review's named witnesses, each with the headings both renderers
 * show and what the audit gives with front matter read. Bun's renderer is
 * asked again here, so a witness cannot pass against a reading nobody shows.
 */
const WITNESSES: ReadonlyArray<{ name: string; text: string; shown: string[]; report: string }> = [
  // B1: front matter whose scalar holds `<div>` and a fence, with the body fence straight below the delimiter.
  { name: "B1 no blank before the body fence", text: "---\nnote: |\n  <div>\n  ~~~\n---\n~~~\n\n# Guide\n\n## 1. A\n## 2. B\n", shown: ["Guide", "1. A", "2. B"], report: "set aside" },
  // B1: a lone equals line underlines nothing, so the span continues a paragraph and the tilde line opens code.
  { name: "B1 lone equals line then a span", text: "---\nnote: |\n\n  ===\n  <span>\n  ~~~\n---\n\n# Guide\n\n## 1. A\n## 2. B\n", shown: [], report: "set aside" },
  { name: "B1 underline control", text: "---\nnote: |\n\n  Content\n  ===\n  <span>\n  ~~~\n---\n\n# Guide\n\n## 1. A\n## 2. B\n", shown: ["Content", "Guide", "1. A", "2. B"], report: "opening-version-date:10 uncited-numbering:12" },
  { name: "B1 unclosed comment in front matter", text: "---\nnote: |\n  <!-- comment\n---\n\n# Guide\n\n## 1. A\n## 2. B\n", shown: [], report: "set aside" },
  // B2: a link, option and closing pre tag each open an HTML block that takes the first fence.
  { name: "B2 link tag after prose", text: "# Guide\n\nProse.\n<link href=\"/style.css\">\n~~~\n\n~~~\n\n## See also\n", shown: ["Guide"], report: "opening-version-date:1" },
  { name: "B2 option tag after prose", text: "# Guide\n\nProse.\n<option>\n~~~\n\n~~~\n\n## See also\n", shown: ["Guide"], report: "opening-version-date:1" },
  { name: "B2 optgroup tag after prose", text: "# Guide\n\nProse.\n<optgroup>\n~~~\n\n~~~\n\n## See also\n", shown: ["Guide"], report: "opening-version-date:1" },
  { name: "B2 menuitem tag after prose", text: "# Guide\n\nProse.\n<menuitem>\n~~~\n\n~~~\n\n## See also\n", shown: ["Guide"], report: "opening-version-date:1" },
  // A blank line ends the quotation, so the span opens an HTML block that takes the first fence.
  { name: "B2 span after a quotation and a blank line", text: "# Guide\n\n> Prose.\n\n<span>\n~~~\n\n~~~\n\n## See also\n", shown: ["Guide"], report: "opening-version-date:1" },
  { name: "B2 closing pre tag alone", text: "# Guide\n\n</pre>\n~~~\n\n~~~\n\n## See also\n", shown: ["Guide"], report: "opening-version-date:1" },
  { name: "B2 guarded link variant", text: "# Guide\n\n<!-- c -->~~~\n\nProse.\n<link href=\"/style.css\">\n~~~\n\n~~~\n\n## See also\n", shown: ["Guide"], report: "opening-version-date:1" },
  // B2: a link definition holds a paragraph, so the span cannot open an HTML block and the fences pair.
  { name: "B2 link definition then a span", text: "# Guide\n\n[ref]: x.md\n<span>\n~~~\n\n~~~\n\nOpen the green door.\n\n## See also\n", shown: ["Guide", "See also"], report: "empty-signpost:11 opening-version-date:1" },
];

describe("the second review's named witnesses", () => {
  test.each(WITNESSES.map(witness => [witness.name, witness] as const))("%s gives what both renderers show", (name, witness) => {
    const shown = [...Bun.markdown.html(witness.text).matchAll(/<h[1-6]>([\s\S]*?)<\/h[1-6]>/g)].map(match => match[1]);
    expect(shown).toEqual(witness.shown);
    const report = blocksInDoubt(witness.text)
      ? "set aside"
      : auditText(witness.text, { markdown: true, fileName: "guide.md" }).map(finding => `${finding.rule}:${finding.line}`).sort().join(" ");
    expect(report).toBe(witness.report);
  });

  test("the link definition witness keeps its colour reference and its signpost in a comparison, as the base did", () => {
    const text = WITNESSES.find(witness => witness.name === "B2 link definition then a span")?.text ?? "";
    expect(designFindings(text, {}, undefined).filter(finding => finding.rule === "colour-reference").map(finding => finding.line)).toEqual([9]);
    expect(compareVersions("# Guide\n", text, null).newHeadings.map(unit => unit.key)).toEqual(["See also"]);
    const guarded = WITNESSES.find(witness => witness.name === "B2 guarded link variant")?.text ?? "";
    expect(compareVersions("# Guide\n", guarded, null).newHeadings).toEqual([]);
  });
});

test("a digit the builder writes reads back as the same four flags", () => {
  const digits = "0123456789abcdef".split("");
  expect(digits.map(digit => flagsDigit(digitFlags(digit)))).toEqual(digits);
  expect(flagsDigit([true, false, false, true])).toBe("9");
});
