import { describe, expect, test } from "bun:test";
import { blocksInDoubt } from "../../scripts/lib/block-doubt.ts";

// The two documents of issue 93. commonmark.js renders their See also lines as code.
const COMMENT_THEN_FENCE = "# T\n\n<!-- c -->~~~\n\n~~~\n\n## 1. A\n## 2. B\n\n## See also\n";
const FENCE_IN_FRONT_MATTER = "---\nnote: |\n  ~~~\n---\n\n# T\n\n## 1. A\n## 2. B\n\n## See also\n";

describe("a document whose blocks parse.ts and CommonMark may read differently", () => {
  test("is one where a fence follows the end of a comment, instruction or declaration", () => {
    const doubtful = [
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
    for (const text of doubtful) {
      expect(blocksInDoubt(text)).toBe(true);
    }
  });

  test("is one whose front matter holds a line shaped like a fence, when front matter is read", () => {
    const doubtful = [
      FENCE_IN_FRONT_MATTER,
      "---\nnote: |\n  ```\n---\n",
      "---\nnote: |\n\t~~~\n...\n",
      "---\nnote: |\n  ~~~\n  x\n  ~~~\n---\n",
    ];
    for (const text of doubtful) {
      expect(blocksInDoubt(text)).toBe(true);
      expect(blocksInDoubt(text, { frontMatter: true })).toBe(true);
      expect(blocksInDoubt(text, { frontMatter: false })).toBe(false);
    }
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
      "# T\n\n<!-- c -->~~~\n\n~~~\n\n## See also\n",
      "# T\n\n<?x>~~~\n\n~~~\n",
      "# T\n\n<!X\n>~~~\n",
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

  test("reads a line of unfinished tags after a comment once", () => {
    for (const line of [`<!-- c -->${"<a ".repeat(200_000)}`, `<!-- c -->${"<a b=\"".repeat(150_000)}`, `<!A>${"<a b='x' ".repeat(100_000)}`, `${"> ".repeat(100_000)}<?x?><a`]) {
      const started = performance.now();
      expect(blocksInDoubt(line)).toBe(true);
      expect(performance.now() - started).toBeLessThan(1_000);
    }
  });

  test("reads a hostile line once", () => {
    for (const line of ["<!A".repeat(200_000), "<?".repeat(300_000), `<pre>${"</pre".repeat(200_000)}`, `<pre>${"</pre ".repeat(150_000)}`, "<pre<style".repeat(100_000),">".repeat(600_000), `-->${" ".repeat(600_000)}x`, `<!A${"> ".repeat(300_000)}`, `${"> ".repeat(300_000)}x`, `${"- 1. ".repeat(100_000)}<!--`]) {
      const started = performance.now();
      expect(blocksInDoubt(line)).toBe(false);
      expect(performance.now() - started).toBeLessThan(1_000);
    }
  });
});
