import { describe, expect, test } from "bun:test";
import { checkBlockBoundaries, type AdmissionClass } from "../../scripts/lib/block-check.ts";
import { blocksInDoubt } from "../../scripts/lib/block-doubt.ts";

describe("checkBlockBoundaries", () => {
  test("refuses all six issue 95 originals and admits clean controls", () => {
    const originals = [
      "# T\n\n<!-- c -->## See also\n",
      "# T\n\n<!-- c -->- [click here](a.md)\n",
      "# T\n\n<!-- c -->| | B |\n|---|---|\n| 1 | 2 |\n",
      "# T\n\n<![CDATA[x]]>~~~\n\n~~~\n\n## See also\n",
      "---\nnote: |\n  <!--\n---\n\n# T\n\n## See also\n",
      "<div>\n~~~\n\n~~~\n\n## See also\n",
    ];
    for (const doc of originals) {
      expect(checkBlockBoundaries(doc).admit).toBe(false);
    }

    const admittedControls = [
      "# T\n\n<!-- c -->\n## See also\n",
      "# T\n\n<!-- c -->\n- [click here](a.md)\n",
      "# T\n\n<!-- c -->\n| | B |\n|---|---|\n| 1 | 2 |\n",
      "---\ntitle: Guide\n---\n\n# T\n\n## See also\n",
      "<div>\n\n~~~\n~~~\n\n## See also\n",
    ];
    for (const doc of admittedControls) {
      expect(checkBlockBoundaries(doc).admit).toBe(true);
    }
  });

  test("preserves all three PR 94 blocksInDoubt conditions unconditionally", () => {
    const pr94Docs = [
      "# T\n\n<!-- c -->~~~\n\n~~~\n\n## See also\n",
      "---\nnote: |\n  ~~~\n---\n\n# T\n",
      "<pre>\n</style>\n</pre>\n",
      "# T\n\n<?x?>~~~\n",
      "# T\n\n<!X>~~~\n",
    ];
    for (const doc of pr94Docs) {
      expect(blocksInDoubt(doc)).toBe(true);
      const result = checkBlockBoundaries(doc);
      expect(result.admit).toBe(false);
      expect(result.reason).toBe("pr94-blocks-in-doubt");
    }
  });

  test("refuses NUL characters and BOM before sensitive line-1 openers", () => {
    expect(checkBlockBoundaries("# T\n\nHello\u0000world.\n")).toEqual({
      admit: false,
      reason: "nul-character",
    });
    expect(checkBlockBoundaries("\uFEFF---\ntitle: Guide\n---\n\n# T\n").admit).toBe(false);
    expect(checkBlockBoundaries("\uFEFF<!-- c -->\n").admit).toBe(false);
    expect(checkBlockBoundaries("\uFEFFPlain opening paragraph.\n").admit).toBe(true);
  });

  test("recovers coverage class by class in plan order", () => {
    const classes: AdmissionClass[] = [
      "clean",
      "metadata",
      "comments",
      "media",
      "media-inline",
      "layout-headings",
      "layout-full",
    ];
    const specimens: Array<{ minClass: AdmissionClass; text: string }> = [
      { minClass: "clean", text: "# Title\n\nPlain paragraph with `<div>` in code.\n" },
      { minClass: "metadata", text: "---\ntitle: Guide\nversion: 1.0\n---\n\n# Title\n" },
      { minClass: "comments", text: "# Title\n\n<!-- standalone -->\n\nBody.\n" },
      { minClass: "media", text: "<p align=\"center\">\n  <a href=\"https://example.com\"><img src=\"a.png\" alt=\"Logo\" /></a><br/>\n</p>\n" },
      { minClass: "media-inline", text: "<div align=\"center\">\n  <picture><source srcset=\"a.png\"><img src=\"b.png\" alt=\"Logo\"></picture>\n</div>\n" },
      { minClass: "layout-headings", text: "<details>\n<summary><b>More</b></summary>\n\nBody.\n\n</details>\n" },
      { minClass: "layout-full", text: "<table>\n  <tr><td>Cell one</td></tr>\n</table>\n" },
    ];
    for (const specimen of specimens) {
      const minIndex = classes.indexOf(specimen.minClass);
      for (const [index, cls] of classes.entries()) {
        const verdict = checkBlockBoundaries(specimen.text, { maxClass: cls });
        expect(verdict.admit).toBe(index >= minIndex);
      }
    }
  });

  test("enforces front-matter structural rules and frontMatter: false mode", () => {
    const badFrontMatters = [
      "---\n---\n\n# T\n",
      "---\ntitle: Guide\n...\n\n# T\n",
      "---\ntitle: Guide\n---\n# T\n",
      "---\ntitle: Guide\n\nversion: 1.0\n---\n\n# T\n",
      "---\nnote: |\n  <!-- c -->\n---\n\n# T\n",
      "---\nnote: text <!-- unclosed\n---\n\n# T\n",
      "---\nsummary: Hypertext Transfer Protocol (HTTP)\n---\n\n# T\n",
      "---\n    indented: yes\n---\n\n# T\n",
      "---\n# comment\n---\n\n# T\n",
      "---\ntags:\n  - one\n---\n\n# T\n",
      "---\n[ref]: /url\n---\n\n# T\n",
    ];
    for (const doc of badFrontMatters) {
      expect(checkBlockBoundaries(doc).admit).toBe(false);
    }
    // Ordinary thematic break is clean Markdown.
    expect(checkBlockBoundaries("---\n\n# Title\n", { maxClass: "clean" }).admit).toBe(true);
    // With frontMatter: false, leading `---` is not front matter.
    expect(checkBlockBoundaries("---\ntitle: Guide\n---\n# T\n", { frontMatter: false, maxClass: "clean" }).admit).toBe(true);
  });

  test("refuses unsafe comments, PIs, declarations, CDATA and raw elements", () => {
    const refused = [
      "<!-->text\n",
      "<!--->text\n",
      "<!-- c --!>\n",
      "<!-- unclosed\n",
      "<!-- multi\nline --!>\n",
      "<!-- c -->tail\n",
      "> <!-- multi\noutside\n",
      "<?xml version=\"1.0\"?>\n",
      "<?x?>###### Deep.\n",
      "<!DOCTYPE html>\n",
      "<![CDATA[We shall utilise.]]>\n",
      "<pre>\ncode\n</pre>\n",
      "<script>alert(1)</script>\n",
      "<style>body{}</style>\n",
      "<textarea>text</textarea>\n",
    ];
    for (const doc of refused) {
      expect(checkBlockBoundaries(doc).admit).toBe(false);
    }
    // Clean multi-line comment in root and inside a list item.
    expect(checkBlockBoundaries("<!-- line 1\nline 2 -->\n\nText.\n").admit).toBe(true);
    expect(checkBlockBoundaries("- item\n\n  <!-- comment -->\n\n  next\n").admit).toBe(true);
  });

  test("refuses Markdown block and inline syntax inside Type-6/7 HTML blocks", () => {
    const refused = [
      "<p>\n# Heading\n</p>\n",
      "<p>\n~~~\n</p>\n",
      "<p>\n- list item\n</p>\n",
      "<p>\n> quote\n</p>\n",
      "<p>\n---\n</p>\n",
      "<p>\na | b\n---|---\n</p>\n",
      "<p>\n<!-- comment -->\n</p>\n",
      "<p>\n`code`\n</p>\n",
      "<p>\nRead [click here](a.md)\n</p>\n",
      "<p>\nEscaped \\*text\\*\n</p>\n",
      "<p>\n<img src=\"a.png\", width=10>\n</p>\n",
      "<p>\n<my-custom>hi</my-custom>\n</p>\n",
      "<p><a title=\"[click\n](a.md)\">text</a></p>\n",
      "<p>\n---|---\n</p>\n",
      "<p>text <!-- inline --> </p>\n",
      "First sentence.\n<div>Second sentence.</div>\n",
      "<div>\n<pre>x</pre>\n</div>\n",
      "<div>\n  <!-- inline comment -->\n</div>\n",
      "<div>\nfoo\n---\n</div>\n",
      "> Quote\n<!-- comment -->\n> Continued\n",
      "<!-- multi\nline --!>\nend -->\n",
    ];
    for (const doc of refused) {
      expect(checkBlockBoundaries(doc).admit).toBe(false);
    }
    // Tag-only closing Type-6 interrupting a paragraph before blank/EOF is admitted.
    expect(checkBlockBoundaries("Paragraph line.\n</details>\n\nNext.\n").admit).toBe(true);
    expect(checkBlockBoundaries("> Quoted line.\n<!-- end -->\n\nNext.\n").admit).toBe(true);
    expect(checkBlockBoundaries("- Item line.\n</details>\n\nNext.\n").admit).toBe(true);
    expect(checkBlockBoundaries("> - Item line.\n>  </details>\n\nNext.\n").admit).toBe(true);
  });

  test("handles code blocks, tabs, containers, tables, alerts, link defs and inline HTML", () => {
    const admitted = [
      "```\n<div>\n<!--\n<style>\n```\n",
      "~~~\n<![CDATA[x]]>\n~~~\n",
      "> ```\n> code\noutside\n",
      "    <div>\n    <!--\n\n    more code\n\nNormal text.\n",
      "\t<div>\n\t<!--\n\nNormal text.\n",
      "> [!NOTE]\n> Alert body.\n\nText.\n",
      "[ref\\]]: <https://example.com/a\\>b> \"Title\" \n[ref2]: https://example.com/a\\)b 'Title'\n[ref3]: https://example.com (Title)\n\nSee [ref].\n",
      "| A | B |\n|---|---|\n| 1 | 2 |\n\nAfter.\n",
      "# Heading with <!-- note --> and `<code>` and \\<tag>\n",
      "Paragraph with <!-- inline --> and <span data-x = '1' flag width=10>ok</span >.\n",
      "Paragraph\n===\n\nNext.\n",
      "> Quote\nlazy line\n\n1. First\n   continued\n\n* Bullet\n",
      "> Quote\n> ```inline```\n\nNext.\n",
      "> Quote\n> \n\nNext.\n",
      "Line 1.\r\nLine 2.\r\n",
      "<p align = 'center' data-flag width=100>Visible text.</p>\n",
      "<p><a b=\"c\nd\">x</a></p>\n",
      "<a href=\"https://example.com\">Docs</a>",
    ];
    for (const doc of admitted) {
      expect(checkBlockBoundaries(doc).admit).toBe(true);
    }

    const refusedInline = [
      "Text <!--> bad.\n",
      "Text <!---> bad.\n",
      "Text <!-- bad --!> x.\n",
      "Text <!-- unclosed.\n",
      "Text <?pi?> x.\n",
      "Text <!DECL> x.\n",
      "Text <![CDATA[hidden]]> x.\n",
      "Text <style>css</style> x.\n",
      "Text <script>js</script> x.\n",
      "| A | B |\n|---|---|\n| <style>x</style> | 2 |\n",
      "-\n\n  <div>\n  ~~~\n\n~~~\n",
      "-\n\n  text <span>hi</span>\n",
      "> [!NOTE]\n>     <div>\n",
      "<p></p!>\n",
      "<p><a href=></p>\n",
      "<p><a href=\"unclosed</p>\n",
    ];
    for (const doc of refusedInline) {
      expect(checkBlockBoundaries(doc).admit).toBe(false);
    }
  });

  test("handles EOF open HTML blocks, container exits and long pathological inputs without crashing", () => {
    expect(checkBlockBoundaries("<!-- unclosed at EOF").admit).toBe(false);
    expect(checkBlockBoundaries("<p>Valid at EOF</p>").admit).toBe(true);
    // Container exit after HTML block inside quote differs from parse.ts lazy continuation.
    expect(checkBlockBoundaries("> <div>\n> ok\noutside\n").admit).toBe(false);
    expect(checkBlockBoundaries("- item\n  <br/>\n  <br/>\n\nafter\n").admit).toBe(true);

    // Pathological linear-time inputs must finish quickly without throwing.
    const longComment = "<!-- " + "--!".repeat(10_000) + "\n";
    expect(checkBlockBoundaries(longComment).admit).toBe(false);
    const longAttrs = "<a " + 'b="c" '.repeat(5_000) + ">\n";
    expect(checkBlockBoundaries(longAttrs).admit).toBe(true);
    const longUnclosedTag = "<a " + 'b="c" '.repeat(5_000) + "\n";
    expect(checkBlockBoundaries(longUnclosedTag).admit).toBe(true);
  });
});
