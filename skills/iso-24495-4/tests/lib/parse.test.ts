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
});
