import { describe, expect, test } from "bun:test";
import { frontMatterRange, headings, readDocument, structure, toLines } from "../../scripts/lib/parse.ts";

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
  test("front matter is not read as front matter when a fence it holds is still open at its end", () => {
    expect(frontMatterRange(toLines("---\nnote: |\n  ~~~\n---\n"))).toBeNull();
    expect(frontMatterRange(toLines("---\nnote: |\n  ```\n...\n"))).toBeNull();
    expect(frontMatterRange(toLines("---\nnote: |\n  ~~~~ x\n  ~~~\n---\n"))).toBeNull();
  });

  test("front matter still stands when its fences pair, or no line is a fence", () => {
    expect(frontMatterRange(toLines("---\nnote: |\n  ~~~\n  ~~~\n---\n"))).toEqual({ start: 0, end: 4 });
    expect(frontMatterRange(toLines("---\nnote: |\n    ~~~\n---\n"))).toEqual({ start: 0, end: 3 });
    expect(frontMatterRange(toLines("---\nnote: |\n  ```a`b\n---\n"))).toEqual({ start: 0, end: 3 });
    expect(frontMatterRange(toLines("---\ntitle: T\n---\n"))).toEqual({ start: 0, end: 2 });
  });

  test("a fence inside HTML in front matter pairs nothing, and a fence of the other character closes nothing", () => {
    expect(frontMatterRange(toLines("---\nnote: |\n  <!--\n  ~~~\n  -->\n---\n"))).toEqual({ start: 0, end: 5 });
    expect(frontMatterRange(toLines("---\nnote: |\n  <pre>\n  ~~~\n  </pre>\n---\n"))).toEqual({ start: 0, end: 5 });
    expect(frontMatterRange(toLines("---\nnote: |\n  <!-- x -->\n  ~~~\n---\n"))).toBeNull();
    expect(frontMatterRange(toLines("---\nnote: |\n  <pre></pre>\n  ~~~\n---\n"))).toBeNull();
    expect(frontMatterRange(toLines("---\nnote: |\n  ~~~\n  ```\n---\n"))).toBeNull();
    expect(frontMatterRange(toLines("---\nnote: |\n  ~~~\n  ~~~ x\n---\n"))).toBeNull();
  });

  test("the headings after such front matter are code until the fence closes", () => {
    expect(named("---\nnote: |\n  ~~~\n---\n\n# T\n\n## 1. A\n## 2. B\n")).toEqual([]);
    expect(named("---\nnote: |\n  ~~~\n---\n\n~~~\n\n# T\n\n## 1. A\n## 2. B\n")).toEqual(["8: T", "10: 1. A", "11: 2. B"]);
  });

  test("a balanced fence in front matter can hold a line that is no fence", () => {
    expect(frontMatterRange(toLines("---\nnote: |\n  ~~~\n  Inside the specimen.\n  ~~~\n---\n"))).toEqual({ start: 0, end: 5 });
  });
});

describe("generic HTML blocks and fences, as the PR 104 review reports (B1 and B2)", () => {
  test("a fence below a generic HTML opener in front matter pairs nothing, so the front matter stands", () => {
    for (const tag of ["<div>", "<section>", "</div>", "<div class=\"x\">", "<div", "<table>", "<search>"]) {
      expect(frontMatterRange(toLines(`---\nnote: |\n  ${tag}\n  ~~~\n---\n`)), tag).toEqual({ start: 0, end: 4 });
      expect(frontMatterRange(toLines(`---\nnote: |\n  ${tag}\n  ~~~~\n---\n`)), tag).toEqual({ start: 0, end: 4 });
    }
    // A complete tag that is no block tag opens such a block only where no
    // paragraph is open, so it needs the blank line a block scalar can hold.
    expect(frontMatterRange(toLines("---\nnote: |\n\n  <custom-block>\n  ~~~\n---\n"))).toEqual({ start: 0, end: 5 });
    expect(frontMatterRange(toLines("---\nnote: |\n  <custom-block>\n  ~~~\n---\n"))).toBeNull();
    expect(frontMatterRange(toLines("---\nnote: |\n  <span>\n  ~~~\n---\n"))).toBeNull();
    // The block ends at a blank line, so a fence below one is a fence.
    expect(frontMatterRange(toLines("---\nnote: |\n  <div>\n\n  ~~~\n---\n"))).toBeNull();
    // Prose in place of the tag leaves the fence open, as before.
    expect(frontMatterRange(toLines("---\nnote: |\n  code\n  ~~~\n---\n"))).toBeNull();
  });

  test("valid front matter whose scalar holds HTML and a fence leaves the body fences to pair as written", () => {
    // With a body fence, that fence opens the code block.
    expect(named("---\nnote: |\n  <div>\n  ~~~\n---\n\n~~~\n\n# T\n\n## 1. A\n## 2. B\n")).toEqual([]);
    // Without one, the title and the numbered headings stand.
    expect(named("---\nnote: |\n  <div>\n  ~~~\n---\n\n# T\n\n## 1. A\n## 2. B\n")).toEqual(["7: T", "9: 1. A", "10: 2. B"]);
    // The control: prose in place of the tag, so the scalar fence is a fence
    // and the body fence closes it.
    expect(named("---\nnote: |\n  code\n  ~~~\n---\n\n~~~\n\n# T\n\n## 1. A\n## 2. B\n")).toEqual(["9: T", "11: 1. A", "12: 2. B"]);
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
      "---\nnote: |\n  <!-- x -->\n  <custom-block>\n  ~~~\n---\n",
      "---\nnote: |\n  <pre></pre>\n  <custom-block>\n  ~~~\n---\n",
      "---\nnote: |\n  ~~~\n  x\n  ~~~\n  <custom-block>\n  ~~~\n---\n",
      "---\n# Note\n  <custom-block>\n  ~~~\n---\n",
      "---\nnote: |\n  ***\n  <custom-block>\n  ~~~\n---\n",
      "---\nnote: |\n  Scalar\n  ===\n  <custom-block>\n  ~~~\n---\n",
      "---\nnote: |\n\n  </custom-block>\n  ~~~\n---\n",
    ];
    for (const text of scalars) {
      expect(frontMatterRange(toLines(text)), text).not.toBeNull();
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
