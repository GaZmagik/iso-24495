import { beforeAll, describe, expect, test } from "bun:test";
import { auditText } from "../scripts/audit-corpus.ts";
import { blocksInDoubt } from "../scripts/lib/block-doubt.ts";
import type { Reading } from "../scripts/lib/parse.ts";
import {
  digitFlags,
  documentsDigest,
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
