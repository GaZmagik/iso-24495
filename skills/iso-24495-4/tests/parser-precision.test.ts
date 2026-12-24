import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditText } from "../scripts/audit-corpus.ts";
import { compareVersions } from "../scripts/lib/restructure.ts";
import { designFindings, openingSection } from "../scripts/lib/design-checks.ts";
import { planDocument } from "../scripts/lib/jev/engine.ts";
import { selectDocuments } from "../scripts/lib/jev/audit.ts";
import { blocksInDoubt } from "../scripts/lib/block-doubt.ts";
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

/** The opening a Jev request for the text would carry. */
function opening(text: string): string {
  return planDocument(text).candidates[0]?.state.opening ?? "";
}

/** The headings a comparison against a short earlier version lists as new. */
function newHeadings(text: string): string[] {
  return compareVersions(PRIOR, text, null).newHeadings.map(unit => unit.key);
}

/** The wording of each heading outside every list and quotation. */
function rootHeadings(text: string): string[] {
  return structure(text).headings.map(heading => heading.text);
}

/** Expects the text to be set aside, with front matter read and without. */
function setAsideInBothModes(text: string): void {
  for (const mode of MODES) {
    expect(blocksInDoubt(text, mode)).toBe(true);
  }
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

  // Pull request 108 review, blocker 3. On the first line no paragraph is
  // open, so a tag alone there starts the seventh kind of block.
  const body = "~~~\n\n~~~\n## See also\n";
  const firstLine: Record<string, string> = {
    "a custom tag, as the review found": "<manual-card>\n" + body,
    "a span": "<span>\n" + body,
    "an end tag": "</manual-card>\n" + body,
    "a tag with attributes": "<manual-card class=\"x\" data-a='1'>\n" + body,
    "a tag straight after front matter": "---\ntitle: x\n---\n<manual-card>\n" + body,
    "a tag in a quotation": "> <manual-card>\n> ~~~\n>\n> ~~~\n> ## See also\n",
    "a tag in a list item": "- <manual-card>\n  ~~~\n\n  ~~~\n  ## See also\n",
  };
  for (const [name, text] of Object.entries(firstLine)) {
    test(`${name} on the first line starts a block, so the heading below is code`, () => {
      for (const mode of MODES) {
        expect(structure(text, mode).allHeadings.map(heading => heading.text)).not.toContain("See also");
        expect(structure(text, mode).code.map(block => block.text)).toContain("## See also");
      }
      expect(newHeadings(text)).not.toContain("See also");
      for (const found of findings(text)) {
        expect(found.filter(finding => finding.startsWith("empty-signpost"))).toEqual([]);
      }
    });
  }

  test("a tag below a paragraph on the first line still continues that paragraph", () => {
    expect(headingTexts("Text\n<manual-card>\n" + body)).toContain("See also");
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

describe("the text after a comment, instruction, declaration or CDATA section on its closing line", () => {
  // CommonMark ends these HTML blocks with the whole line that closes them,
  // so the rest of that line is raw HTML: a browser shows its words, but no
  // Markdown in it is read, and the next line starts afresh.
  const guide = "# Guide\n\n";

  test("issue 95 N1: a heading after a comment is text, so no signpost or new heading appears", () => {
    const text = "# T\n\n<!-- c -->## See also\n";
    expect(headingTexts(text)).toEqual(["T"]);
    expect(newHeadings(text)).toEqual(["T"]);
    for (const found of findings(text)) {
      expect(found.filter(finding => finding.startsWith("empty-signpost"))).toEqual([]);
    }
  });

  const noLinks: Record<string, string> = {
    "issue 95 N2: a list item": "# T\n\n<!-- c -->- [click here](a.md)\n",
    "a link definition, which defines nothing": guide + "<!-- c -->[a]: b.md\n\nSee [click here][a].\n",
    "a list item after a comment over several lines": guide + "<!--\nc\n-->- [click here](a.md)\n",
    "a quotation": guide + "<!-- c -->> [click here](a.md)\n",
  };
  for (const [name, text] of Object.entries(noLinks)) {
    test(`${name} after a comment holds no link`, () => {
      for (const found of findings(text)) {
        expect(found.filter(finding => finding.startsWith("link-text"))).toEqual([]);
      }
    });
  }

  test("issue 95 N3: a table row after a comment starts no table", () => {
    for (const found of findings("# T\n\n<!-- c -->| | B |\n|---|---|\n| 1 | 2 |\n")) {
      expect(found.filter(finding => finding.startsWith("table-header"))).toEqual([]);
    }
  });

  test("a Markdown image after a comment is text, so it has no alternative text to miss", () => {
    for (const found of findings(guide + "<!-- c -->![](logo.png)\n")) {
      expect(found.filter(finding => finding.startsWith("image-alt"))).toEqual([]);
    }
  });

  const noHeading: Record<string, string> = {
    "a comment over several lines": guide + "<!--\nc\n-->## See also\n",
    "a processing instruction": guide + "<?x?>## See also\n",
    "a declaration": guide + "<!DOCTYPE x>## See also\n",
    "a CDATA section": guide + "<![CDATA[x]]>## See also\n",
    "a comment in a quotation": guide + "> <!-- c -->## See also\n",
    "a comment in a list item": guide + "- <!-- c -->## See also\n",
  };
  for (const [name, text] of Object.entries(noHeading)) {
    test(`${name} leaves the heading marker after it as text`, () => {
      expect(headingTexts(text)).toEqual(["Guide"]);
      for (const found of findings(text)) {
        expect(found.filter(finding => finding.startsWith("empty-signpost"))).toEqual([]);
      }
    });
  }

  test("with front matter off, a comment's tail in the would-be front matter is no heading", () => {
    const text = "---\nnote: |\n  <!-- c -->## See also\n---\n\n# T\n";
    expect(structure(text, { frontMatter: false }).allHeadings.map(heading => heading.text)).toEqual(["T"]);
    expect(auditText(text, { markdown: true, fileName: "guide.md", frontMatter: false }).map(finding => finding.rule)).not.toContain("empty-signpost");
  });

  // The line after the tail starts a paragraph of its own, so an underline
  // under it makes a heading of that line alone.
  const setext: Record<string, [string, number]> = {
    "a dashed underline": [guide + "<!-- c --> intro\nSee also\n--------\n", 4],
    "an underline of equals signs": [guide + "<!-- c --> intro\nSee also\n========\n", 4],
    "a CDATA section over several lines": [guide + "<![CDATA[\nx\n]]>\nSee also\n--------\n", 6],
    "a CDATA section with a tail": [guide + "<![CDATA[x]]> intro\nSee also\n--------\n", 4],
  };
  for (const [name, [text, line]] of Object.entries(setext)) {
    test(`${name} under the line after a tail makes a heading of that line`, () => {
      expect(headingTexts(text)).toEqual(["Guide", "See also"]);
      for (const found of findings(text)) {
        expect(found).toContain(`empty-signpost:${line}`);
      }
    });
  }

  test("a dashed line straight after a tail is a thematic break, not an underline", () => {
    expect(headingTexts(guide + "<!-- c --> intro\n--------\n")).toEqual(["Guide"]);
  });

  test("the words in a tail are still read, as a reader sees them", () => {
    for (const found of findings(guide + "<!-- hidden --> The supplier shall comply with the terms.\n")) {
      expect(found).toContain("legalese:3");
    }
    for (const found of findings(guide + "<!-- hidden --> In order to proceed,\nopen the green door.\n")) {
      expect(found).toContain("wordy-phrase:3");
    }
  });

  test("an HTML image in a tail is a tag, so the file is set aside", () => {
    setAsideInBothModes(guide + "<!-- c --><img src=\"logo.png\">\n");
  });

  test("a tail of spaces leaves the next line to start a heading", () => {
    for (const found of findings(guide + "<!-- c -->   \n## See also\n")) {
      expect(found).toContain("empty-signpost:4");
    }
  });

  // A browser ends a comment at "--!>" and an instruction at ">", but the
  // HTML block runs on to "-->" or "?>". The lines between are words a reader
  // sees, with no Markdown read in them.
  const runsOn: Record<string, string> = {
    "a comment closed with --!>": guide + "<!-- c --!>\n## A\n\n## B -->\n\n## C\n",
    "an instruction closed with >": guide + "<?x>\n## A\n?>\n## C\n",
  };
  for (const [name, text] of Object.entries(runsOn)) {
    test(`${name} hides no heading after the end of its block, and shows none before it`, () => {
      expect(headingTexts(text)).toEqual(["Guide", "C"]);
    });
  }

  test("a CDATA section's block runs on to ]]>, past a > inside it", () => {
    expect(headingTexts(guide + "<![CDATA[\na > b\n## X\n]]>\n## Y\n")).toEqual(["Guide", "Y"]);
  });

  test("a browser ends a CDATA section at its first >, so the words after that are read", () => {
    for (const found of findings(guide + "<![CDATA[x > The supplier shall comply with the terms.\n]]>\n")) {
      expect(found).toContain("legalese:3");
    }
  });

  // A further comment in a tail sets the file aside, so these check what the
  // parser itself reads, which no audit then uses.
  test("a comment opened in a tail and left open hides the rest of the line, as a browser does", () => {
    const text = guide + "<!-- a --> Fine. <!-- The supplier shall comply with the terms.\n";
    setAsideInBothModes(text);
    expect(readDocument(text).lines).toEqual(["# Guide", "", "Fine. ", ""]);
  });

  test("a comment a tail leaves open hides the lines after it until it closes, as the base read it", () => {
    const text = guide + "<!-- a --> Fine. <!-- b\nThe supplier shall comply with the terms.\n-->\n";
    setAsideInBothModes(text);
    expect(readDocument(text).lines).toEqual(["# Guide", "", "Fine. ", "", "", ""]);
    expect(readDocument(guide + "<?first>\n<?second\n?>\n").lines.slice(3, 5)).toEqual(["", ""]);
  });

  test("a further comment in a tail, even an abrupt one, sets the file aside", () => {
    setAsideInBothModes(guide + "<!-- a --> Fine. <!--> The supplier shall comply with the terms.\n");
  });

  test("an unfinished tag in an ordinary paragraph is text, so its words are read", () => {
    for (const found of findings(guide + "Compare a <b The supplier shall comply with the terms.\n")) {
      expect(found).toContain("legalese:3");
    }
  });

  // What a reader sees under the title decides the opening-prose question.
  const noOpeningProse: Record<string, string> = {
    "an instruction opened on a run-on line and left open": guide + "<?first>\n<?second words\n?>\n\n## Next\n",
    "an unfinished tag that starts a generic HTML block": guide + "<!-- c -->~~~\n\n<div\n~~~\n# Planted\n\n## Next\n",
  };
  for (const [name, text] of Object.entries(noOpeningProse)) {
    test(`${name} shows no opening prose`, () => {
      for (const reading of MODES) {
        expect(designFindings(text, reading, openingSection(text, reading)).map(finding => finding.rule)).toContain("opening-prose");
      }
    });
  }

  test("a tail with words is opening prose, as a reader sees it", () => {
    const text = guide + "<!-- c --> An opening sentence.\n\n## Next\n";
    expect(designFindings(text, {}, openingSection(text)).map(finding => finding.rule)).not.toContain("opening-prose");
  });

  test("a comment opened and closed on run-on lines leaves the block running on to its own end", () => {
    expect(headingTexts(guide + "<?x>\na <!-- b\nc -->\n## X\n?>\n## Y\n")).toEqual(["Guide", "Y"]);
  });

  test("a block of that kind ends with the quotation that holds it", () => {
    expect(headingTexts(guide + "> <!-- c --!>\n> ## A\n## C\n")).toEqual(["Guide", "C"]);
  });

  test("the words between the browser's close and the block's end are read, but hold no link", () => {
    const text = guide + "<!-- c --!>\nThe supplier shall comply with the terms.\n[click here](a.md)\n";
    for (const found of findings(text)) {
      expect(found).toContain("legalese:4");
      expect(found.filter(finding => finding.startsWith("link-text"))).toEqual([]);
    }
  });

  test("a CDATA opener inside a generic HTML block is a line of that block, so the heading after the blank line stays", () => {
    expect(headingTexts(guide + "<div>\n<![CDATA[\n\n## See also\n")).toEqual(["Guide", "See also"]);
  });

  test("a comment closed with --!> inside a generic HTML block ends there, and the block ends at its blank line", () => {
    expect(headingTexts(guide + "<div>\n<!-- c --!>~~~\n~~~\n# Planted\n\n## See also\n")).toEqual(["Guide", "See also"]);
  });

  test("a comment opened inside a generic HTML block still hides what follows, as a browser does", () => {
    expect(headingTexts(guide + "<div>\n<!--\n\n## See also\n")).toEqual(["Guide"]);
  });

  // Issue 95 N5 already matched both renderers: with front matter on, the
  // comment sits in it; with it off, the comment runs to the end of the text.
  test("issue 95 N5: an unclosed comment in front matter hides nothing after it", () => {
    const text = "---\nnote: |\n  <!--\n---\n\n# T\n\n## See also\n";
    expect(auditText(text, { markdown: true, fileName: "guide.md" }).map(finding => `${finding.rule}:${finding.line}`)).toContain("empty-signpost:8");
    expect(auditText(text, { markdown: true, fileName: "guide.md", frontMatter: false })).toEqual([]);
  });
});

describe("a tag in a tail, which sets the file aside", () => {
  // A browser can hide or show the words after such a tag in many ways: a
  // hidden attribute, a style, a stylesheet, an SVG element, or an attribute
  // whose value looks like markup. The parser does not follow them, so any
  // tag or further markup in a tail sets the file aside. These are the round 2
  // specimens, each now set aside.
  const title = "# Workshop handbook\n\n";
  const after = "\n\n## See also\n\nRead [here](manual.md).\n";
  const attributes: Record<string, string> = {
    "a comment opener in double quotes": "<!-- Operator note --><a href=\"notes.md\" title=\"<!--\">here</a>",
    "a comment opener in single quotes": "<!-- Operator note --><a href='notes.md' title='<!--'>here</a>",
    "a comment opener unquoted": "<!-- Operator note --><a href=notes.md title=<!-->here</a>",
    "an instruction opener": "<!-- Operator note --><a href=\"notes.md\" title=\"<?\">here</a>",
    "a declaration opener": "<!-- Operator note --><a href=\"notes.md\" title=\"<!x\">here</a>",
    "a CDATA opener": "<!-- Operator note --><a href=\"notes.md\" title=\"<![CDATA[\">here</a>",
    "a quote holding > before the opener": "<!-- Operator note --><a href=\"notes.md\" title=\"a>b<!--\">here</a>",
    "a tag after an instruction": "<?x?><a href=\"notes.md\" title=\"<!--\">here</a>",
    "a tag after a declaration": "<!DOCTYPE x><a href=\"notes.md\" title=\"<!--\">here</a>",
    "a tag after a CDATA section": "<![CDATA[x]]><a href=\"notes.md\" title=\"<!--\">here</a>",
    "a tag in a quotation": "> <!-- Operator note --><a href=\"notes.md\" title=\"<!--\">here</a>",
    "a tag in a list item": "- <!-- Operator note --><a href=\"notes.md\" title=\"<!--\">here</a>",
    "a space after the equals sign": "<!-- Operator note --><a href=\"notes.md\" title= \"<!--\">here</a>",
    "spaces around the equals sign": "<!-- Operator note --><a href=\"notes.md\" title = \"<!--\">here</a>",
    "a textarea holding a comment opener": "<!-- Operator note --><textarea><!--</textarea>",
    "an xmp element holding a comment opener": "<!-- Operator note --><xmp><!--</xmp>",
    "a comment opened after the tag": "<!-- Operator note --><a href=\"notes.md\">here</a><!-- open",
    "a comment opened after a bare less-than": "<!-- Operator note -->1 < 2 <!-- open",
    "a quote left open": "<!-- Operator note --><a href=\"notes.md\" title=\"<!--",
    "a single quote left open": "<!-- Operator note --><a href='notes.md",
    "a tag left open": "<!-- Operator note --><a href=\"notes.md\"",
    "a tag left open after an instruction": "<?x?><span",
    "a tag left open after a CDATA section": "<![CDATA[x]]><span class=x",
  };
  const hidingTitle = "# Filter replacement\n\n<!-- Operator note -->## Filter sizes ";
  const elements: Record<string, string> = {
    "a span with hidden, as the review found": "<span hidden>Stock code FX9</span>",
    "hidden with a value": "<span hidden=\"hidden\">Stock code FX9</span>",
    "hidden until found": "<span hidden=until-found>Stock code FX9</span>",
    "hidden in capitals": "<SPAN HIDDEN>Stock code FX9</SPAN>",
    "a style of display none": "<span style=\"display:none\">Stock code FX9</span>",
    "a style of display none in single quotes": "<span style='display: none'>Stock code FX9</span>",
    "a style of visibility hidden": "<span style=\"visibility:hidden\">Stock code FX9</span>",
    "a template": "<template>Stock code FX9</template>",
    "a script": "<script>Stock code FX9</script>",
    "a noscript element": "<noscript>Stock code FX9</noscript>",
    "a noembed element": "<noembed>Stock code FX9</noembed>",
    "a noframes element": "<noframes>Stock code FX9</noframes>",
    "a title": "<title>Stock code FX9</title>",
    "a datalist": "<datalist><option>Stock code FX9</option></datalist>",
    "a closed dialog": "<dialog>Stock code FX9</dialog>",
    "an iframe": "<iframe>Stock code FX9</iframe>",
    "a video": "<video>Stock code FX9</video>",
    "an audio element": "<audio>Stock code FX9</audio>",
    "a canvas": "<canvas>Stock code FX9</canvas>",
    "a script holding what looks like an end tag": "<script>a = \"</span>\"; Stock code FX9</script>",
    "a hidden span holding a less-than that opens no tag": "<span hidden>1 < 2 Stock code FX9</span>",
    "an rp element": "<rp>Stock code FX9</rp>",
    "a script holding a start tag of its own name": "<script>a<script>Stock code FX9</script> shown words",
    "a script holding an open quote": "<script>var s = \"<b title='Stock code FX9\";</script> shown words",
    "a script whose end tag is in capitals": "<script>a<b title='Stock code FX9</SCRIPT> shown words",
    "a title holding an open quote": "<title><b title='Stock code FX9</title> shown words",
    "aria-hidden, which hides nothing on screen": "<span aria-hidden=\"true\">Stock code FX9</span>",
    "a style that only colours": "<span style=\"color:red\">Stock code FX9</span>",
    "an open details element": "<details open><summary>More</summary>Stock code FX9</details>",
    "a select": "<select><option>Stock code FX9</option></select>",
    "hidden only inside a quoted attribute": "<span title=\"<span hidden>\">Stock code FX9</span>",
    "a hidden span left open": "<span hidden>Stock code FX9",
    "a hidden span left open, holding a less-than that opens no tag": "<span hidden>1 < 2 Stock code FX9",
    "a hidden span closed on a later line": "<span hidden>Stock code\nFX9</span>",
    "a script left open": "<script>Stock code FX9",
    "a closed details element": "<details><summary>More</summary>Stock code FX9</details>",
    "a style whose colon is a character reference": "<span style=\"display&#58;none\">Stock code FX9</span> shown words",
    "a style whose colon is a named reference": "<span style=\"display&colon;none\">Stock code FX9</span> shown words",
    "a style holding a CSS comment": "<span style=\"display:/**/none\">Stock code FX9</span> shown words",
    "a style ending in a CSS comment": "<span style=\"display:none/* x */\">Stock code FX9</span> shown words",
    "a style holding a CSS escape": "<span style=\"d\\69splay:none\">Stock code FX9</span> shown words",
    "a hiding style overridden later in the same style": "<span style=\"display:none;display:inline\">Stock code FX9</span> shown words",
    "a visible child of an element with visibility hidden": "<span style=\"visibility:hidden\"><span style=\"visibility:visible\">Stock code FX9</span></span> shown words",
    "an SVG description": "<svg><desc>Stock code FX9</desc></svg> shown words",
    "bare text in an SVG element": "<svg>Stock code FX9</svg> shown words",
    "text an SVG element shows": "<svg><text>Stock code FX9</text></svg> shown words",
    "a style element": "<style>Stock code FX9</style>",
    "a stylesheet that hides the span after it": "<style>span{display:none}</style><span>Stock code FX9</span> shown words",
    "a stylesheet that hides a class": "<style>.x{display:none}</style><span class=\"x\">Stock code FX9</span> shown words",
    "hidden overridden by display inline": "<span hidden style=\"display:inline\">Stock code FX9</span> shown words",
    "a script with display block": "<script style=\"display:block\">Stock code FX9</script> shown words",
    "a closed dialog with display block": "<dialog style=\"display:block\">Stock code FX9</dialog> shown words",
    "an rp element with display inline": "<rp style=\"display:inline\">Stock code FX9</rp> shown words",
    "hidden until found with content-visibility visible": "<span hidden=until-found style=\"content-visibility:visible\">Stock code FX9</span> shown words",
    "a raw text element left open": "<textarea>Stock code FX9",
  };
  const cases: Array<[string, string]> = [
    ...Object.entries(attributes).map(([name, line]): [string, string] => [name, title + line + after]),
    ...Object.entries(elements).map(([name, element]): [string, string] => [`${name} after a comment`, hidingTitle + element + after]),
  ];
  for (const [name, text] of cases) {
    test(`${name} sets the file aside`, () => {
      setAsideInBothModes(text);
    });
  }

  test("a set-aside file plans no Jev request, so its hidden words reach no one", () => {
    const directory = mkdtempSync(join(tmpdir(), "tail-markup-"));
    try {
      writeFileSync(join(directory, "doc.md"), hidingTitle + elements["a span with hidden, as the review found"] + after);
      const selection = selectDocuments(join(directory, "doc.md"), directory);
      expect(selection.documents).toEqual([]);
      expect(selection.mechanical.setAside?.map(entry => entry.path)).toEqual(["doc.md"]);
    } finally {
      rmSync(directory, { recursive: true });
    }
  });

  test("over several lines, a comment's closing line is read the same way", () => {
    for (const reading of MODES) {
      expect(blocksInDoubt(title + "<!--\nnote\n--><a href=\"notes.md\" title=\"<!--\">here</a>" + after, reading)).toBe(true);
      expect(blocksInDoubt(title + "> - <!-- c --><a href=\"notes.md" + after, reading)).toBe(true);
    }
  });

  test("a less-than that opens no tag in a tail leaves the file in", () => {
    const text = title + "<!-- Operator note -->a < !-- b" + after;
    for (const reading of MODES) {
      expect(blocksInDoubt(text, reading)).toBe(false);
    }
    for (const found of findings(text)) {
      expect(found).toContain("link-text:7");
    }
  });

  test("a tag left open in an ordinary paragraph does not set the file aside", () => {
    expect(blocksInDoubt(title + "Compare a <b The supplier shall comply.\n")).toBe(false);
    // A renderer writes a less-than in a paragraph as text, so no tag opens.
    expect(blocksInDoubt(title + "See [one<!-- ] -->](\\<three]) and <b the rest.\n")).toBe(false);
    expect(blocksInDoubt("# T\n\nSee <span hidden>x\n")).toBe(false);
  });

  test("a line of many hidden elements, or of one never closed, is read once", () => {
    for (const element of ["<span hidden>x</span>".repeat(100_000), "<span hidden>".repeat(100_000), "<script>".repeat(100_000), "<span hidden><b>x</b>".repeat(50_000)]) {
      let started = performance.now();
      readDocument(hidingTitle + element + after);
      expect(performance.now() - started).toBeLessThan(2_000);
      started = performance.now();
      expect(blocksInDoubt(hidingTitle + element + after)).toBe(true);
      expect(performance.now() - started).toBeLessThan(2_000);
    }
  });
});

describe("a fence on the closing line of a CDATA section", () => {
  // Pull request 108 review, blocker 4. Both renderers, seen in Chromium,
  // keep that line in the HTML block and show the fence as text, so the
  // engine reads it right and the guard has no reason to set the file aside.
  const title = "# Filter replacement\n\n";
  const after = "\n\nIntro.\n\n## See also\n\nRead more.\n";
  const closing: Record<string, string> = {
    "tildes, as the review found": "<![CDATA[fixture]]>~~~~",
    "backticks": "<![CDATA[fixture]]>```",
    "a space before the fence": "<![CDATA[fixture]]> ~~~",
    "a section over several lines": "<![CDATA[\nfixture\n]]>~~~",
    "a > inside the section": "<![CDATA[a > b]]>~~~",
  };
  for (const [name, line] of Object.entries(closing)) {
    test(`${name}: the fence is text, the heading below is read, and the file is read`, () => {
      const text = title + line + after;
      expect(blocksInDoubt(text)).toBe(false);
      expect(headingTexts(text)).toEqual(["Filter replacement", "See also"]);
      expect(structure(text).code).toEqual([]);
    });
  }

  test("the README does not say the guard sets such a file aside", () => {
    const readme = readFileSync(join(import.meta.dir, "../../../README.md"), "utf8");
    expect(readme).not.toContain("The first condition above still sets aside a document with a fence there.");
    expect(readme).toContain("A fence after a `<![CDATA[` section is read as text.");
  });
});

describe("a list item with nothing after its marker", () => {
  // When the line ends at the marker, CommonMark puts the item's content one
  // column past it. A blank line straight after an empty item ends it. Both
  // renderers show the fences below as code.
  const guide = "# Guide\n\n";
  const numbered = "## 1. A\n## 2. B\n";
  const codeAfter: Record<string, string> = {
    "a bullet, then a tilde fence one space in": guide + "-\n ~~~\n~~~\n~~~\n\n" + numbered,
    "a bullet, then a backtick fence one space in": guide + "-\n ```\n```\n```\n\n" + numbered,
    "an ordered marker, then a fence two spaces in": guide + "1.\n  ~~~\n~~~\n~~~\n\n" + numbered,
    "a two-digit ordered marker, then a fence three spaces in": guide + "10.\n   ~~~\n~~~\n~~~\n\n" + numbered,
    "a bullet and a blank line, then a fence two spaces in": guide + "-\n\n  ~~~\n~~~\n~~~\n\n" + numbered,
  };
  for (const [name, text] of Object.entries(codeAfter)) {
    test(`${name}: the numbered headings are code, so a comparison lists none`, () => {
      expect(headingTexts(text)).toEqual(["Guide"]);
      expect(newHeadings(text)).toEqual(["Guide"]);
    });
  }

  test("a signpost in that code is no signpost", () => {
    for (const found of findings(guide + "-\n ~~~\n~~~\n~~~\n\n## See also\n")) {
      expect(found.filter(finding => finding.startsWith("empty-signpost"))).toEqual([]);
    }
  });

  test("a heading one space in stands outside the item", () => {
    expect(rootHeadings(guide + "-\n ## A\n")).toEqual(["Guide", "A"]);
    expect(rootHeadings(guide + "1.\n  ## A\n")).toEqual(["Guide", "A"]);
  });

  test("a blank line straight after the item ends it", () => {
    expect(rootHeadings(guide + "-\n\n  ## A\n")).toEqual(["Guide", "A"]);
    expect(rootHeadings(guide + ">\n-\n\n  ## A\n")).toEqual(["Guide", "A"]);
    expect(rootHeadings(guide + "- \n\n  ## A\n")).toEqual(["Guide", "A"]);
  });

  test("an item with content keeps going past a blank line", () => {
    expect(rootHeadings(guide + "- a\n\n  ## A\n")).toEqual(["Guide"]);
  });

  test("text that reaches inside the item gives it content", () => {
    expect(rootHeadings(guide + "-\n  x\n\n  ## A\n")).toEqual(["Guide"]);
  });

  test("text short of the item's column stands outside it, as the empty item holds no paragraph", () => {
    expect(rootHeadings(guide + "-\n x\n\n  ## A\n")).toEqual(["Guide", "A"]);
    expect(structure(guide + "-\n x\n").paragraphs).toEqual([{ line: 4, lines: ["x"] }]);
    expect(structure(guide + "1.\n  x\n").paragraphs).toEqual([{ line: 4, lines: ["x"] }]);
    expect(readDocument(guide + "-\n x\n").lines).toEqual(["# Guide", "", "", "x", ""]);
  });

  test("text after a marker with only spaces or a tab after it stays in the item, as before", () => {
    expect(structure(guide + "-\t\n  x\n").paragraphs.map(block => block.lines)).toEqual([["", "x"]]);
    expect(structure(guide + "-   \n  x\n").paragraphs.map(block => block.lines)).toEqual([["", "x"]]);
  });

  test("a code line below an empty item in a quotation is code, not opening text", () => {
    const text = guide + "> -\n    ~~~\n";
    expect(structure(text).code).toEqual([{ line: 4, text: "~~~" }]);
    expect(readDocument(text).lines).toEqual(["# Guide", "", "", "", ""]);
  });

  test("four spaces short of the item's column are indented code, and the opening is unchanged", () => {
    const text = guide + " 10.\n    ~~~\n";
    expect(structure(text).code).toEqual([{ line: 4, text: "~~~" }]);
    expect(readDocument(text).lines).toEqual(["# Guide", "", "", "", ""]);
  });

  test("a task box is content, so its item keeps going past a blank line", () => {
    expect(rootHeadings(guide + "- [ ] \n\n  ## A\n")).toEqual(["Guide"]);
  });

  test("an empty item ends at a blank line, and the item holding it does not", () => {
    expect(rootHeadings(guide + "- a\n\n  -\n\n  ## A\n")).toEqual(["Guide"]);
    expect(rootHeadings(guide + "- -\n\n   ## A\n")).toEqual(["Guide"]);
  });

  // Empty items followed by more items, or by text after a blank line,
  // still leave the signpost below them with nothing to point to.
  const signposts: Record<string, [string, number]> = {
    "an empty item before another item": [guide + "-\n- b\n\n## See also\n", 6],
    "an empty item between two others": [guide + "- a\n-\n- c\n\n## See also\n", 7],
    "an empty item, a blank line and text": [guide + "-\n\n  x\n\n## See also\n", 7],
  };
  for (const [name, [text, line]] of Object.entries(signposts)) {
    test(`${name} leaves the signpost reported`, () => {
      for (const found of findings(text)) {
        expect(found).toContain(`empty-signpost:${line}`);
      }
    });
  }
});

describe("markup in the text after a comment, instruction, declaration or CDATA section", () => {
  // Pull request 108, round 2 review. A browser opens a tag or markup only at
  // "<" followed by a letter, "!", "/" or "?". Such a construct in the text a
  // comment or similar markup leaves on its line can hide words or show them
  // in ways this reader does not follow, so the file is set aside.
  const body = "\n\n## Replacement parts\n\nRead [here](parts.md).\n\n| | Diameter |\n| --- | --- |\n| gasket | 20 mm |\n";
  const title = "# Pump maintenance\n\n";

  // Blocker 1: the guard read a fenced example as live HTML. Both renderers
  // show the heading, link and table below each of these.
  const example = "<!-- Example tip --><style>.tip {color: navy}</style>";
  const quoted: Record<string, string> = {
    "a backtick fence, as the review found": "```html\n" + example + "\n```",
    "a tilde fence": "~~~html\n" + example + "\n~~~",
    "indented code": "    " + example,
    "a fence in a quotation": "> ```html\n> " + example + "\n> ```",
    "a fence in a list item": "- Example:\n\n  ```html\n  " + example + "\n  ```",
    "a code span": "Write `" + example + "` in the page.",
  };
  for (const [name, block] of Object.entries(quoted)) {
    test(`an example in ${name} is code, so the file is read`, () => {
      const text = title + block + body;
      for (const mode of MODES) {
        expect(blocksInDoubt(text, mode)).toBe(false);
      }
      expect(headingTexts(text)).toContain("Replacement parts");
      for (const found of findings(text)) {
        expect(found.some(finding => finding.startsWith("link-text:"))).toBe(true);
        expect(found.some(finding => finding.startsWith("table-header:"))).toBe(true);
      }
    });
  }

  test("an example in a fence below front matter is code, so the file is read", () => {
    const text = "---\ntitle: Pumps\n---\n" + title + "```html\n" + example + "\n```" + body;
    for (const mode of MODES) {
      expect(blocksInDoubt(text, mode)).toBe(false);
    }
  });

  // Blocker 2: a comment inside a hidden span, which the round 2 reader took
  // as the span's end. Chromium hides INVISIBLE42 through both renderers.
  const tails: Record<string, string> = {
    "a comment inside a hidden span, as the review found": "<!-- Fixture note -->## Case notes <span hidden>Discard<!-- </span> -->INVISIBLE42</span> Fit the case.",
    "a hidden span": "<!-- Fixture note -->## Case notes <span hidden>INVISIBLE42</span> Fit the case.",
    "a link tag": "<!-- Fixture note -->See <a href=\"parts.md\">here</a>.",
    "an end tag alone": "<!-- Fixture note -->Fit the case.</span>",
    "a second comment": "<!-- Fixture note -->Fit the case. <!-- second --> Then test it.",
    "an instruction": "<!-- Fixture note -->Fit the case. <?x?>",
    "a declaration": "<!-- Fixture note -->Fit the case. <!x>",
    "a tag after an instruction": "<?x?>Fit the case. <b>now</b>",
    "a tag after a declaration": "<!DOCTYPE html>Fit the case. <b>now</b>",
    "a tag after a CDATA section": "<![CDATA[x]]>Fit the case. <b>now</b>",
    "a tag after an abrupt comment": "<!-->Fit the case. <b>now</b>",
    "a tag in a quotation": "> <!-- Fixture note -->Fit the case. <b>now</b>",
    "a tag in a list item": "- <!-- Fixture note -->Fit the case. <b>now</b>",
  };
  for (const [name, line] of Object.entries(tails)) {
    test(`${name} after the markup sets the file aside`, () => {
      setAsideInBothModes(title + line + body);
    });
  }

  // Blocker 3: the closing line of markup begun on an earlier line.
  const closing: Record<string, string> = {
    "a declaration over two lines, as the review found": "<!DOCTYPE\nhtml>## Case notes <details><summary>Pump instructions</summary>INVISIBLE42</details> Fit the case.",
    "a comment over three lines": "<!--\nnote\n-->## Case notes <span hidden>INVISIBLE42</span>",
    "an instruction over two lines": "<?x\ny?>Fit the case. <b>now</b>",
    "a CDATA section over two lines": "<![CDATA[\nx]]>Fit the case. <b>now</b>",
    "a comment over two lines in a quotation": "> <!--\n> note -->Fit the case. <b>now</b>",
  };
  for (const [name, lines] of Object.entries(closing)) {
    test(`${name}, with a tag after it, sets the file aside`, () => {
      setAsideInBothModes(title + lines + body);
    });
  }

  // A browser ends an instruction at its first ">", but CommonMark keeps
  // the block open until "?>", so the lines between are raw HTML a browser
  // shows.
  test("a line an instruction's HTML block holds after a browser has closed it is read too", () => {
    setAsideInBothModes(title + "<?x>\nFit the case. <b>now</b>\n?>" + body);
  });

  // The same text after a browser's close, on one line or over lines, and
  // in each place such a block can start.
  const afterBrowserClose: Record<string, string> = {
    "an instruction ended by >": "<?x a> <span hidden>FX9</span> ?>",
    "a comment ended by --!>": "<!-- c --!> <span hidden>FX9</span> -->",
    "a comment ended by --!> over lines": "<!-- c --!>\n<span hidden>FX9</span>\n-->",
    "a CDATA section ended by > over lines": "<![CDATA[x > <span hidden>FX9</span>\n]]>",
  };
  const places: Record<string, (markup: string) => string> = {
    "on line 1": markup => markup + body,
    "indented three spaces": markup => title + "   " + markup.replaceAll("\n", "\n   ") + body,
    "straight after front matter": markup => "---\ntitle: Pumps\n---\n" + markup + body,
    "interrupting a paragraph": markup => title + "Some words\n" + markup + body,
    "in a quotation": markup => title + "> " + markup.replaceAll("\n", "\n> ") + body,
    "in a list item": markup => title + "- " + markup.replaceAll("\n", "\n  ") + body,
  };
  // Pull request 108, round 3 review. A task item's text starts with its
  // checkbox, so a comment after it starts no HTML block: CommonMark reads
  // the comment and the tags after it as inline HTML in a paragraph.
  const task = "<!-- TODO for the maintainer --><kbd>Enter</kbd> confirms the calibration.";
  const taskItems: Record<string, string> = {
    "an open checkbox, as the review found": "- [ ] " + task,
    "a ticked checkbox": "* [x] " + task,
    "a checkbox ticked with a capital": "+ [X] " + task,
    "a checkbox in a numbered item": "1. [ ] " + task,
    "a checkbox in a quotation": "> - [ ] " + task,
    "a checkbox in a nested item": "- Steps:\n  - [ ] " + task,
    "an open checkbox, with the comment over two lines": "- [ ] <!-- TODO for\n  the maintainer --><kbd>Enter</kbd> confirms the calibration.",
  };
  for (const [name, item] of Object.entries(taskItems)) {
    test(`a comment after ${name} is inline HTML, so the file is read`, () => {
      const text = title + item + body;
      for (const mode of MODES) {
        expect(blocksInDoubt(text, mode)).toBe(false);
      }
      for (const found of findings(text)) {
        expect(found.some(finding => finding.startsWith("link-text:"))).toBe(true);
      }
    });
  }

  // Pull request 108, round 4 review. The rest of such a line is Markdown,
  // as the base read it, so a link after the comment is a link.
  test("a link after the comment in a task item is read, as the base reads it", () => {
    const linked = "<!-- TODO for the maintainer --><kbd>Enter</kbd> confirms [here](calibration.md).";
    const items: Array<[string, number]> = [
      ["- [ ] " + linked, 3],
      ["1. [x] " + linked, 3],
      ["> - [ ] " + linked, 3],
      ["- [ ] <!-- TODO for\n  the maintainer --> Press [here](calibration.md).", 4],
    ];
    for (const [item, line] of items) {
      for (const found of findings(title + item + "\n")) {
        expect(found).toContain(`link-text:${line}`);
      }
    }
  });

  test("a comment that starts an item's text, with no checkbox, still starts a block", () => {
    for (const marker of ["- ", "1. ", "> - "]) {
      setAsideInBothModes(title + marker + task + body);
    }
  });

  test("a tag after a browser's close sets the file aside when the block never closes", () => {
    setAsideInBothModes(title + "<?x>\n<span hidden>FX9</span>\n");
    setAsideInBothModes(title + "> <!-- c --!>\n> <span hidden>FX9</span>\n\nAfter words here.\n");
    setAsideInBothModes(title + "- <![CDATA[x >\n  <span hidden>FX9</span>\n\nAfter words here.\n");
  });

  for (const [name, markup] of Object.entries(afterBrowserClose)) {
    test(`a tag after ${name} sets the file aside wherever the block starts`, () => {
      for (const place of Object.values(places)) {
        setAsideInBothModes(place(markup));
      }
    });
  }

  // A "<" followed by anything else is text to a browser. Chromium shows
  // each of these whole, through both renderers.
  const plain: Record<string, string> = {
    "a less-than and a space": "a < b",
    "a heart": "I <3 pumps",
    "a space before a tag name": "< span hidden>shown",
    "an empty pair": "a <> b",
    "a less-than at the end": "the end <",
    "arrows": "x <= y <- z",
    "a space before a comment opener": "a < !-- b",
    "a digit": "a <1> b",
  };
  for (const [name, words] of Object.entries(plain)) {
    test(`${name} after the markup is read as text`, () => {
      const text = title + "<!-- Fixture note -->## Case notes " + words + body;
      for (const mode of MODES) {
        expect(blocksInDoubt(text, mode)).toBe(false);
      }
      // The tail is text in the block, not a heading, as Chromium shows.
      expect(opening(text)).toContain("## Case notes " + words);
      expect(headingTexts(text)).toContain("Replacement parts");
    });

    // A tag elsewhere in the file gets past the guard's quick check, so the
    // parser's own reading of the tail decides.
    test(`${name} after the markup is read as text, with a tag elsewhere in the file`, () => {
      const text = title + "<!-- Fixture note -->## Case notes " + words + body + "\nFit the <b>gasket</b> first.\n";
      for (const mode of MODES) {
        expect(blocksInDoubt(text, mode)).toBe(false);
      }
    });
  }
});
