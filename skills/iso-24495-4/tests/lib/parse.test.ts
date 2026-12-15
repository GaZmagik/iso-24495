import { describe, expect, test } from "bun:test";
import { blocksInDoubt } from "../../scripts/lib/block-doubt.ts";
import { frontMatterCarriesBlock, frontMatterRange, headings, readDocument, structure, toLines } from "../../scripts/lib/parse.ts";

/** Whether a text's front matter, read as Markdown, carries a block into its body. */
function carries(text: string): boolean {
  return frontMatterCarriesBlock(toLines(text));
}

/** The headings of a text as "line: wording", for a compact comparison. */
function named(text: string): string[] {
  return headings(text).map(heading => `${heading.line}: ${heading.text}`);
}

describe("a fence after hidden markup, as issue 92 reports", () => {
  test("the rest of a comment line starts no fence, so the next fence opens the code block", () => {
    const text = "# T\n\n<!-- c -->~~~\n\n~~~\n\n## 1. A\n## 2. B\n";
    expect(named(text)).toEqual(["1: T"]);
    expect(structure(text).code).toEqual([{ line: 5, text: "\n## 1. A\n## 2. B" }]);
  });

  test("the rest of a hidden markup line starts no heading, list or other block either", () => {
    expect(named("# T\n\n<!-- c -->## 1. A\n\n## 2. B\n")).toEqual(["1: T", "5: 2. B"]);
    expect(named("# T\n\n<?x?>## 1. A\n\n## 2. B\n")).toEqual(["1: T", "5: 2. B"]);
    expect(named("# T\n\n<!DOCTYPE x>## 1. A\n\n## 2. B\n")).toEqual(["1: T", "5: 2. B"]);
  });

  test("hidden markup CommonMark keeps open holds the lines after it, whatever ends it for a browser", () => {
    // A browser ends a processing instruction at the first ">" and a comment
    // at "--!>", so the calibrated reading can still show their tails as
    // text. CommonMark ends the block only at "?>" or "-->", so no heading
    // or fence pairs inside it.
    expect(named("# T\n\n<?x>\n\n## 1. A\n## 2. B\n")).toEqual(["1: T"]);
    expect(named("# T\n\n<!-- c --!>\n\n## 1. A\n## 2. B\n")).toEqual(["1: T"]);
    expect(named("# T\n\n<![CDATA[\n\n## 1. A\n]]>\n\n## 2. B\n## 3. C\n")).toEqual(["1: T", "8: 2. B", "9: 3. C"]);
    expect(named("# T\n\n<?x>\n\n~~~\n\n~~~\n\n## 1. A\n## 2. B\n")).toEqual(["1: T"]);
  });

  test("a sentence after hidden markup on one line stays readable text", () => {
    expect(readDocument("<!-- hidden --> The supplier shall comply.\n").lines[0]).toContain("The supplier shall comply.");
    expect(readDocument("<?hidden > The supplier shall comply. ?>\n").lines[0]).toContain("The supplier shall comply.");
  });

  test("a fence inside a quotation after a comment starts no fence there either", () => {
    expect(named("> <!-- c -->~~~\n>\n> ~~~\n>\n> ## Quoted\n")).toEqual([]);
  });

  test("hidden markup left open inside a quotation ends with the quotation", () => {
    expect(named("> <?x>\n\n## 1. A\n## 2. B\n")).toEqual(["3: 1. A", "4: 2. B"]);
    expect(named("<![CDATA[x]]>\n\n## 1. A\n")).toEqual(["3: 1. A"]);
  });
});

