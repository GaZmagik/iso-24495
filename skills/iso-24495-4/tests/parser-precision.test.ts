import { describe, expect, test } from "bun:test";
import { auditText } from "../scripts/audit-corpus.ts";
import { compareVersions } from "../scripts/lib/restructure.ts";
import { readDocument, structure } from "../scripts/lib/parse.ts";

// Each expectation here is what commonmark.js 0.31.2 and Bun 1.4.2 both
// render. Where the two disagree, the case is not pinned.

const PRIOR = "# Main guide\n\nAn opening sentence.\n\n## Original section\n";
const MODES = [{}, { frontMatter: false }] as const;

/** The rule and line of every finding the audit gives a Markdown file, in both front matter modes. */
function findings(text: string): string[][] {
  return MODES.map(mode => auditText(text, { markdown: true, fileName: "guide.md", ...mode }).map(finding => `${finding.rule}:${finding.line}`).sort());
}

/** The wording of every heading the structural reading finds. */
function headingTexts(text: string): string[] {
  return structure(text).allHeadings.map(heading => heading.text);
}

/** The headings a comparison against a short earlier version lists as new. */
function newHeadings(text: string): string[] {
  return compareVersions(PRIOR, text, null).newHeadings.map(unit => unit.key);
}

describe("a fence inside a generic HTML block ends with the block", () => {
  // Issue 95 N6 and the variants reviews 104 and 105 found. Both renderers
  // hold the first fence line in the HTML block, so the second fence opens
  // code and the heading below it is code.
  const absorbed: Record<string, string> = {
    "a div, as in issue 95 N6": "<div>\n~~~\n\n~~~\n\n## See also\n",
    "a section": "<section>\n~~~\n\n~~~\n\n## See also\n",
    "an uppercase div with an attribute": "# Guide\n\n<DIV class=\"x\">\n~~~\n\n~~~\n\n## See also\n",
    "backtick fences": "# Guide\n\n<div>\n```\n\n```\n\n## See also\n",
    "a link tag after prose": "# Guide\n\nProse.\n<link href=\"/style.css\">\n~~~\n\n~~~\n\n## See also\n",
    "an option tag after prose": "# Guide\n\nProse.\n<option>\n~~~\n\n~~~\n\n## See also\n",
    "an optgroup tag after prose": "# Guide\n\nProse.\n<optgroup>\n~~~\n\n~~~\n\n## See also\n",
    "a menuitem tag after prose": "# Guide\n\nProse.\n<menuitem>\n~~~\n\n~~~\n\n## See also\n",
    "a closing pre tag alone": "# Guide\n\n</pre>\n~~~\n\n~~~\n\n## See also\n",
    "a span alone, outside a paragraph": "# Guide\n\n<span>\n~~~\n\n~~~\n\n## See also\n",
    "two fences inside the block": "# Guide\n\n<div>\n~~~\n~~~\n~~~\n\n~~~\n\n## See also\n",
    "a longer closing fence": "# Guide\n\n<div>\n~~~\n\n~~~~\n\n## See also\n",
    "a div after a quotation": "# Guide\n\n> Intro.\n<div>\n~~~\n\n~~~\n\n## See also\n",
    "a div after a list item": "# Guide\n\n- Intro.\n<div>\n~~~\n\n~~~\n\n## See also\n",
    "a quotation marker inside the block": "# Guide\n\n<div>\n~~~\n> marker\n>\n~~~\n\n~~~\n\n## See also\n",
    "a fence after the quotation that held the block": "# Guide\n\n> <div>\nText\n~~~\n\n## See also\n~~~\n",
    "a span in a new list item after a link definition, where the new item closes the paragraph": "# Guide\n\n- [ref]: x.md\n- <span>\n  ~~~\n\n  ~~~\n\n  ## See also\n",
  };
  for (const [name, text] of Object.entries(absorbed)) {
    test(`${name}: the heading in code is no heading`, () => {
      expect(headingTexts(text)).not.toContain("See also");
      expect(newHeadings(text)).not.toContain("See also");
      for (const found of findings(text)) {
        expect(found.filter(finding => finding.startsWith("empty-signpost"))).toEqual([]);
      }
    });
  }

  test("numbered headings in that code raise no numbering question and no comparison entry", () => {
    const text = "# Guide\n\n<div>\n~~~\n\n~~~\n\n## 1. A\n## 2. B\n";
    expect(headingTexts(text)).toEqual(["Guide"]);
    expect(newHeadings(text)).toEqual(["Guide"]);
    for (const found of findings(text)) {
      expect(found.filter(finding => finding.startsWith("uncited-numbering"))).toEqual([]);
    }
  });

  test("the second fence opens the code block a renderer shows", () => {
    expect(structure("<div>\n~~~\n\n~~~\n\n## See also\n").code).toEqual([{ line: 2, text: "" }, { line: 4, text: "\n## See also" }]);
  });

  // In each of these, both renderers show the heading, so the signpost is real.
  const real: Record<string, [string, number]> = {
    "a blank line after the div, as issue 95 N6 says": ["<div>\n\n~~~\n~~~\n\n## See also\n", 6],
    "a span inside a paragraph, which a seventh-kind tag cannot interrupt": ["# Guide\n\nProse.\n<span>\n~~~\n\n~~~\n\n## See also\n", 9],
    "a span after a link definition, which leaves a paragraph open": ["# Guide\n\n[ref]: x.md\n<span>\n~~~\n~~~\nOpen the green door.\n\n## See also\n", 9],
    "a fence closed inside the block": ["# Guide\n\n<div>\n~~~\nx\n~~~\n</div>\n\n## See also\n", 9],
    "a quotation marker, then a fence, inside the block": ["# Guide\n\n<div>\n> marker\n>\n~~~\n\n## See also\n", 8],
    "a div inside a quotation, ended by a blank quoted line": ["# Guide\n\n> <div>\n> ~~~\n>\n> ~~~\n\n## See also\n", 8],
    "a div inside a list item": ["# Guide\n\n- <div>\n  ~~~\n\n  ~~~\n\n## See also\n", 8],
    "a div indented as code": ["# Guide\n\n    <div>\n~~~\n\n~~~\n\n## See also\n", 8],
    "a list marker inside the block, which opens no list item": ["# Guide\n\n<div>\n- item\n\n  ## See also\n", 6],
    "a span after a link definition, with a blank line inside the fence": ["# Guide\n\n[ref]: x.md\n<span>\n~~~\n\n~~~\n\n## See also\n", 9],
    "a span after an alert label, which is paragraph text to a renderer": ["# Guide\n\n> [!NOTE]\n> <span>\n> ~~~\n>\n> ~~~\n\n## See also\n", 9],
    "a tag inside the block, which starts no block of its own": ["# Guide\n\n<div>\n> <span>\n>\n~~~\n\n## See also\n", 8],
    "a span carrying on a quoted link definition lazily": ["# Guide\n\n> [ref]: x.md\n<span>\n~~~\n\n~~~\n\n## See also\n", 9],
    "a span carrying on a link definition in a list item lazily": ["# Guide\n\n- [ref]: x.md\n<span>\n~~~\n\n~~~\n\n## See also\n", 9],
  };
  for (const [name, [text, line]] of Object.entries(real)) {
    test(`${name}: the signpost is reported`, () => {
      expect(headingTexts(text)).toContain("See also");
      for (const found of findings(text)) {
        expect(found).toContain(`empty-signpost:${line}`);
      }
    });
  }

  test("an alert label is paragraph text, so a span after it starts no block", () => {
    expect(headingTexts("# Guide\n\n> [!NOTE]\n> <span>\n> ~~~\n>\n> ~~~\n> ## See also\n> ~~~\n")).toEqual(["Guide", "See also"]);
  });

  test("a quotation after a link definition closes its paragraph, so a span in it starts a block", () => {
    expect(headingTexts("# Guide\n\n[ref]: x.md\n> <span>\n> ~~~\n>\n> ~~~\n> ## See also\n> ~~~\n")).toEqual(["Guide"]);
  });

  test("an opening pre tag starts the first kind of block, which a blank line does not end", () => {
    // The line reading takes no raw block, so this is the case where the two
    // kinds part: the fences pair as before and the heading stays readable.
    const document = readDocument("# Guide\n\n<pre>\n~~~\n\n~~~\n</pre>\n\n## See also\n");
    expect([3, 4, 5, 8].map(index => document.hidden(index))).toEqual([true, true, true, false]);
  });

  test("Markdown inside the block stays as the base read it, so no link or image finding appears", () => {
    const text = "# Guide\n\n<div>\n~~~\nIn order to proceed, click [here](guide.md).\n![logo](image.png)\n![](image.png)\n~~~\n</div>\n";
    for (const found of findings(text)) {
      expect(found.filter(finding => /^(?:link-text|image-alt|generic-alt|wordy-phrase):/.test(finding))).toEqual([]);
    }
  });
});
