import { describe, expect, test } from "bun:test";
import { blocksInDoubt } from "../../scripts/lib/block-doubt.ts";

// The two documents of issue 92. commonmark.js renders their numbered
// headings as code. The parser now pairs the comment's fences the same way,
// so that document is read. The front matter one stays set aside: GitHub
// reads the block as metadata and CommonMark reads its fence as open.
const COMMENT_THEN_FENCE = "# T\n\n<!-- c -->~~~\n\n~~~\n\n## 1. A\n## 2. B\n\n## See also\n";
const FENCE_IN_FRONT_MATTER = "---\nnote: |\n  ~~~\n---\n\n# T\n\n## 1. A\n## 2. B\n\n## See also\n";

describe("a document whose blocks parse.ts and CommonMark may read differently", () => {
  test("is not one where a fence follows the end of a comment, instruction or declaration, as issue 92 reports", () => {
    const read = [
      COMMENT_THEN_FENCE,
      "<!-- c -->```\n",
      "<!-- c --> \t~~~~\n",
      "<!-->~~~\n",
      "<?x?>~~~\n",
      "<?x>~~~\n",
      "<?x\n>~~~\n",
      "<!-- c --!>~~~\n",
      "<!--\nc --!>~~~\n",
      "<!X>~~~\n",
      "<!doctype x>```\n",
      "<!--\nc -->~~~\n",
      "<!X\n>~~~\n",
      "<!X\ntext\n> ~~~\n",
      "> <!-- c -->~~~\n",
      "- <!-- c -->~~~\n",
    ];
    for (const text of read) {
      expect(blocksInDoubt(text)).toBe(false);
    }
  });

  test("is one whose front matter leaves a fence open, as issue 92 reports, unless front matter is off", () => {
    const named = [
      FENCE_IN_FRONT_MATTER,
      "---\nnote: |\n  ```\n---\n",
    ];
    for (const text of named) {
      expect(blocksInDoubt(text), text).toBe(true);
      // Read as text, the block is the document, and its fence is read where it stands.
      expect(blocksInDoubt(text, { frontMatter: false }), text).toBe(false);
    }
    // Fences that pair leave nothing open, and a tab under a paragraph makes
    // four columns of indentation, which carries the paragraph on.
    expect(blocksInDoubt("---\nnote: |\n  ~~~\n  x\n  ~~~\n---\n")).toBe(false);
    expect(blocksInDoubt("---\nnote: |\n\t~~~\n...\n")).toBe(false);
  });

  test("is one where a tag before a no-break space would change the headings if read as commonmark.js reads it", () => {
    const nbsp = "\u00a0";
    // commonmark.js opens an HTML block at the tag, which takes the fence, so the headings show.
    expect(blocksInDoubt(`# T\n\n<div${nbsp}>\n~~~\n\n## 1. A\n## 2. B\n`)).toBe(true);
    // Both readings pair the two fences, so nothing changes.
    expect(blocksInDoubt(`# T\n\n<div${nbsp}>\n~~~\n~~~\n\n## 1. A\n## 2. B\n`)).toBe(false);
    // A no-break space away from a tag's name is ordinary text.
    expect(blocksInDoubt(`# T\n\nText${nbsp}here.\n`)).toBe(false);
    expect(blocksInDoubt(`# T\n\n<div>${nbsp}\n~~~\n`)).toBe(false);
  });

  test("leaves out the lines commonmark.js would make the tag's HTML block, and counts text past it", () => {
    const nbsp = "\u00a0";
    // The front matter grid: commonmark.js holds the `---` line as HTML and
    // Bun's renderer as code. Both show every heading, so it is read.
    expect(blocksInDoubt(`---\nnote: |\n  <Div${nbsp}>\n  ~~~\n---\n~~~\n\n# T\n\n## 1. A\n## 2. B\n`, { frontMatter: false })).toBe(false);
    // The block runs to the end of a text with no blank line below it.
    expect(blocksInDoubt(`# T\n\n<div${nbsp}>\n~~~\nWords`)).toBe(false);
    // Past the blank line, one reading hides the text as code and the other shows it.
    expect(blocksInDoubt(`# T\n\n<div${nbsp}>\n~~~\n\nOpen the green door.\n`)).toBe(true);
  });

  test("stays named whatever line is added before it, as the reader of plain text it is", () => {
    // Review B1: a start tag in inline code once hid the real one below it.
    const masked = "# `<pre>`\n<script>\n</pre>\n~~~\n</script>\n## See also\n";
    expect(blocksInDoubt(masked)).toBe(true);
    const named = [
      masked,
      "# T\n\n<pre>\n</style>\n\n~~~\n</pre>\n\n## See also\n",
      "<script>\n</textarea>\n",
      "<pre>\n</pre >\n",
    ];
    const tags = ["pre", "script", "style", "textarea"];
    const contexts = ["# T `<TAG>`", "`<TAG>`", "<!-- <TAG> -->", "~~~\n<TAG>\n~~~", "> <TAG>", "    <TAG>", "[T](x \"<TAG>\")", "Text <TAG>", "</TAG>", "<TAG>", "~~~", "<!--"];
    let checked = 0;
    for (const text of named) {
      for (const context of contexts) {
        for (const tag of tags) {
          expect(blocksInDoubt(`${context.replaceAll("TAG", tag)}\n\n${text}`)).toBe(true);
          checked += 1;
        }
      }
    }
    expect(checked).toBe(named.length * contexts.length * tags.length);
  });

  test("is not one whose raw element both readers end on the same line", () => {
    for (const text of ["<pre>4<script>x</script>3</pre>\n", "<pre>4<style>a>b</style>2</pre>\n"]) {
      expect(blocksInDoubt(text)).toBe(false);
    }
  });

  test("is one where a raw element ends at another raw element's end tag, or at a spaced one", () => {
    const doubtful = [
      "# T\n\n<pre>\n</style>\n\n~~~\n</pre>\n\n## 1. A\n## 2. B\n\n## See also\n",
      "<script>\n</textarea>\n",
      "<STYLE>x</Pre>\n",
      "<pre>\n</pre >\n",
      "- <textarea>\n  </script>\n",
    ];
    for (const text of doubtful) {
      expect(blocksInDoubt(text)).toBe(true);
    }
    const agreed = ["<pre>\n</pre>\n\n~~~\n", "<pre>x</PRE>\n<style>\n</style>\n", "<preface>\n</style>\n", "</style>\n<pre>\n", "<pre>\n"];
    for (const text of agreed) {
      expect(blocksInDoubt(text)).toBe(false);
    }
  });

  test("is not one that holds comments, fences and front matter apart", () => {
    const agreed = [
      "",
      "# T\n\n<!-- c -->\n\n~~~\ncode\n~~~\n",
      "# T\n\n<!-- c --> text ~~ not a fence\n",
      "> ~~~\n> code\n> ~~~\n",
      "> ~~~\n\n<!X>\n",
      "a ?> b\n\n~~~\n",
      "---\ntitle: T\n---\n\n~~~\ncode\n~~~\n",
      "---\ntitle: a ~~~ b\n---\n",
      "---\nnot front matter\n  ~~~\n---\n",
    ];
    for (const text of agreed) {
      expect(blocksInDoubt(text)).toBe(false);
    }
  });

  test("reads a hostile line once", () => {
    for (const line of ["<!A".repeat(200_000), "<?".repeat(300_000), `<pre>${"</pre".repeat(200_000)}`, `<pre>${"</pre ".repeat(150_000)}`, "<pre<style".repeat(100_000),">".repeat(600_000), `-->${" ".repeat(600_000)}x`, `<!A${"> ".repeat(300_000)}`]) {
      const started = performance.now();
      expect(blocksInDoubt(line)).toBe(false);
      expect(performance.now() - started).toBeLessThan(1_000);
    }
  });
});