describe("front matter that holds a fence, as issue 92 reports", () => {
  // The block stays front matter, as GitHub reads it. A renderer without
  // front matter reads its lines as Markdown, so where that reading leaves a
  // block open at the closing delimiter the two readings of the body differ,
  // and the audits set the document aside.
  test("front matter stands when a fence it holds is still open at its end, and is named as carrying it", () => {
    for (const text of ["---\nnote: |\n  ~~~\n---\n", "---\nnote: |\n  ```\n...\n", "---\nnote: |\n  ~~~~ x\n  ~~~\n---\n"]) {
      expect(frontMatterRange(toLines(text)), text).not.toBeNull();
      expect(carries(text), text).toBe(true);
    }
  });

  test("front matter carries nothing when its fences pair, or no line is a fence", () => {
    for (const text of ["---\nnote: |\n  ~~~\n  ~~~\n---\n", "---\nnote: |\n    ~~~\n---\n", "---\nnote: |\n  ```a`b\n---\n", "---\ntitle: T\n---\n"]) {
      expect(carries(text), text).toBe(false);
    }
    expect(carries("# T\n")).toBe(false);
  });

  test("a fence inside HTML in front matter pairs nothing, and a fence of the other character closes nothing", () => {
    expect(carries("---\nnote: |\n  <!--\n  ~~~\n  -->\n---\n")).toBe(false);
    expect(carries("---\nnote: |\n  <pre>\n  ~~~\n  </pre>\n---\n")).toBe(false);
    expect(carries("---\nnote: |\n  <!-- x -->\n  ~~~\n---\n")).toBe(true);
    expect(carries("---\nnote: |\n  <pre></pre>\n  ~~~\n---\n")).toBe(true);
    expect(carries("---\nnote: |\n  ~~~\n  ```\n---\n")).toBe(true);
    expect(carries("---\nnote: |\n  ~~~\n  ~~~ x\n---\n")).toBe(true);
  });

  test("an HTML block still open at the delimiter carries into the body", () => {
    expect(carries("---\nnote: |\n  <!--\n---\n\n# T\n")).toBe(true);
    expect(carries("---\nnote: |\n  <pre>\n---\n\n# T\n")).toBe(true);
    // A generic block ends at the first blank line, so it carries only into a body line straight below.
    expect(carries("---\nnote: |\n  <div>\n---\n# T\n")).toBe(true);
    expect(carries("---\nnote: |\n  <div>\n---\n\n# T\n")).toBe(false);
    expect(carries("---\nnote: |\n  <div>\n---")).toBe(false);
  });

  test("a paragraph under a \"...\" delimiter carries on, and counts only where it changes a block", () => {
    // Text carried on is text in either reading.
    expect(carries("---\ndescription: |\n  md\n...\nThe text.\n")).toBe(false);
    expect(carries("---\ndescription: |\n  md\n...\n# T\n")).toBe(false);
    expect(carries("---\ndescription: |\n  md\n...\n\nThe text.\n===\n")).toBe(false);
    // An underline would take the front matter's text into the heading.
    expect(carries("---\ndescription: |\n  md\n...\nThe text.\n===\n")).toBe(true);
    // Indented code, a list, a table row or a complete tag cannot open there.
    for (const below of ["    code", "2. Item", "| a | b |", "<span>"]) {
      expect(carries(`---\ndescription: |\n  md\n...\n${below}\n`), below).toBe(true);
    }
    // "---" underlines the paragraph and ends it.
    expect(carries("---\ndescription: |\n  md\n---\nThe text.\n===\n")).toBe(false);
    expect(carries("---\ndescription: |\n  md\n...\nThe text.\n")).toBe(false);
  });

  test("a quotation or list item in front matter, beside a line that may open a fence or HTML, is not followed and so counts", () => {
    expect(carries("---\ntags:\n  - a\nnote: |\n  ~~~\n  ~~~\n---\n")).toBe(true);
    expect(carries("---\ntags:\n  - a\nnote: |\n  <b>\n---\n")).toBe(true);
    expect(carries("---\ntags:\n  - a\n  - b\n---\n")).toBe(false);
  });

  test("the headings after such front matter are read as the body, and the document is set aside", () => {
    expect(named("---\nnote: |\n  ~~~\n---\n\n# T\n\n## 1. A\n## 2. B\n")).toEqual(["6: T", "8: 1. A", "9: 2. B"]);
  });

  test("a balanced fence in front matter can hold a line that is no fence", () => {
    expect(carries("---\nnote: |\n  ~~~\n  Inside the specimen.\n  ~~~\n---\n")).toBe(false);
  });

  test("a lone equals line has no paragraph to underline, so it is text, and an underline needs one", () => {
    expect(carries("---\nnote: |\n\n  ===\n  <span>\n  ~~~\n---\n")).toBe(true);
    expect(carries("---\nnote: |\n  Text\n  ===\n  <span>\n  ~~~\n---\n")).toBe(false);
  });
});

