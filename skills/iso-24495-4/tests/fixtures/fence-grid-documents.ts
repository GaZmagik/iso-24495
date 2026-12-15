// The two grids of documents the second review of pull request 104 built to
// find where this parser pairs fences differently from a renderer. One puts
// HTML and fences in the body below a title. The other puts them in a block
// scalar of the front matter, above the same planted headings.
//
// Every document ends with the same planted headings: a title, two numbered
// sections with no citation, and an empty "See also" signpost. What a renderer
// shows of them decides whether `uncited-numbering`, `empty-signpost` and the
// edition advisory are right to speak.
//
// `../reference/build-fence-grid.ts` records, in `fence-grid-renderings.ts`,
// which planted headings the CommonMark reference shows in each document and
// what the base of the pull request, design-audit at 3ad36ca, reported.

const TICK = String.fromCharCode(96);
const FENCES = ["~~~", TICK.repeat(3), TICK.repeat(4)];

/** The planted headings, in the order a document holds them. */
export const PLANTED_HEADINGS = ["Planted title", "1. Planted A", "2. Planted B", "See also"] as const;

const PLANTED = "# Planted title\n\n## 1. Planted A\n## 2. Planted B\n\n## See also\n";

/** What may stand before the tag in the body. */
const BODY_PREFIXES = ["", "Intro.\n", "[ref]: target.md\n", "> Intro.\n", "- Intro.\n", "<!-- c -->~~~\n\n", "<div>\n", "===\n", "***\n"];

/** What may stand before the tag in the block scalar. */
const SCALAR_PREFIXES = ["", "\n", "\n  ===\n", "  Text\n  ===\n", "  ***\n", "  > Text\n", "  - Text\n"];

/** The line that may open an HTML block: each of CommonMark's seven kinds, and lookalikes. */
const TAGS = [
  "<div>", "<section>", "<search>", "<link href=\"theme.css\">", "<option>", "<optgroup>", "<menuitem>",
  "<span>", "<span>x", "</span>", "</pre>", "<pre>", "<pre />", "<pre />:", "<style>", "<?q?>",
  "<x-q q='a b'>", "<x-q q=a>", "<!-- c -->", "<!-- c -->~~~", "<!-- c --!>~~~", "<![CDATA[~~~]]>",
  "<!DOCTYPE markdown>", " <div>", "    <div>", "<div", "<div/>", "</DIV>", "<Div\u00a0>", "foo",
];

/** One document of either grid. */
export interface FenceGridDocument {
  grid: "body" | "front matter";
  text: string;
}

/**
 * Every document of both grids, body first, in a fixed order. The order is
 * the reviewer's, so an index here names the same document there.
 *
 * @returns 6,480 body documents, then 6,720 front matter documents.
 */
export function fenceGridDocuments(): FenceGridDocument[] {
  const documents: FenceGridDocument[] = [];
  for (const prefix of BODY_PREFIXES) {
    for (const tag of TAGS) {
      for (const first of FENCES) {
        for (const gap of ["\n", "\n\n"]) {
          for (const second of ["", ...FENCES.map(fence => fence + "\n\n")]) {
            documents.push({ grid: "body", text: "# Main guide\n\n" + prefix + tag + "\n" + first + gap + second + PLANTED });
          }
        }
      }
    }
  }
  for (const prefix of SCALAR_PREFIXES) {
    for (const tag of TAGS) {
      for (const first of FENCES.slice(0, 2)) {
        for (const middle of ["\n", "\n\n"]) {
          for (const closing of ["---", "..."]) {
            for (const gap of ["\n", "\n\n"]) {
              for (const second of ["", first + "\n\n"]) {
                const text = "---\nnote: |\n" + prefix + "  " + tag + middle + "  " + first + "\n" + closing + gap + second + PLANTED;
                documents.push({ grid: "front matter", text });
              }
            }
          }
        }
      }
    }
  }
  return documents;
}

/**
 * Which planted headings a renderer's HTML shows, one flag for each in the
 * order of `PLANTED_HEADINGS`. A heading counts only when its whole text is a
 * heading element's text.
 */
export function shownHeadings(html: string): boolean[] {
  const texts = [...html.matchAll(/<h[1-6]>([\s\S]*?)<\/h[1-6]>/g)].map(match => match[1]);
  return PLANTED_HEADINGS.map(heading => texts.includes(heading));
}

/** Four flags as one hexadecimal digit, the first flag highest. */
export function flagsDigit(flags: readonly boolean[]): string {
  return flags.reduce((value, flag) => value * 2 + (flag ? 1 : 0), 0).toString(16);
}

/** One hexadecimal digit as four flags, the first flag highest. */
export function digitFlags(digit: string): boolean[] {
  const value = Number.parseInt(digit, 16);
  return [8, 4, 2, 1].map(bit => (value & bit) !== 0);
}

/** A digest of the documents, so a record of them cannot silently describe others. */
export function documentsDigest(documents: readonly FenceGridDocument[]): string {
  const hash = new Bun.CryptoHasher("sha256");
  for (const document of documents) {
    hash.update(document.text);
    hash.update("\u0000");
  }
  return hash.digest("hex");
}