describe("generic HTML blocks and fences, as the PR 104 review reports (B1 and B2)", () => {
  test("a fence below a generic HTML opener in front matter pairs nothing, so nothing carries into the body", () => {
    for (const tag of ["<div>", "<section>", "</div>", "<div class=\"x\">", "<div", "<table>", "<search>", "<link href=\"x\">", "<option>", "<optgroup>", "<menuitem>"]) {
      expect(carries(`---\nnote: |\n  ${tag}\n  ~~~\n\n---\n`), tag).toBe(false);
      expect(carries(`---\nnote: |\n  ${tag}\n  ~~~~\n\n---\n`), tag).toBe(false);
      // With no blank line, the generic block takes the delimiter and the body line below it.
      expect(carries(`---\nnote: |\n  ${tag}\n  ~~~\n---\n~~~\n`), tag).toBe(true);
    }
    // A complete tag that is no block tag opens such a block only where no
    // paragraph is open, so it needs the blank line a block scalar can hold.
    expect(carries("---\nnote: |\n\n  <custom-block>\n  ~~~\n\n---\n")).toBe(false);
    expect(carries("---\nnote: |\n  <custom-block>\n  ~~~\n---\n")).toBe(true);
    expect(carries("---\nnote: |\n  <span>\n  ~~~\n---\n")).toBe(true);
    // The block ends at a blank line, so a fence below one is a fence.
    expect(carries("---\nnote: |\n  <div>\n\n  ~~~\n---\n")).toBe(true);
    // Prose in place of the tag leaves the fence open, as before.
    expect(carries("---\nnote: |\n  code\n  ~~~\n---\n")).toBe(true);
  });

  test("front matter whose scalar would carry a block into the body is set aside, and the body is read as written", () => {
    for (const text of [
      "---\nnote: |\n  <div>\n  ~~~\n---\n~~~\n\n# T\n\n## 1. A\n## 2. B\n",
      "---\nnote: |\n  code\n  ~~~\n---\n\n~~~\n\n# T\n\n## 1. A\n## 2. B\n",
    ]) {
      expect(blocksInDoubt(text), text).toBe(true);
    }
    // A blank line below the delimiter ends a generic block, so both readings
    // open code at the body fence.
    expect(blocksInDoubt("---\nnote: |\n  <div>\n  ~~~\n---\n\n~~~\n\n# T\n\n## 1. A\n## 2. B\n")).toBe(false);
    // A blank line after a generic block's last line ends it inside the front matter.
    const ended = "---\nnote: |\n  <div>\n  ~~~\n\n---\n\n# T\n\n## 1. A\n## 2. B\n";
    expect(blocksInDoubt(ended)).toBe(false);
    expect(named(ended)).toEqual(["8: T", "10: 1. A", "11: 2. B"]);
  });

  test("a fence on its own line below a generic HTML opener is no fence, so the next fence opens the code block", () => {
    for (const tag of ["<div>", "<section>", "</div>", "<custom-block>", "<span>", "<a href=\"x\">", "<div"]) {
      const text = `# T\n\n${tag}\n~~~\n\n~~~\n\n## See also\n`;
      expect(named(text), tag).toEqual(["1: T"]);
      expect(structure(text).code, tag).toEqual([{ line: 6, text: "\n## See also" }]);
    }
    // With a blank line below the tag the two fences pair, and the heading stands.
    expect(named("# T\n\n<div>\n\n~~~\n\n~~~\n\n## See also\n")).toEqual(["1: T", "9: See also"]);
    // A block tag interrupts a paragraph. A complete inline tag does not.
    expect(named("# T\n\nText.\n<div>\n~~~\n\n~~~\n\n## See also\n")).toEqual(["1: T"]);
    expect(named("# T\n\nText.\n<span>\n~~~\n\n~~~\n\n## See also\n")).toEqual(["1: T", "9: See also"]);
    expect(named("# T\n\n<span>x\n~~~\n\n~~~\n\n## See also\n")).toEqual(["1: T", "8: See also"]);
  });

  test("the B2 document: a comment tail above a generic block no longer exposes a heading in code", () => {
    const text = "# T\n\n<!-- c -->~~~\n\n<div>\n~~~\n\n~~~\n\n## See also\n";
    expect(named(text)).toEqual(["1: T"]);
    expect(structure(text).code).toEqual([{ line: 8, text: "\n## See also" }]);
    expect(named("# T\n\n<!-- c -->~~~\n\n<div>\n\n~~~\n\n~~~\n\n## See also\n")).toEqual(["1: T", "11: See also"]);
  });

  test("a generic block inside a quotation or a list item holds its fence lines too", () => {
    expect(named("> <div>\n> ~~~\n>\n> ~~~\n>\n> ## Quoted\n")).toEqual([]);
    expect(structure("# T\n\n- <div>\n  ~~~\n\n  ~~~\n\n## 1. A\n## 2. B\n").code.map(block => block.line)).toEqual([6]);
  });

  test("a complete tag after a line that ends a paragraph in front matter opens a generic block too", () => {
    const scalars = [
      "---\nnote: |\n  <!-- x -->\n  <custom-block>\n  ~~~\n\n---\n",
      "---\nnote: |\n  <pre></pre>\n  <custom-block>\n  ~~~\n\n---\n",
      "---\nnote: |\n  ~~~\n  x\n  ~~~\n  <custom-block>\n  ~~~\n\n---\n",
      "---\n# Note\n  <custom-block>\n  ~~~\n\n---\n",
      "---\nnote: |\n  ***\n  <custom-block>\n  ~~~\n\n---\n",
      "---\nnote: |\n  Scalar\n  ===\n  <custom-block>\n  ~~~\n\n---\n",
      "---\nnote: |\n\n  </custom-block>\n  ~~~\n\n---\n",
    ];
    for (const text of scalars) {
      expect(frontMatterCarriesBlock(toLines(text)), text).toBe(false);
    }
  });

  test("a closing tag alone opens a generic block, a raw tag opens its own block, and a tag after a comment on one line opens neither", () => {
    for (const tag of ["</span>", "</custom-block>"]) {
      expect(named(`# T\n\n${tag}\n~~~\n\n~~~\n\n## See also\n`), tag).toEqual(["1: T"]);
    }
    for (const tag of ["pre", "script", "style", "textarea"]) {
      expect(structure(`# T\n\n<${tag}>\n~~~\n\n## 1. A\n`).headings.map(heading => heading.text), tag).toEqual(["T"]);
    }
    expect(structure("# T\n\n<!-- c --><div>\n~~~\n\n## See also\n").code.map(block => block.line)).toEqual([4]);
    expect(structure("> <div>\n> ~~~\n~~~\n\n## See also\n").code.map(block => block.line)).toEqual([3]);
  });

  test("an underlined line inside hidden markup makes no setext heading", () => {
    expect(named("# T\n\n<?x>\nSee also\n===\n?>\n")).toEqual(["1: T"]);
  });
});
