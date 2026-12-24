import { describe, expect, test } from "bun:test";
import { compareUnits, compareVersions, comparisonReport, formatComparison, type Comparison, type Unit } from "../../scripts/lib/restructure.ts";
import { figureFound, figureValues, foundIn, numberWords, pairReworded, wordsOf, WEIGHING_BUDGET, type Meter } from "../../scripts/lib/rewording.ts";
import { htmlTextDocuments } from "../fixtures/html-text-documents.ts";

/** The paths every printed comparison here names. */
const PATHS = { before: "old.md", after: "new.md", authorText: null };

/** The first line, the table header and divider, of every printed comparison here. */
const HEAD = ["Restructure comparison: before `old.md`, after `new.md`", "| Kind | Before | After | Finding |", "|------|--------|-------|---------|"];

/** The closing statements of a printed comparison that weighed its rewording. */
const TAIL = [
  "The comparison reads wording, not meaning.",
  "It pairs a reworded unit only where the two share half the longer one's words or more, and reads only figures and code spans as values.",
];

/** The line printed last when a value was looked for in a new version in doubt. */
const IN_DOUBT = "The comparison reads the new version as leaving markup open across the end of a block, so what a reader sees of it is in doubt, and no value is listed as not found.";

/**
 * Examples of a limit of clause 23a: pieces of a value that markup separates
 * in the new version, where a renderer drops or moves that markup, so a
 * reader sees the value whole and the comparison lists it. The CommonMark
 * reference, commonmark.js 0.31.2 with parse5 7.3.0, showed each value whole
 * when these were chosen; the tests here do not run it. Each is the markup,
 * the value, and the new version.
 */
const SEPARATED: ReadonlyArray<readonly [string, string, string]> = [
  ["an HTML block holds a code span", "42", "Something else.\n\n<div>\n`x` 4<!--\n\n<!---->2\n</div>\n"],
  ["a line inside an HTML block opens as another HTML block would", "a<b>c", "Run it first.\n\n<div>\n<style>\n\n</style>a<!--\n--><!--x--->\\<b>c\n</div>\n"],
  ["an HTML block holds a code span, which CommonMark does not read there", "npm test", "Run it first.\n\n<pre> Use `\"` here. np<![CDATA[x]]></script>m <b\n>>test\"></pre>\n"],
  ["a quotation marker stands straight after a list marker", "a<b>c", "Run it first.\n\n- >a\\<b<span title=\"a\n  >b\">&gt;c\n"],
  ["an HTML block in a quotation holds both, with a number", "42", "Something else.\n\n> <pre> Use `\"` here. 4<b\n> ><script><!--</script>2></pre>\n"],
  ["an HTML block holds a code span, with a number", "42", "Something else.\n\n<div>\n Use `\"` here. 4<!--\n\n--><!-- <b> -->2\n</div>\n"],
  ["a tag, then a quotation marker inside a closed fence", "npm test", "Run it first.\n\n> np<b>m\n> ```\n> test\n> ```\n"],
  ["a tag, then a quotation marker inside a fence left open", "npm test", "Run it first.\n\n> np<b>m\n> ```\n> test\n"],
  ["an inline table, whose text a browser moves before it, with a code span", "npm test", "Run it first.\n\nText <table><tr><td>test</td></tr>npm </table>\n"],
  ["an inline table, whose text a browser moves before it, with a number", "42", "Something else.\n\nText <table><tr><td>2</td></tr>4</table>\n"],
  ["an image, whose alternative text a page does not hold", "npm test", "Run it first.\n\nnp![x](x)m\n\n test\n"],
  ["a link definition over two lines, which a renderer drops", "npm test", "Run it first.\n\nnpm\n\n[r]:\nx\n\n test\n"],
  ["a pipe, where the comparison reads a table and a renderer a heading", "npm test", "Run it first.\n\n| a |\n|---|\n| npm\n===\n test |\n"],
  ["front matter, which a renderer reads as a rule and a heading", "npm test", "---\ntitle: npm\n---\ntest\n"],
  ["an inline link's label, and a backslash that ends a line in a heading", "npm test", "Run it first.\n\nnp[](x)m\\\n test\n===\n"],
  ["an inline link's label beside emphasis", "42", "Something else.\n\n10. __4__[](x)2\n"],
];

/**
 * The same markup changed so that it no longer separates the value, or with
 * the value cut: each is the change, the value, whether it is listed, and the
 * new version.
 */
const SEPARATED_CONTROLS: ReadonlyArray<readonly [string, string, boolean, string]> = [
  ["the fenced quotation with no fence", "npm test", false, "Run it first.\n\n> np<b>m\n> test\n"],
  ["the fenced quotation with its value cut", "npm test", true, "Run it first.\n\n> np<b>m\n> ```\n> tset\n> ```\n"],
  ["the table with the number's text first in the file", "42", false, "Something else.\n\nText <table>4<tr><td>2</td></tr></table>\n"],
  ["the table with the code span's text first in the file", "npm test", false, "Run it first.\n\nText <table>npm <tr><td>test</td></tr></table>\n"],
];

/** The line printed in place of the rows part N gives, when the weighing passed its limit. */
const NOT_WEIGHED = "Its searches for reworded units, new tables and values passed their limit, so it paired no reworded unit, read no new table and traced no value.";

/** The printed comparison of two texts. */
function printed(before: string, after: string): string[] {
  return formatComparison(compareVersions(before, after, null), PATHS).split("\n");
}

/** Each rewritten pair as its two texts, the words shared and the words of the longer. */
function rewritten(comparison: Comparison): Array<[string, string, number, number]> {
  return comparison.rewritten.map(pair => [pair.before.key, pair.after.key, pair.shared, pair.longer]);
}

/** Each value not found, as its kind and its text. */
function values(comparison: Comparison): Array<[string, string]> {
  return comparison.values.map(value => [value.kind, value.value]);
}

/** The values of the original a comparison of two texts lists as not found. */
function lost(before: string, after: string): string[] {
  return compareVersions(before, after, null).values.map(value => value.value);
}

/** The line of counts, with every count zero but those given. */
function counts(given: Partial<Record<"kept" | "rewritten" | "tables" | "dropped" | "added" | "values", number>>): string {
  const count = { kept: 0, rewritten: 0, tables: 0, dropped: 0, added: 0, values: 0, ...given };
  return `Kept ${count.kept}: moved 0, steps out of order 0. Rewritten ${count.rewritten}. Into new tables ${count.tables}. `
    + `Dropped ${count.dropped}. Added ${count.added}. Values not found ${count.values}. From the author 0. Marked gaps 0. `
    + "New headings 0. Headings gone 0. New labels 0. Labels gone 0.";
}

/** A fresh meter with the given limit. */
function meter(limit = WEIGHING_BUDGET): Meter {
  return { spent: 0, limit };
}

/** A sentence unit for each text, each a paragraph of its own, as a file of them separated by blank lines would give. */
function sentencesOf(texts: readonly string[]): Unit[] {
  return texts.map((key, index) => ({ kind: "sentence", line: 2 * index + 1, key, block: index }));
}

/** The steps pairing `count` reworded units takes, each unit pairing once. */
function spentFor(count: number): number {
  const before = Array.from({ length: count }, (unused, index) => ({ kind: "sentence" as const, line: index + 1, key: `Step ${index} now.`, block: index }));
  const after = Array.from({ length: count }, (unused, index) => ({ kind: "sentence" as const, line: index + 1, key: `Step ${index} today.`, block: index }));
  const counted = meter(Number.POSITIVE_INFINITY);
  expect(pairReworded(before, after, counted)?.length).toBe(count);
  return counted.spent;
}

/** A source of numbers from 0 to 1 that gives the same run for the same seed. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * One of the items, drawn from `random`.
 *
 * @throws {Error} When there are no items.
 */
function pick<T>(items: readonly T[], random: () => number): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error("pick needs at least one item");
  return item;
}

/** Part 5's own plans example, as its skill gives it, before and after. */
const PLANS_BEFORE = "The Basic plan costs £5 per month and includes 10 GB of storage but no\npriority support, whereas the Pro plan is £15 per month with 100 GB and\n"
  + "priority support, and the Team plan, at £40 per month, offers 1 TB,\npriority support, and audit logs.\n";
const PLANS_AFTER = "Choose a plan based on storage and support needs:\n\n| Plan | Price / month | Storage | Priority support | Audit logs |\n"
  + "|------|---------------|---------|------------------|------------|\n| Basic | £5 | 10 GB | No | No |\n| Pro | £15 | 100 GB | Yes | No |\n| Team | £40 | 1 TB | Yes | Yes |\n";

describe("a reworded unit is paired with its original", () => {
  test("a unit left over that shares half the longer one's words or more is rewritten, and neither dropped nor added", () => {
    const comparison = compareVersions("Close the valve now.\n", "Close the valve today.\n", null);
    expect(rewritten(comparison)).toEqual([["Close the valve now.", "Close the valve today.", 3, 4]]);
    expect([comparison.dropped, comparison.added]).toEqual([[], []]);
    expect(printed("Close the valve now.\n", "Close the valve today.\n")).toEqual([
      ...HEAD,
      "| rewritten | 1 | 1 | Reworded, keeping 3 of 4 words. Confirm that it still says what the original said: \"Close the valve today.\", from \"Close the valve now.\" |",
      "", counts({ rewritten: 1 }),
      ...TAIL,
    ]);
  });

  test("half the longer one's words pairs, and less does not, counted against the longer of the two", () => {
    expect(rewritten(compareVersions("Lead with the outcome.\n", "Opening states the outcome.\n", null))).toEqual([["Lead with the outcome.", "Opening states the outcome.", 2, 4]]);
    expect(rewritten(compareVersions("Lead with the clear outcome.\n", "Opening states the outcome.\n", null))).toEqual([]);
    expect(rewritten(compareVersions("Opening states the outcome.\n", "Lead with the clear outcome.\n", null))).toEqual([]);
    const control = compareVersions("Lead with the clear outcome.\n", "Opening states the outcome.\n", null);
    expect([control.dropped.map(unit => unit.key), control.added.map(unit => unit.key)]).toEqual([["Lead with the clear outcome."], ["Opening states the outcome."]]);
  });

  test("two shared words are the least that pairs, so short units sharing one word stay dropped and added", () => {
    expect(rewritten(compareVersions("Close.\n", "Close it.\n", null))).toEqual([]);
    expect(rewritten(compareVersions("| Size |\n|---|\n| 10 GB |\n", "| Size |\n|---|\n| 100 GB |\n", null))).toEqual([]);
    expect(rewritten(compareVersions("Close it.\n", "Close it!\n", null))).toEqual([["Close it.", "Close it!", 2, 2]]);
  });

  test("a word counts as often as it stands, in any letter case, and punctuation and a bold label are not words", () => {
    expect(wordsOf("The the VALVE, café!")).toEqual(["the", "the", "valve", "café"]);
    expect(rewritten(compareVersions("The the valve.\n", "The valve valve.\n", null))).toEqual([["The the valve.", "The valve valve.", 2, 3]]);
    expect(rewritten(compareVersions("CLOSE THE VALVE.\n", "close the valve!\n", null))).toEqual([["CLOSE THE VALVE.", "close the valve!", 3, 3]]);
    expect(rewritten(compareVersions("**Purpose:** Close the valve now.\n", "Close the valve today.\n", null))).toEqual([["Purpose: Close the valve now.", "Close the valve today.", 3, 4]]);
  });

  test("a sentence, a list item, a table cell and an image alternative pair across kinds", () => {
    expect(rewritten(compareVersions("Close the valve now.\n", "- Close the valve today.\n", null))).toEqual([["Close the valve now.", "Close the valve today.", 3, 4]]);
    expect(rewritten(compareVersions("![Pressure chart for May](a.png)\n", "| Chart |\n|---|\n| Pressure chart for June |\n", null))).toEqual([["Pressure chart for May", "Pressure chart for June", 3, 4]]);
  });

  test("a heading, a code block, a slot and the author's wording never pair", () => {
    const headings = compareVersions("## Close the valve now\n\nText.\n", "## Close the valve today\n\nText.\n", null);
    expect([rewritten(headings), headings.newHeadings.length, headings.headingsGone.length]).toEqual([[], 1, 1]);
    const code = compareVersions("```\nclose the valve now\n```\n", "```\nclose the valve today\n```\n", null);
    expect([rewritten(code), code.dropped.length, code.added.length]).toEqual([[], 1, 1]);
    const slot = compareVersions("[Author needed: the valve now]\n", "[Author needed: the valve today]\n", null);
    expect([rewritten(slot), slot.dropped.length, slot.gaps.length]).toEqual([[], 1, 1]);
    const author = compareVersions("Close the valve now.\n", "Close the valve today.\n", "Close the valve today.\n");
    expect([rewritten(author), author.dropped.length, author.fromAuthor.length]).toEqual([[], 1, 1]);
  });

  test("the pair sharing the largest part of its words is taken first, and copies pair earliest first", () => {
    const steps = compareVersions("Run step one now. Run step two now.\n", "Run step two today. Run step one today.\n", null);
    expect(rewritten(steps)).toEqual([["Run step one now.", "Run step one today.", 3, 4], ["Run step two now.", "Run step two today.", 3, 4]]);
    const copies = compareVersions("Close the valve now.\n\nClose the valve now.\n", "Close the valve today.\n", null);
    expect(copies.rewritten.map(pair => pair.before.line)).toEqual([1]);
    expect(copies.dropped.map(unit => unit.line)).toEqual([3]);
  });

  test("two units sharing one word do not pair, even where that word is the rarer word of each", () => {
    const apart = compareVersions("Close valves.\n\nShut valves.\n\nFix valves.\n", "Close pumps.\n\nRun pumps.\n\nTest pumps.\n", null);
    expect(rewritten(apart)).toEqual([]);
    const together = compareVersions("Close the valves.\n\nShut valves.\n\nFix valves.\n", "Close the pumps.\n\nRun pumps.\n\nTest pumps.\n", null);
    expect(rewritten(together)).toEqual([["Close the valves.", "Close the pumps.", 2, 3]]);
  });

  test("taking the closest pair first can make fewer pairs than another pairing would", () => {
    // Pairing the first with the second new unit, and the second with the first, would make two pairs.
    const comparison = compareVersions("Close the red valve now.\n\nShut the red valve today.\n", "Close the red valve today.\n\nClose the blue pump now.\n", null);
    expect(rewritten(comparison)).toEqual([["Close the red valve now.", "Close the red valve today.", 4, 5]]);
    expect([comparison.dropped.map(unit => unit.key), comparison.added.map(unit => unit.key)]).toEqual([["Shut the red valve today."], ["Close the blue pump now."]]);
  });

  test("a label added to one copy of repeated wording keeps both copies, and pairs nothing", () => {
    const comparison = compareVersions("Close the valve.\n\nClose the valve.\n", "**Purpose:** Close the valve.\n\nClose the valve.\n", null);
    expect([comparison.kept.length, comparison.rewritten.length, comparison.newLabels.length, comparison.moved.length]).toEqual([2, 0, 1, 0]);
  });

  test("swapping the two versions pairs the same units", () => {
    const before = "Fit the new seal. Close the valve now. Read the gauge daily.\n";
    const after = "Close the valve today.\n\n- Fit the seal.\n- Read the gauge weekly.\n";
    const forward = rewritten(compareVersions(before, after, null));
    const backward = rewritten(compareVersions(after, before, null)).map(([first, second, shared, longer]) => [second, first, shared, longer]);
    expect(forward).toHaveLength(3);
    expect(backward.sort()).toEqual(forward.sort());
  });

  test("a reworded unit is not read for order, so moving it lists no move", () => {
    const comparison = compareVersions("Fit the seal. Check the lip. Close the valve now.\n", "Close the valve today. Fit the seal. Check the lip.\n", null);
    expect([comparison.kept.length, comparison.moved.length, comparison.rewritten.length]).toEqual([2, 0, 1]);
  });

  test("CRLF line endings, tabs, characters past the basic plane, a hard line break and a wrapped line pair as in plain text", () => {
    const plain = rewritten(compareVersions("Close the valve now 🙂.\n", "Close the valve today 🙂.\n", null));
    expect(plain).toEqual([["Close the valve now 🙂.", "Close the valve today 🙂.", 3, 4]]);
    expect(rewritten(compareVersions("Close the\tvalve now 🙂.\r\n", "Close the valve\\\ntoday 🙂.\r\n", null))).toEqual([["Close the valve now 🙂.", "Close the valve today 🙂.", 3, 4]]);
  });

  test("empty and identical files pair nothing and list no value", () => {
    for (const [before, after] of [["", ""], ["Keep 5 bar.\n", "Keep 5 bar.\n"], ["", "Close the valve.\n"], ["Close the valve 5 times.\n", ""]]) {
      const comparison = compareVersions(before ?? "", after ?? "", null);
      expect(comparison.rewritten).toEqual([]);
      expect(comparison.tables).toEqual([]);
    }
    expect(lost("Close the valve 5 times.\n", "")).toEqual(["5"]);
    expect(lost("Keep 5 bar.\n", "Keep 5 bar.\n")).toEqual([]);
  });

  test("the JSON report lists each rewritten pair with both lines, both excerpts and the words counted", () => {
    const report = comparisonReport(compareVersions("Text.\n\nClose the valve now.\n", "Close the valve today.\n", null), PATHS);
    expect(report.rewritten).toEqual([{ before: 3, after: 1, kind: "sentence", excerpt: "Close the valve today.", original: "Close the valve now.", shared: 3, words: 4 }]);
    expect(report.dropped).toEqual([{ line: 1, kind: "sentence", excerpt: "Text." }]);
    expect(report.weighed).toBe(true);
  });
});

describe("a value of the original that the new version does not hold", () => {
  test("a number from a reworded unit, found nowhere in the new version, is listed with both lines", () => {
    expect(printed("Keep it below 5 bar.\n", "Keep it below the limit.\n")).toEqual([
      ...HEAD,
      "| value | 1 | 1 | A number of the original is not found as written in the new version, nor as the same value in figures or words. Confirm that it was not cut or changed: \"5\" in \"Keep it below 5 bar.\" |",
      "| rewritten | 1 | 1 | Reworded, keeping 3 of 5 words. Confirm that it still says what the original said: \"Keep it below the limit.\", from \"Keep it below 5 bar.\" |",
      "", counts({ rewritten: 1, values: 1 }),
      ...TAIL,
    ]);
  });

  test("a number from a dropped unit is listed with no line in the new version", () => {
    expect(printed("Close the valve. Keep it below 5 bar.\n", "Close the valve.\n").slice(3, -4)).toEqual([
      "| dropped | 1 | | No unchanged copy is in the new version: \"Keep it below 5 bar.\" |",
      "| value | 1 | | A number of the original is not found as written in the new version, nor as the same value in figures or words. Confirm that it was not cut or changed: \"5\" in \"Keep it below 5 bar.\" |",
    ]);
  });

  test("a code span is listed when its text stands nowhere in the new version", () => {
    const comparison = compareVersions("Run `npm test` before you merge.\n", "Run the tests before you merge.\n", null);
    expect(values(comparison)).toEqual([["code", "npm test"]]);
    expect(formatComparison(comparison, PATHS).split("\n")[3]).toBe("| value | 1 | 1 | A code span of the original is not found as written in the new version. Confirm that it was not cut or changed: \"npm test\" in \"Run npm test before you merge.\" |");
  });

  test("a code span that HTML shows whole is held, though a quoted attribute in the markup splitting it holds an angle bracket", () => {
    // Review R2-1 on PR 85: the text of this pre block is exactly "npm test".
    const before = "Run `npm test` first.\n";
    expect(lost(before, "Run it first.\n\n<pre>np<span title=\">\">m</span> test</pre>\n")).toEqual([]);
    // Control: the same markup with no angle bracket in the attribute.
    expect(lost(before, "Run it first.\n\n<pre>np<span title=\"plain\">m</span> test</pre>\n")).toEqual([]);
    // Control: a code span genuinely cut is still listed, with the same markup beside it.
    expect(lost(before, "Run it first.\n\n<pre>np<span title=\">\">m</span> tset</pre>\n")).toEqual(["npm test"]);
  });

  test("markup is taken out before character references are decoded, so a tag written as references is text a reader sees", () => {
    const before = "Use `<thinking> now` here.\n";
    expect(lost(before, "Use it.\n\n<pre>&lt;thinking&gt; <i>now</i></pre>\n")).toEqual([]);
    // Control: the code span's last word changed.
    expect(lost(before, "Use it.\n\n<pre>&lt;thinking&gt; <i>later</i></pre>\n")).toEqual(["<thinking> now"]);
  });

  test("a value found anywhere in the new version is not listed: in another unit, a new table or a code block", () => {
    expect(lost("Close the valve. Keep it below 5 bar.\n", "Close the valve.\n\nThe limit is 5 bar.\n")).toEqual([]);
    expect(lost("Keep it below 5 bar.\n", "Keep it low.\n\n| Limit | Pressure |\n|---|---|\n| 5 bar | high |\n")).toEqual([]);
    expect(lost("Run `npm test` before you merge.\n", "Run the tests before you merge.\n\n```\nnpm test --watch\n```\n")).toEqual([]);
    expect(lost("Use port `8080` now.\n", "Use the port now. The port is `8080`.\n")).toEqual([]);
  });

  test("a number found in figures or words of the same value is not listed, and one written another way is", () => {
    const sameValue: Array<[string, string]> = [
      ["1,000", "1000"], ["1000", "1,000"], ["1 000", "1000"], ["1000", "1 000"], ["1.000", "1000"], ["2.50", "2.5"], ["05", "5"], ["1,5", "1.5"],
      ["50%", "50 per cent"], ["5", "five"], ["25", "twenty-five"], ["2000", "two thousand"], ["105", "one hundred and five"], ["3rd", "third"], ["12", "Twelve"],
    ];
    for (const [figure, written] of sameValue) {
      expect(lost(`It takes ${figure} days now.\n`, `It takes ${written} days today.\n`), `${figure} written as ${written}`).toEqual([]);
    }
    const anotherWay: Array<[string, string, string]> = [["0.5", "50%", "0.5"], ["5", "several", "5"], ["1.5", "15", "1.5"], ["1.13.0", "1.13", "1.13.0"], ["1 000", "2 000", "1 000"]];
    for (const [figure, written, value] of anotherWay) {
      expect(lost(`It takes ${figure} days now.\n`, `It takes ${written} days today.\n`), `${figure} written as ${written}`).toEqual([value]);
    }
  });

  test("a figure is found where its runs of digits stand in the same order with only marks or spaces between them", () => {
    const sameRuns: Array<[string, string]> = [["3,4", "3, 4"], ["10.30", "10:30"], ["2026-09-28", "2026/09/28"], ["1.2.3", "1 - 2 - 3"], ["4.2", "4|2"], ["3,4", "3,\n4"]];
    for (const [figure, written] of sameRuns) {
      expect(lost(`Use ${figure} now.\n`, `Use ${written} today.\n`), `${figure} written as ${written}`).toEqual([]);
    }
    // A word between the runs, other runs or another order is not the same figure.
    const notSame: Array<[string, string, string[]]> = [["4.2", "4 point 2", ["4.2"]], ["2.5", "2.7", ["2.5"]], ["10.30", "30.10", ["10.30"]], ["0.7.0", "0.7", ["0.7.0"]]];
    for (const [figure, written, listed] of notSame) {
      expect(lost(`Use ${figure} now.\n`, `Use ${written} today.\n`), `${figure} written as ${written}`).toEqual(listed);
    }
  });

  test("a date's month is found as the month's name, in full or cut to three letters", () => {
    expect(lost("Released on 2026-09-28 now.\n", "Released on 28 September 2026 today.\n")).toEqual([]);
    expect(lost("Released on 28/09/2026 now.\n", "Released on 28 Sep 2026 today.\n")).toEqual([]);
    expect(lost("Released on 2026-09-28 now.\n", "Released on 28 October 2026 today.\n")).toEqual(["09"]);
  });

  test("a value whose text stands anywhere in the new version is not listed, even inside a longer word or figure", () => {
    expect(lost("Use `a-b` now.\n", "Use xa-b and a today.\n")).toEqual([]);
    expect(lost("Use `a-b` now.\n", "Use a-bc and b today.\n")).toEqual([]);
    expect(lost("Read page 13 now.\n", "Read page 1.13.0 today.\n")).toEqual([]);
    expect(lost("Read clause 49 now.\n", "Read ISO 24495 today.\n")).toEqual([]);
    // Controls: the same changes with the text gone.
    expect(lost("Use `a-b` now.\n", "Use a-c and b today.\n")).toEqual(["a-b"]);
    expect(lost("Read page 13 now.\n", "Read page 1.14.0 today.\n")).toEqual(["13"]);
  });

  test("a code span is compared exactly but for its white space, and a number inside one is not read on its own", () => {
    expect(lost("Set `limit=1,000` now.\n", "Set `limit=1000` now.\n")).toEqual(["limit=1,000"]);
    expect(lost("Set `limit=1000` now.\n", "Set `limit=1000` today.\n")).toEqual([]);
    expect(figureValues("Set limit=1,000 now.", [{ start: 4, end: 15 }]).map(value => value.text)).toEqual([]);
    // White space is made single on both sides, so a change of spacing alone is not listed.
    expect(lost("Run `echo  foo` now.\n", "Run `echo foo` today.\n")).toEqual([]);
    expect(lost("Run `echo\tfoo` now.\n", "Run `echo foo` today.\n")).toEqual([]);
    expect(lost("Run `echo  foo` now.\n", "Run `echo bar` today.\n")).toEqual(["echo foo"]);
  });

  test("a code span holding a full stop is one value, traced whole, even where it splits the sentence", () => {
    const units = compareVersions("Run `a. b` now. Then stop here.\n", "", null).dropped;
    expect(units.map(unit => unit.key)).toEqual(["Run a.", "b now.", "Then stop here."]);
    expect(lost("Run `a. b` now. Then stop here.\n", "")).toEqual(["a. b"]);
    expect(lost("Run `a. b` now. Then stop here.\n", "Use `a. b` instead.\n")).toEqual([]);
    // The unit it starts in is kept, so it is traced with the unit it runs into.
    const hidden = compareVersions("Run `a. b` now.\n", "Run `a. c` now.\n\nKeep b.\n", null);
    expect(hidden.kept.map(pair => pair.before.key)).toEqual(["Run a."]);
    expect(hidden.values.map(value => [value.value, value.unit.key])).toEqual([["a. b", "b now."]]);
  });

  test("a code span that ends its prose is traced, as a list item or a table cell that is only code", () => {
    expect(lost("- `npm test`\n", "- Run it.\n")).toEqual(["npm test"]);
    expect(lost("| Command |\n|---|\n| `make all` |\n", "| Command |\n|---|\n| make it |\n")).toEqual(["make all"]);
    expect(lost("Run `npm  test`\n", "Run it.\n")).toEqual(["npm test"]);
    expect(lost("- `npm test`\n", "- Run `npm test`.\n")).toEqual([]);
  });

  test("a character reference in the prose does not move a code span", () => {
    expect(lost("Use &#57344;fake&#57345; and `--send` now.\n", "Use other and --send now.\n")).toEqual([]);
    expect(lost("Use &#57344;fake&#57345; and `--send` now.\n", "Use other now.\n")).toEqual(["--send"]);
    expect(lost("Use &amp; and `a&b` now.\n", "Use and now.\n")).toEqual(["a&b"]);
  });

  test("a code span in an image alternative is read as prose, and a number in it as a number", () => {
    expect(lost("![Use `--send` now](x.png)\n", "![Use send now](x.png)\n")).toEqual([]);
    expect(lost("![Set `limit=1000` now](x.png)\n", "![Set `limit=1,000` now](x.png)\n")).toEqual([]);
    expect(lost("![Set `limit=1000` now](x.png)\n", "![Set `limit=2000` now](x.png)\n")).toEqual(["1000"]);
    // Control: the same code span in a sentence is traced.
    expect(lost("Use `--send` now.\n", "Use send now.\n")).toEqual(["--send"]);
  });

  test("a value is looked for in the whole new file: image alternatives, link text and destinations, headings, HTML and character references", () => {
    const before = "Run `npm test` first.\n";
    const places = [
      "![Run npm test](x.png)", "[npm test](guide.md)", "[the guide](https://example.org/npm test)", "## npm test", "<div>\nnpm test\n</div>",
      "<pre>\n<b>npm</b> test\n</pre>", "---\ncommand: &#110;pm test\n---", "Run `npm\ntest` there.",
    ];
    for (const place of places) {
      const after = place.startsWith("---") ? `${place}\n\nRun it first.\n` : `Run it first.\n\n${place}\n`;
      expect(lost(before, after), place).toEqual([]);
      expect(lost(before, after.replaceAll("test", "tset")), `control: ${place}`).toEqual(["npm test"]);
    }
    // A backslash escape outside every unit is read as the character it escapes.
    expect(lost("Run `a_b` first.\n", String.raw`Run it first.

[the guide](a\_b.md)
`)).toEqual([]);
    expect(lost("Run `a_b` first.\n", String.raw`Run it first.

[the guide](a\_c.md)
`)).toEqual(["a_b"]);
  });

  test("a code span written whole in the file as written is held, though only the file as written holds it", () => {
    // The attribute is markup, so no reading shows it, and its backslash is read as an escape once escapes are read.
    expect(lost(String.raw`Run ${"`a\\*b`"} first.` + "\n", String.raw`Run it first.

<a title="a\*b">x</a>
`)).toEqual([]);
    expect(lost(String.raw`Run ${"`a\\*b`"} first.` + "\n", String.raw`Run it first.

<a title="a\*c">x</a>
`)).toEqual([String.raw`a\*b`]);
  });

  test("a new version that leaves markup open across the end of a block holds every value, code span and number alike", () => {
    // In a tight list a browser reads the tag the HTML block leaves open on into the next line, so a reader sees 42.
    const leftOpen = "Something else.\n\n- <pre></pre>4<b\n  c=\"x <i>2</i>\n";
    expect(lost("The total is 42 units. Run `42` first.\n", leftOpen)).toEqual([]);
    // Neither value stands anywhere in this version, and with doubt it is not listed either.
    expect(lost("The total is 17 units. Run `make all` first.\n", leftOpen)).toEqual([]);
    // Control: the same version with its tag closed is not in doubt, so values it does not hold are listed.
    const closed = "Something else.\n\n- <pre></pre>4<b>\n  c=\"x <i>3</i>\n";
    expect(lost("The total is 42 units. Run `42` first.\n", closed)).toEqual(["42", "42"]);
  });

  test("a comparison that looks for a value in a new version in doubt says it lists none as not found, in print and in the report", () => {
    const before = "Run `make all` first.\n";
    // The tag the HTML block leaves open runs across the blank line, so the version is in doubt, though `make all` is cut.
    const leftOpen = "Run it first.\n\n<div>a<b\n\nc\n";
    const comparison = compareVersions(before, leftOpen, null);
    expect([comparison.values.length, comparison.weighed, comparison.valuesInDoubt]).toEqual([0, true, true]);
    expect(formatComparison(comparison, PATHS).split("\n").slice(-3)).toEqual([...TAIL, IN_DOUBT]);
    expect(comparisonReport(comparison, PATHS).valuesInDoubt).toBe(true);
    // Control: with the tag closed the version is not in doubt, so the value is listed and no such line is printed.
    const closed = compareVersions(before, "Run it first.\n\n<div>a<b>\n\nc\n", null);
    expect([values(closed), closed.valuesInDoubt]).toEqual([[["code", "make all"]], false]);
    expect(formatComparison(closed, PATHS).split("\n").slice(-2)).toEqual(TAIL);
    expect(comparisonReport(closed, PATHS).valuesInDoubt).toBe(false);
    // A version in doubt with no value to look for says nothing of doubt, because no value went untraced.
    const noValue = compareVersions("Run the tests first.\n", leftOpen, null);
    expect([noValue.valuesInDoubt, formatComparison(noValue, PATHS).split("\n").at(-1)]).toEqual([false, TAIL[1]]);
  });

  test("in a new version in doubt, a value read with a new table is still looked for in the table, and one not there counts as elsewhere", () => {
    const before = "The Basic plan costs 5 pounds per month and includes 10 GB of storage and `sync` now.\n";
    const table = "| Plan | Cost per month | Storage | Tool |\n|---|---|---|---|\n| Basic plan | 5 pounds | 10 GB of storage | none |\n";
    const leftOpen = compareVersions(before, `${table}\n<div>a<b\n\nc\n`, null);
    expect([leftOpen.tables.map(read => [read.inTable, read.elsewhere, read.notFound]), leftOpen.values.length, leftOpen.valuesInDoubt]).toEqual([[[2, 1, 0]], 0, true]);
    // Control: with the tag closed, the code span the table lacks is not found, and is listed.
    const closed = compareVersions(before, `${table}\n<div>a<b>\n\nc\n`, null);
    expect([closed.tables.map(read => [read.inTable, read.elsewhere, read.notFound]), values(closed), closed.valuesInDoubt]).toEqual([[[2, 0, 1]], [["code", "sync"]], false]);
  });

  test("a code span in a table cell keeps an escaped pipe as the cell shows it", () => {
    expect(lost("| Command |\n|---|\n| Run `a \\| b` now |\n", "| Command |\n|---|\n| Run it |\n")).toEqual(["a | b"]);
    expect(lost("| Command |\n|---|\n| Run `a \\| b` now |\n", "Use a | b instead.\n")).toEqual([]);
    expect(lost("Set `a|b` now.\n", "| Command | Use |\n|---|---|\n| `a\\|b` | yes |\n")).toEqual([]);
  });

  test("markup is read as HTML reads it, so an angle bracket in a quoted value or a comment splits no number, and hidden content joins it", () => {
    const before = "The total is 42 units.\n";
    // Each splits 42 with markup that holds an angle bracket, written or as a reference, or with content a browser hides.
    for (const markup of ["<span title=\">\">", "<span title=\"&gt;\">", "<span title=\"<\">", "<!-- > -->", "<script>x</script>", "<style>a>b</style>"]) {
      expect(lost(before, `Something else.\n\n<pre>4${markup}2</pre>\n`), markup).toEqual([]);
      // Control: the number itself changed beside the same markup.
      expect(lost(before, `Something else.\n\n<pre>4${markup}3</pre>\n`), `${markup}, changed`).toEqual(["42"]);
    }
    // HTML text is searched for the number as written, not for its other forms; in prose the units hold them.
    expect(lost("The total is 2,500 units.\n", "Something else.\n\n<pre>2<b>500</b></pre>\n")).toEqual(["2,500"]);
    expect(lost("The total is 2,500 units.\n", "Something else.\n\n<pre>2&#53;00</pre>\n")).toEqual(["2,500"]);
    expect(lost("The total is 2,500 units.\n", "Something else, 2<b>500</b> in all.\n")).toEqual([]);
  });

  test("a value in a code block, a heading, a slot or a kept unit is not checked", () => {
    expect(lost("```\nport 8080\n```\n", "```\nport 9090\n```\n")).toEqual([]);
    expect(lost("## Step 4\n\nText.\n", "## Step five\n\nText.\n")).toEqual([]);
    expect(lost("[Author needed: 3 items]\n", "Text.\n")).toEqual([]);
    expect(lost("Keep 5 bar.\n", "Keep 5 bar.\n\nNothing else.\n")).toEqual([]);
  });

  test("a value counts as found however many times it stood", () => {
    expect(lost("Keep 5 bar now. Hold 5 bar later.\n", "Keep 5 bar now.\n")).toEqual([]);
  });

  test("a value not found is listed once for each unit it stands in, however often it stands there", () => {
    expect(lost("It was right on 14 of 14 headings with `make` and `make` again.\n", "It was right on most headings.\n")).toEqual(["14", "make"]);
    expect(lost("It was right on 14 of 14 headings.\n\nIt was wrong on 14 lines.\n", "It was right on most headings.\n")).toEqual(["14", "14"]);
    // The same text as a number and as a code span is two values.
    expect(lost("Set `14` on 14 of them.\n", "Set it on all of them.\n")).toEqual(["14", "14"]);
  });

  test("figures that read as the same value are one value for their unit", () => {
    expect(lost("The threshold is 5 or 5.0 today.\n", "The threshold is absent today.\n")).toEqual(["5"]);
    expect(lost("The threshold is 5 or 05 today.\n", "The threshold is absent today.\n")).toEqual(["5"]);
    // Control: two values are two.
    expect(lost("The threshold is 5 or 6.0 today.\n", "The threshold is absent today.\n")).toEqual(["5", "6.0"]);
  });

  test("a figure is read from its first digit, and number words are read up to the billions", () => {
    expect(lost("Apply .5 litres now.\n", "Apply 0.5 litres today.\n")).toEqual([]);
    expect(lost("Apply .5 litres now.\n", "Apply half a litre today.\n")).toEqual(["5"]);
    expect(lost("Pay 1000000000 pounds now.\n", "Pay one billion pounds today.\n")).toEqual([]);
    expect(lost("Pay 1000000000000 pounds now.\n", "Pay one trillion pounds today.\n")).toEqual(["1000000000000"]);
  });

  test("a value in the new version's front matter, a link destination or an HTML block is found", () => {
    expect(lost("Read issue 22 today.\n", "---\nissue: 22\n---\n\nRead the issue today.\n")).toEqual([]);
    expect(lost("Read issue 22 today.\n", "Read [the issue](https://example.org/22) today.\n")).toEqual([]);
    expect(lost("Run `make all` today.\n", "<pre>\nmake all\n</pre>\n\nRun it today.\n")).toEqual([]);
  });

  test("a code span holding no letter or digit is not checked", () => {
    expect(lost("Pass `--` before the name.\n", "Pass nothing before the name.\n")).toEqual([]);
  });

  test("outside every unit, a number is held by its value too: in other figures, in words or by its runs", () => {
    // Front matter and an HTML block hold no unit, so only the whole file can hold these.
    const held: Array<[string, string]> = [["1,000", "---\ndays: 1000\n---"], ["5", "---\ndays: five\n---"], ["10.30", "<pre>\nopen 10:30\n</pre>"]];
    for (const [number, place] of held) {
      const after = place.startsWith("---") ? `${place}\n\nIt takes long today.\n` : `It takes long today.\n\n${place}\n`;
      expect(lost(`It takes ${number} days now.\n`, after), place).toEqual([]);
    }
    // Control: another value there is not the same number.
    expect(lost("It takes 1,000 days now.\n", "---\ndays: 2000\n---\n\nIt takes long today.\n")).toEqual(["1,000"]);
  });

  test("a figure grouped by spaces is held where each of its groups stands as a number, because the space may part two numbers", () => {
    expect(lost("Score 3 500 now.\n", "Score 3 then 500 today.\n")).toEqual([]);
    expect(lost("Score 3 500 now.\n", "Score 3500 today.\n")).toEqual([]);
    // Control: one group gone.
    expect(lost("Score 3 500 now.\n", "Score 3 then 600 today.\n")).toEqual(["3 500"]);
  });

  test("a reworded unit whose values all survive lists no value", () => {
    const comparison = compareVersions("Keep it below 5 bar with `valve-a` shut.\n", "Keep it under 5 bar, with `valve-a` shut.\n", null);
    expect([comparison.rewritten.length, comparison.values.length]).toEqual([1, 0]);
  });

  test("the JSON report lists each value with its lines, kind and text", () => {
    const report = comparisonReport(compareVersions("Keep it below 5 bar.\n\nRun `npm test` first.\n", "Keep it below the limit.\n", null), PATHS);
    expect(report.values).toEqual([
      { before: 1, after: 1, kind: "number", value: "5", excerpt: "Keep it below 5 bar." },
      { before: 3, after: null, kind: "code", value: "npm test", excerpt: "Run npm test first." },
    ]);
  });
});

describe("number words and figures", () => {
  test("a run of English number words gives its value, and each word gives its own", () => {
    expect([...numberWords("It took twenty-five days, then one hundred and five, then a third.")].sort()).toEqual(["1", "100", "105", "20", "25", "3", "5"]);
    expect([...numberWords("Two thousand and ten people; the second.")].sort()).toEqual(["10", "1000", "2", "2000", "2010"]);
    expect([...numberWords("No numbers here.")]).toEqual([]);
    expect([...numberWords("Due in Sep, or by May, or in SEPTEMBER, but not in a separate month.")].sort()).toEqual(["5", "9"]);
    expect([...numberWords("It may close in march or sept, said the separate note.")]).toEqual([]);
  });

  test("a figure is read with either mark as the decimal point where the other groups digits in threes", () => {
    expect(figureValues("From 1,000.5 to 1.000,5 and 0.7.0 then 1 000 000.", []).map(value => [value.text, [...value.readings].sort()])).toEqual([
      ["1,000.5", ["1000.5"]], ["1.000,5", ["1000.5"]], ["0.7.0", ["0.7.0"]], ["1 000 000", ["1000000"]],
    ]);
  });

  test("a value is found in figures, in words or as text the new version holds", () => {
    const after = foundIn(["It takes five days.", "Use `make all` now."], "", meter());
    expect(after.number(figureValues("5", [])[0]?.readings ?? new Set())).toBe(true);
    expect(after.number(new Set(["6"]))).toBe(false);
    expect(after.code("make all")).toBe(true);
    expect(after.code("make clean")).toBe(false);
  });
});

describe("a unit turned into a new table", () => {
  test("Part 5's own plans example prints once, as restructured or rewritten, with every value traced into the table", () => {
    const comparison = compareVersions(PLANS_BEFORE, PLANS_AFTER, null);
    expect(comparison.tables.map(table => [table.sources.map(unit => unit.line), table.cells.length, table.inTable, table.elsewhere, table.notFound])).toEqual([[[1], 20, 6, 0, 0]]);
    expect(printed(PLANS_BEFORE, PLANS_AFTER).slice(3)).toEqual([
      "| added | | 1 | Not in the original or the author's wording. Confirm its source: \"Choose a plan based on storage and support needs:\" |",
      "| restructured or rewritten | 1 | 3 | A unit of the original shares at least half of its different words with a new table of 20 units, which are not listed one by one. "
        + "Confirm that nothing was cut or reworded. Its numbers and code spans: 6 in the table, 0 elsewhere in the new version, 0 not found: "
        + "\"The Basic plan costs £5 per month and includes 10 GB of stor...\" |",
      "", counts({ tables: 1, added: 1 }),
      ...TAIL,
    ]);
  });

  test("a unit is read with a table only with at least half, and at least two, of its different words there", () => {
    // A quarter of the unit's twelve different words is in the table, and every word of the table is from the unit.
    expect(compareVersions("The Basic plan costs £5 per month for every user in the team.\n", "| Plan | Basic | £5 |\n|---|---|---|\n", null).tables).toEqual([]);
    expect(compareVersions("The Basic plan costs £5 now.\n", "| Plan | Basic | £5 |\n|---|---|---|\n", null).tables.map(table => table.sources.length)).toEqual([1]);
    // One word is too few, even when it is all the unit holds.
    expect(compareVersions("Done.\n", "| Done | Done |\n|---|---|\n", null).tables).toEqual([]);
    expect(compareVersions("Done twice.\n", "| Done | twice |\n|---|---|\n", null).tables.map(table => table.sources.length)).toEqual([1]);
  });

  test("a table of one unit is not a new table, however many of a unit's words it holds", () => {
    expect(compareVersions("Basic plan now.\n", "| plan plan plan basic basic |\n|---|\n", null).tables).toEqual([]);
    expect(compareVersions("Basic plan now.\n", "| plan plan plan basic basic | x |\n|---|---|\n", null).tables.map(table => table.cells.length)).toEqual([2]);
  });

  test("two units turned into one new table print one row, which says each shares at least half of its words with it", () => {
    const lines = printed("The Basic plan costs £5 per month.\n\nThe Pro plan costs £15 per month.\n", "| Plan | Price per month |\n|---|---|\n| Basic | £5 |\n| Pro | £15 |\n");
    expect(lines.slice(3)).toEqual([
      "| restructured or rewritten | 1 | 1 | 2 units of the original each share at least half of their different words with a new table of 6 units, which are not listed one by one. "
        + "Confirm that nothing was cut or reworded. Their numbers and code spans: 2 in the table, 0 elsewhere in the new version, 0 not found: \"The Basic plan costs £5 per month.\" |",
      "", counts({ tables: 2 }),
      ...TAIL,
    ]);
  });

  test("a value of the unit outside the table is counted as elsewhere, and one found nowhere is a value row", () => {
    const after = PLANS_AFTER.replace("| £40 |", "| £45 |").replace("Choose a plan", "Choose one of 40 plans");
    const comparison = compareVersions(PLANS_BEFORE.replace("1 TB", "1 TB for 7 users"), after, null);
    expect(comparison.tables.map(table => [table.inTable, table.elsewhere, table.notFound])).toEqual([[5, 1, 1]]);
    expect(values(comparison)).toEqual([["number", "7"]]);
    expect(comparison.values[0]?.after).toBe(3);
    // Two numbers elsewhere and one nowhere, so the two counts cannot be swapped unseen.
    const moreAfter = after.replace("| £15 |", "| £16 |").replace("40 plans", "40 plans, from 15 offers,");
    expect(compareVersions(PLANS_BEFORE.replace("1 TB", "1 TB for 7 users"), moreAfter, null).tables.map(table => [table.inTable, table.elsewhere, table.notFound])).toEqual([[4, 2, 1]]);
  });

  test("a table that keeps a unit of the original, or holds one unit, is not read with a unit", () => {
    const keeps = compareVersions(`${PLANS_BEFORE}\n| Basic |\n|---|\n`, `${PLANS_AFTER.replace("| Plan |", "| Basic |")}`, null);
    expect([keeps.tables.length, keeps.dropped.length]).toEqual([0, 1]);
    const one = compareVersions("Close the valve now and then.\n", "| Close the valve today |\n|---|\n", null);
    expect(one.tables).toEqual([]);
  });

  test("a unit with less than half its different words in the table, or a table with less than half its words from the units, is not read so", () => {
    const few = compareVersions("The Basic plan costs a modest sum each month for small teams who work alone.\n", "| Plan | Price |\n|---|---|\n| Basic | £5 |\n", null);
    expect([few.tables.length, few.dropped.length]).toEqual([0, 1]);
    const wide = compareVersions("The Basic plan costs £5.\n", "| Plan | Price | Owner | Region | Renewal |\n|---|---|---|---|---|\n| Basic | £5 | Ann | North | May |\n", null);
    expect([wide.tables.length, wide.dropped.length]).toEqual([0, 1]);
    const control = compareVersions("The Basic plan costs £5.\n", "| Plan | Price |\n|---|---|\n| Basic | £5 |\n", null);
    expect([control.tables.length, control.dropped.length]).toEqual([1, 0]);
  });

  test("the JSON report lists each table read with units of the original", () => {
    const report = comparisonReport(compareVersions(PLANS_BEFORE, PLANS_AFTER, null), PATHS);
    expect(report.tables).toEqual([{ before: [1], after: 3, units: 20, excerpt: "The Basic plan costs £5 per month and includes 10 GB of stor", values: { inTable: 6, elsewhere: 0, notFound: 0 } }]);
  });
});

describe("weighing has a limit", () => {
  test("past the limit nothing pairs, no table is read and no value is listed, and the comparison says so", () => {
    const before = "Close the valve 5 times.\n\n".repeat(2_500);
    const after = "Close the valve now please.\n\n".repeat(2_500);
    const comparison = compareVersions(before, after, null);
    expect([comparison.weighed, comparison.rewritten.length, comparison.values.length, comparison.dropped.length, comparison.added.length]).toEqual([false, 0, 0, 2_500, 2_500]);
    expect(formatComparison(comparison, PATHS).split("\n").slice(-3)).toEqual([counts({ dropped: 2_500, added: 2_500 }), TAIL[0] ?? "", NOT_WEIGHED]);
    expect(comparisonReport(comparison, PATHS).weighed).toBe(false);
    const under = compareVersions("Close the valve 5 times.\n\n".repeat(1_000), "Close the valve now please.\n\n".repeat(1_000), null);
    expect([under.weighed, under.rewritten.length]).toEqual([true, 1_000]);
  });

  test("a lookup that passes the limit answers null, and a comparison whose value search does so weighs nothing", () => {
    expect(foundIn(["A line holding w and x and more words."], "", meter(5)).code("w-x")).toBeNull();
    const runs = foundIn(["Open at 10:30."], "", meter(0));
    expect(runs.runs(["10", "30"])).toBeNull();
    const figure = figureValues("10.30", [])[0];
    expect(figure === undefined ? "no figure" : figureFound(figure, runs)).toBeNull();
    // Ten code spans whose words stand in every one of 2,000 long lines, and whose text stands in none.
    const codes = ["w-x", "x-w", "w.x", "x.w", "w/x", "x/w", "w:x", "x:w", "w+x", "x+w"];
    const before = codes.map(code => `Run \`${code}\` now.`).join("\n\n");
    const line = `Then ${"w and x and y and z, ".repeat(48)}end.`;
    const comparison = compareVersions(`${before}\n`, `${Array.from({ length: 2_000 }, () => line).join("\n\n")}\n`, null);
    expect([comparison.weighed, comparison.values.length, comparison.dropped.length]).toEqual([false, 0, 10]);
    const fewer = compareVersions(`${before}\n`, `${Array.from({ length: 20 }, () => line).join("\n\n")}\n`, null);
    expect([fewer.weighed, fewer.values.length]).toEqual([true, 10]);
  });

  test("two versions of 100,000 units each, alike but for one reworded unit, are weighed, and the reworded unit pairs", () => {
    const keys = Array.from({ length: 100_000 }, (unused, index) => `Sentence ${index} says the valve shuts before the pump starts.`);
    const same = compareUnits(sentencesOf(keys), sentencesOf(keys), [], keys.join("\n\n"));
    expect([same.weighed, same.kept.length, same.rewritten.length, same.values.length]).toEqual([true, 100_000, 0, 0]);
    const changed = [...keys];
    changed[500] = "Sentence 500 says the valve shuts before the pump starts again.";
    const one = compareUnits(sentencesOf(keys), sentencesOf(changed), [], changed.join("\n\n"));
    expect([one.weighed, one.kept.length, one.rewritten.length, one.values.length, one.dropped.length, one.added.length]).toEqual([true, 99_999, 1, 0, 0, 0]);
  });

  test("pairing 100,000 reworded units takes steps in proportion to their words", () => {
    const before = Array.from({ length: 100_000 }, (unused, index) => ({ kind: "sentence" as const, line: index + 1, key: `Step ${index} now.`, block: index }));
    const after = Array.from({ length: 100_000 }, (unused, index) => ({ kind: "sentence" as const, line: index + 1, key: `Step ${99_999 - index} today.`, block: index }));
    const counted = meter(Number.POSITIVE_INFINITY);
    const pairs = pairReworded(before, after, counted);
    expect(pairs?.length).toBe(100_000);
    // Each unit holds 3 words. Building, indexing, probing and checking each read every word a fixed number of times.
    expect(counted.spent).toBeLessThan(40 * 600_000);
  });

  test("a unit's code spans are set aside from its figures in one pass, so 64,000 of them take well under a second", () => {
    const text = `Run ${"abc ".repeat(64_000)}now.`;
    const spans = Array.from({ length: 64_000 }, (unused, index) => ({ start: 4 + 4 * index, end: 7 + 4 * index }));
    const started = performance.now();
    const read = figureValues(text, spans);
    const elapsed = performance.now() - started;
    // Copying the whole unit once for each span took more than two seconds here; one pass takes a few milliseconds.
    expect([read.length, elapsed < 500]).toEqual([0, true]);
  });

  test("a paragraph of 32,000 code spans is compared, and its one code value traced", () => {
    const comparison = compareVersions(`Run ${"`abc` ".repeat(32_000)}now.\n`, "", null);
    expect([comparison.weighed, comparison.values.map(value => value.value)]).toEqual([true, ["abc"]]);
  });

  test("the steps of pairing grow in proportion to the units, not with their square", () => {
    // Twice the units in the square of their number would take four times the steps.
    expect(spentFor(40_000) / spentFor(20_000)).toBeLessThan(2.5);
  });
});

describe("on random documents", () => {
  test("every unit is read once, each pair shares half the longer one's words, and a value is listed only when the new version holds it nowhere", () => {
    const random = seeded(24495);
    const subjects = ["valve", "pump", "seal", "gauge"];
    const verbs = ["Close", "Open", "Check", "Fit"];
    const tails = ["now", "today", "with care", "at once", "before noon"];
    const numbers = ["5", "12", "1,000", "2.5", "50%"];
    const spans = ["`npm test`", "`make all`", "`x=1`"];
    for (let trial = 0; trial < 400; trial++) {
      const count = 2 + Math.floor(random() * 5);
      const sentences = Array.from({ length: count }, () => {
        const value = random() < 0.5 ? ` ${pick(numbers, random)} times` : "";
        const span = random() < 0.3 ? ` with ${pick(spans, random)}` : "";
        const label = random() < 0.2 ? "**Note:** " : "";
        return `${label}${pick(verbs, random)} the ${pick(subjects, random)}${value}${span} ${pick(tails, random)}.`;
      });
      const changed = sentences.map(sentence => {
        const roll = random();
        if (roll < 0.3) return sentence;
        if (roll < 0.5) return sentence.replace(/ (now|today|with care|at once|before noon)\.$/, ` ${pick(tails, random)}.`);
        if (roll < 0.65) return sentence.replace(/ \d[\d.,%]*/, ` ${pick(numbers, random)}`);
        if (roll < 0.75) return sentence.replace(/`[^`]*`/, pick(spans, random));
        if (roll < 0.85) return sentence.startsWith("**Note:** ") ? sentence.slice(10) : `**Purpose:** ${sentence}`;
        return random() < 0.5 ? sentence : `${pick(verbs, random)} it.`;
      });
      const doubled = random() < 0.3 ? [...changed, changed[0] ?? ""] : changed;
      const asList = random() < 0.4;
      const asTable = !asList && random() < 0.2;
      const after = asTable ? `| Step |\n|---|\n${doubled.map(sentence => `| ${sentence} |`).join("\n")}\n` : `${doubled.map(sentence => (asList ? `- ${sentence}` : sentence)).join("\n\n")}\n`;
      const before = `${sentences.join("\n\n")}\n`;
      const comparison = compareVersions(before, after, null);
      const label = `${before} -> ${after}`;
      const read = [...comparison.kept.map(pair => pair.before), ...comparison.rewritten.map(pair => pair.before), ...comparison.tables.flatMap(table => table.sources), ...comparison.dropped];
      expect(read.length, label).toBe(comparison.before.length);
      expect(new Set(read).size, label).toBe(comparison.before.length);
      for (const pair of comparison.rewritten) {
        expect(pair.shared * 2 >= pair.longer && pair.shared >= 2, label).toBe(true);
      }
      // A value listed is not in the new version as a whole figure, or as code standing apart from other words.
      const plainAfter = `${comparison.after.map(unit => unit.key).join(" ")} ${after}`;
      const figures = new Set(plainAfter.match(/\d+(?:[.,]\d+)*/g) ?? []);
      for (const value of comparison.values) {
        const apart = new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}])${value.value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\p{L}\p{M}\p{N}])`, "u").test(plainAfter);
        expect(value.kind === "number" ? figures.has(value.value) : apart, `${label}: ${value.value}`).toBe(false);
      }
    }
  });

  test("the pairs are those weighing every unit against every other gives, every value the new version cannot hold is listed, and no value it holds is", () => {
    const random = seeded(5_2026);
    const subjects = ["valve", "pump", "seal", "gauge"];
    const verbs = ["Close", "Open", "Check", "Fit"];
    const tails = ["now", "today", "with care", "at once", "before noon"];
    const numbers = ["5", "12", "1,000", "2.5", "50%", "10.30", "09"];
    // Each number written another way that holds the same value, by its runs of digits or by a month's name too.
    const sameValue: Readonly<Record<string, readonly string[]>> = {
      "5": ["five", "05"], "12": ["twelve", "Dec"], "1,000": ["1000", "one thousand", "1 000"], "2.5": ["2,5", "2 - 5"], "50%": ["50 per cent", "fifty per cent"], "10.30": ["10:30", "10, 30"], "09": ["September", "9"],
    };
    // A code span with a full stop splits its sentence, and one with two spaces is read with one.
    const spans = ["npm test", "make all", "x=1", "a. b", "echo  foo"];
    // Character references, one of them a character the comparison once used as a mark of its own.
    const references = ["&#57344;x&#57345; ", "&amp; ", "&#xE001; "];
    // Each of the after file's places, other than a unit of prose, that a value can stand in.
    const places: ReadonlyArray<(value: string) => string> = [
      value => `![See ${value} here](x.png)`, value => `[${value}](guide.md)`, value => `[the guide](<${value}.md>)`, value => `## ${value}`,
      value => `<div>\n${value}\n</div>`, value => `<pre>\n<b>${value.slice(0, 1)}</b>${value.slice(1)}\n</pre>`,
      value => `<div>\n${[...value].map(character => `&#${character.codePointAt(0)};`).join("")}\n</div>`,
      // Markup a reader does not see, which a tag read only to its next `>` would end early or leave in.
      value => `<pre>${value.slice(0, 1)}<span title=">">${value.slice(1)}</span></pre>`,
      value => `<pre>${value.slice(0, 1)}<!-- > -->${value.slice(1)}</pre>`,
      value => `<pre>${value.slice(0, 1)}<script>x</script>${value.slice(1)}</pre>`,
    ];
    // The places from here on show the value whole to a reader only once their markup is read as HTML reads it.
    const firstMarkupPlace = places.length - 3;
    const figures = numbers.map(number => number.replace("%", ""));
    let paired = 0;
    let listed = 0;
    let tablesRead = 0;
    let cleared = 0;
    let traced = 0;
    // What each axis of the generator gives the comparison to read, counted from what it read.
    let tailsChanged = 0;
    let itemPairs = 0;
    let cellPairs = 0;
    let copiesPaired = 0;
    let labelled = 0;
    let markupCleared = 0;
    for (let trial = 0; trial < 600; trial++) {
      const count = 2 + Math.floor(random() * 6);
      const drawn = Array.from({ length: count }, () => {
        const value = random() < 0.5 ? ` ${pick(numbers, random)} times` : "";
        const span = random() < 0.3 ? ` with \`${pick(spans, random)}\`` : "";
        const label = random() < 0.2 ? "**Note:** " : "";
        const reference = random() < 0.15 ? pick(references, random) : "";
        return `${label}${reference}${pick(verbs, random)} the ${pick(subjects, random)}${value}${span} ${pick(tails, random)}.`;
      });
      const sentences = random() < 0.25 ? [...drawn, drawn[0] ?? ""] : drawn;
      const moved: string[] = [];
      const changed = sentences.map(sentence => {
        const roll = random();
        if (roll < 0.25) return sentence;
        if (roll < 0.4) return sentence.replace(/ (now|today|with care|at once|before noon)\.$/, ` ${pick(tails, random)}.`);
        if (roll < 0.5) return sentence.replace(/ \d[\d.,%]*/, ` ${pick(numbers, random)}`);
        if (roll < 0.6) return sentence.replace(/ (\d[\d.,%]*)/, (whole, figure: string) => ` ${pick(sameValue[figure] ?? [figure], random)}`);
        if (roll < 0.67) return sentence.replace(/`[^`]*`/, `\`${pick(spans, random)}\``);
        if (roll < 0.74) {
          return sentence.replace(/ with `([^`]*)`/, (whole, code: string) => {
            moved.push(code);
            return "";
          });
        }
        if (roll < 0.84) return sentence.startsWith("**Note:** ") ? sentence.slice(10) : `**Purpose:** ${sentence}`;
        return random() < 0.5 ? sentence : `${pick(verbs, random)} it.`;
      });
      const doubled = random() < 0.3 ? [...changed, changed[0] ?? ""] : changed;
      // One sentence with its words split across the cells of a new table, as Part 5's plans example splits one.
      const split = doubled.length > 1 && random() < 0.35 ? Math.floor(random() * doubled.length) : -1;
      const rest = doubled.filter((unused, index) => index !== split);
      const asList = random() < 0.35;
      const asTable = !asList && random() < 0.25;
      const heading = random() < 0.3 ? `## ${pick(verbs, random)} the ${pick(subjects, random)}\n\n` : "";
      const body = asTable ? `| Step |\n|---|\n${rest.map(sentence => `| ${sentence} |`).join("\n")}\n` : `${rest.map(sentence => (asList ? `- ${sentence}` : sentence)).join("\n\n")}\n`;
      const splitTable = split === -1 ? "" : `\n${splitIntoTable(doubled[split] ?? "")}`;
      const block = moved.length > 0 ? `\n\`\`\`\n${moved.join("\n")}\n\`\`\`\n` : "";
      const ends = random() < 0.25 ? "\r\n" : "\n";
      const before = `${random() < 0.3 ? `## ${pick(verbs, random)} the ${pick(subjects, random)}\n\n` : ""}${sentences.join("\n\n")}\n`.replaceAll("\n", ends);
      // A value of the original, put again in a place of the new version that is not a unit of prose.
      const valuesBefore = sentences.flatMap(sentence => [
        ...[...sentence.matchAll(/`([^`]*)`/g)].map(match => singleSpace(match[1] ?? "")),
        ...(sentence.replace(/`[^`]*`/g, " ").match(/\d[\d.,]*/g) ?? []),
      ]);
      const placed = valuesBefore.length > 0 && random() < 0.7 ? pick(valuesBefore, random) : null;
      // Half the values placed go to a markup place, so that axis is read often enough to count.
      const place = placed === null ? -1 : random() < 0.5 ? firstMarkupPlace + Math.floor(random() * 3) : Math.floor(random() * firstMarkupPlace);
      const afterBody = `${heading}${body}${splitTable}${block}`;
      const after = `${afterBody}${placed === null ? "" : `\n${(places[place] ?? String)(placed)}\n`}`.replaceAll("\n", ends);
      const comparison = compareVersions(before, after, null);
      const label = JSON.stringify([before, after]);
      // A value is listed only when its text, white space made single, stands nowhere in the new file, and only as the original wrote it.
      const oracle = oracleTexts(after, comparison.after);
      // A reader sees the value whole in a markup place, so the oracle holds it as written.
      if (placed !== null && place >= firstMarkupPlace) oracle.push(singleSpace(placed));
      for (const value of comparison.values) {
        expect(oracle.some(text => text.includes(singleSpace(value.value))), `${label}: ${value.value} stands in the new version`).toBe(false);
        expect((value.kind === "code" ? spans.map(singleSpace) : figures).includes(value.value), `${label}: ${value.value} is not a value the original wrote`).toBe(true);
      }
      if (placed !== null && compareVersions(before, afterBody.replaceAll("\n", ends), null).values.some(value => value.value === placed)) {
        expect(comparison.values.some(value => value.value === placed), `${label}: ${placed}`).toBe(false);
        cleared++;
        // Counted only where a tag read to its next `>` could not hold the value, so plain markup in these places counts nothing.
        if (place >= firstMarkupPlace && cannotHold(oracleTexts(after, comparison.after), placed, spans.map(singleSpace).includes(placed))) markupCleared++;
      }
      if (/&[#a-z]/.test(before) && comparison.values.some(value => value.kind === "code")) traced++;
      // Every unit of either version not kept, as the comparison held them before it paired any.
      const left = inOrderOf([...comparison.dropped, ...comparison.rewritten.map(pair => pair.before), ...comparison.tables.flatMap(table => table.sources)], comparison.before);
      const over = inOrderOf([...comparison.added, ...comparison.rewritten.map(pair => pair.after), ...comparison.tables.flatMap(table => table.cells)], comparison.after);
      const made = comparison.rewritten.map(pair => [pair.before.line, pair.before.key, pair.after.line, pair.after.key]);
      expect(made, label).toEqual(pairsByHand(left, over).map(([one, other]) => [one.line, one.key, other.line, other.key]));
      paired += made.length;
      tablesRead += comparison.tables.length;
      const beforeKeys = comparison.before.map(unit => unit.key);
      const afterKeys = comparison.after.map(unit => unit.key);
      for (const pair of comparison.rewritten) {
        if (pair.before.key.split(" ").at(-1) !== pair.after.key.split(" ").at(-1)) tailsChanged++;
        if (pair.after.kind === "item") itemPairs++;
        if (pair.after.kind === "cell") cellPairs++;
        if (beforeKeys.filter(key => key === pair.before.key).length > 1 || afterKeys.filter(key => key === pair.after.key).length > 1) copiesPaired++;
        if (pair.before.label !== undefined || pair.after.label !== undefined) labelled++;
      }
      // Each value of a unit not kept that nothing in the new version could be read as must be listed.
      const listedHere = new Set(comparison.values.map(value => `${value.unit.line} ${value.unit.key} ${value.value}`));
      for (const unit of [...comparison.dropped.filter(isProse), ...comparison.rewritten.map(pair => pair.before), ...comparison.tables.flatMap(table => table.sources)]) {
        for (const value of [...spans.filter(code => unit.key.includes(code)), ...figuresOutside(unit.key, spans)]) {
          if (cannotHold(oracle, value, spans.includes(value))) {
            expect(listedHere.has(`${unit.line} ${unit.key} ${value}`), `${label}: ${value}`).toBe(true);
            listed++;
          }
        }
      }
    }
    // The run must exercise every check, and every axis of the generator, or it tests nothing.
    expect(paired).toBeGreaterThan(300);
    expect(listed).toBeGreaterThan(100);
    expect(tablesRead).toBeGreaterThan(10);
    expect(cleared).toBeGreaterThan(30);
    expect(traced).toBeGreaterThan(10);
    expect(tailsChanged).toBeGreaterThan(200);
    expect(Math.min(itemPairs, cellPairs)).toBeGreaterThan(80);
    expect(copiesPaired).toBeGreaterThan(50);
    expect(labelled).toBeGreaterThan(60);
    expect(markupCleared).toBeGreaterThan(5);
  });
});

/** A sentence's words two to a cell, as the header row of a new table. */
function splitIntoTable(sentence: string): string {
  const words = sentence.replace(/\.$/, "").split(" ");
  const cells = Array.from({ length: Math.ceil(words.length / 2) }, (unused, index) => words.slice(2 * index, 2 * index + 2).join(" "));
  return `| ${cells.join(" | ")} |\n|${cells.map(() => "---").join("|")}|\n`;
}

/** Whether a unit can be paired or hold a value looked for, for the random documents here, which hold no slot. */
function isProse(unit: Unit): boolean {
  return unit.kind === "sentence" || unit.kind === "item" || unit.kind === "cell" || unit.kind === "alternative";
}

/** The units given, in the order they stand among all the units of their version. */
function inOrderOf(units: readonly Unit[], all: readonly Unit[]): Unit[] {
  return all.filter(unit => units.includes(unit));
}

/** Each unit that `isProse` accepts, with where it stands among the units given. */
function proseAt(units: readonly Unit[]): Array<[Unit, number]> {
  return units.flatMap((unit, position): Array<[Unit, number]> => (isProse(unit) ? [[unit, position]] : []));
}

/** A unit's words after its label, as the pairing counts them. */
function wordsAfterLabel(unit: Unit): string[] {
  return wordsOf(unit.label === undefined ? unit.key : unit.key.slice(unit.label.length + 1));
}

/** How many words two lists share, each counted as often as it stands in both. */
function sharedWords(first: readonly string[], second: readonly string[]): number {
  const left = new Map<string, number>();
  for (const word of first) {
    left.set(word, (left.get(word) ?? 0) + 1);
  }
  let shared = 0;
  for (const word of second) {
    const held = left.get(word) ?? 0;
    if (held > 0) {
      shared++;
      left.set(word, held - 1);
    }
  }
  return shared;
}

/**
 * The pairs `pairReworded` describes, found by weighing every unit of the
 * original left over against every unit of the new version left over.
 */
function pairsByHand(before: readonly Unit[], after: readonly Unit[]): Array<[Unit, Unit]> {
  const candidates: Array<{ one: number; other: number; shared: number; longer: number }> = [];
  for (const [unit, one] of proseAt(before)) {
    for (const [otherUnit, other] of proseAt(after)) {
      const shared = sharedWords(wordsAfterLabel(unit), wordsAfterLabel(otherUnit));
      const longer = Math.max(wordsAfterLabel(unit).length, wordsAfterLabel(otherUnit).length);
      if (shared >= 2 && 2 * shared >= longer) candidates.push({ one, other, shared, longer });
    }
  }
  candidates.sort((first, second) => second.shared / second.longer - first.shared / first.longer || second.shared - first.shared || first.one - second.one || first.other - second.other);
  const pairs: Array<[Unit, Unit]> = [];
  const taken = new Set<number>();
  const takenAfter = new Set<number>();
  for (const candidate of candidates) {
    const one = before[candidate.one];
    const other = after[candidate.other];
    if (one === undefined || other === undefined || taken.has(candidate.one) || takenAfter.has(candidate.other)) continue;
    taken.add(candidate.one);
    takenAfter.add(candidate.other);
    pairs.push([one, other]);
  }
  return pairs.sort((first, second) => before.indexOf(first[0]) - before.indexOf(second[0]));
}

/** The figures of a unit's text once the given code texts are taken out of it. */
function figuresOutside(text: string, codes: readonly string[]): string[] {
  let plain = text;
  for (const code of codes) {
    plain = plain.replaceAll(code, " ");
  }
  return plain.match(/\d+(?:[.,]\d+)*/g) ?? [];
}

/** English number words, any of which could hold a number's value. */
const NUMBER_WORD = /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundred|thousand|million|half|jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)\b/i;

/** Text with each run of white space made one space. */
function singleSpace(text: string): string {
  return text.replace(/\s+/gu, " ");
}

/**
 * The new file as the random documents here can hold a value in it: raw,
 * with its numeric character references decoded, with its tags removed too,
 * and as the units the comparison read, each with its white space made single.
 */
function oracleTexts(source: string, units: readonly Unit[]): string[] {
  const decoded = source.replace(/&#(\d+);/g, (whole, code: string) => String.fromCodePoint(Number(code)));
  return [source, decoded, decoded.replace(/<[^<>]*>/g, ""), units.map(unit => unit.key).join(" ")].map(singleSpace);
}

/**
 * Whether nothing in the new version could be read as a value: its text
 * stands nowhere in the texts `oracleTexts` gives, and for a number, no run
 * of its digits, nor all its digits joined, stands as a run of digits there,
 * and no number word does.
 */
function cannotHold(oracle: readonly string[], value: string, isCode: boolean): boolean {
  const text = oracle.join("\n");
  if (text.includes(singleSpace(value))) return false;
  if (isCode) return true;
  const runs = new Set((text.match(/\d+/g) ?? []).map(run => run.replace(/^0+(?=\d)/, "")));
  const digits = [...(value.match(/\d+/g) ?? []), value.replace(/\D/g, "")];
  return !NUMBER_WORD.test(text) && digits.every(run => !runs.has(run.replace(/^0+(?=\d)/, "")));
}

/** An original that holds one value: a number in a sentence, or a code span. */
function originalOf(value: string): string {
  return /^\d+$/.test(value) ? `The total is ${value} units.\n` : `Run \`${value}\` first.\n`;
}

/** An original whose sentence a new table reads, with a code span `a &amp; b` and the number 42 that the table does not hold. */
const TABLE_BEFORE = "The Basic plan costs 5 pounds per month and includes 10 GB of storage, `a &amp; b` and 42 users.\n";

/** A table that holds two of `TABLE_BEFORE`'s numbers, but not its code span or its 42. */
const TABLE_AFTER = "| Plan | Cost per month | Storage | Tool |\n|---|---|---|---|\n| Basic plan | 5 pounds | 10 GB of storage | none |\n";

describe("a value that stands whole in the new file as written is never listed", () => {
  test("a code span and a number that only the file as written holds, its white space made single", () => {
    // A comment hides each from every reading but the file as written, and a character reference would be decoded in the others.
    const held: ReadonlyArray<readonly [string, string]> = [
      ["a &amp; b", "Run it first.\n\n<!-- a &amp; b -->\n"],
      ["a &amp; b", "Run it first.\n\n<!-- a\n  &amp;   b -->\n"],
      ["42", "Something else.\n\n<!-- &#4242; -->\n"],
    ];
    for (const [value, after] of held) {
      expect([after, lost(originalOf(value), after)]).toEqual([after, []]);
    }
    // Controls: the same files with the value changed.
    const changed: ReadonlyArray<readonly [string, string]> = [
      ["a &amp; b", "Run it first.\n\n<!-- a &amp; c -->\n"],
      ["a &amp; b", "Run it first.\n\n<!-- a\n  &amp;   c -->\n"],
      ["42", "Something else.\n\n<!-- &#4343; -->\n"],
    ];
    for (const [value, after] of changed) {
      expect([after, lost(originalOf(value), after)]).toEqual([after, [value]]);
    }
  });

  test("wherever it stands: in a script, an attribute, a link destination, front matter, a heading or a fence", () => {
    const held: ReadonlyArray<readonly [string, string]> = [
      ["npm test", "Run it first.\n\n<script>npm test</script>\n"],
      ["npm test", "Run it first.\n\n<span title=\"npm test\">x</span>\n"],
      ["npm-test", "Run it first.\n\n[x](npm-test)\n"],
      ["42", "---\nsize: 42\n---\nSomething else.\n"],
      ["npm test", "Run it first.\n\n# npm test\n"],
      ["42", "Something else.\n\n```\n42\n```\n"],
    ];
    for (const [value, after] of held) {
      expect([after, lost(originalOf(value), after)]).toEqual([after, []]);
    }
  });

  test("in every recorded document whose text holds its value whole", () => {
    const count = { code: 0, number: 0, listed: 0 };
    for (const document of htmlTextDocuments()) {
      if (!singleSpace(document.text).includes(document.value)) continue;
      count[/^\d+$/.test(document.value) ? "number" : "code"]++;
      if (lost(originalOf(document.value), document.text).includes(document.value)) count.listed++;
    }
    expect(count).toEqual({ code: 1981, number: 432, listed: 0 });
  }, 120_000);

  test("read with a new table, it counts as elsewhere, not as not found", () => {
    const held = compareVersions(TABLE_BEFORE, `${TABLE_AFTER}\n<!-- a &amp; b &#4242; -->\n`, null);
    expect([held.tables.map(read => [read.inTable, read.elsewhere, read.notFound]), values(held)]).toEqual([[[2, 2, 0]], []]);
    // Control: with both changed, both are not found, and both are listed.
    const changed = compareVersions(TABLE_BEFORE, `${TABLE_AFTER}\n<!-- a &amp; c &#4343; -->\n`, null);
    expect([changed.tables.map(read => [read.inTable, read.elsewhere, read.notFound]), values(changed)]).toEqual([[[2, 0, 2]], [["code", "a &amp; b"], ["number", "42"]]]);
  });
});

describe("each reading of the new file also clears a row", () => {
  // Each specimen is held by one reading alone, and its control, with the value changed, is listed.
  test("the units the comparison reads, which read emphasis as its text", () => {
    expect([lost("Run `npm test` first.\n", "Run it first.\n\nnp*m* test\n"), lost("Run `npm test` first.\n", "Run it first.\n\nnp*m* tset\n")])
      .toEqual([[], ["npm test"]]);
  });

  test("the file with its character references decoded and its backslash escapes read, here in a comment that no other reading shows", () => {
    const held = [
      lost("Run `npm test` first.\n", "Run it first.\n\n<!-- npm&#32;test -->\n"),
      lost("Run `npm_test` first.\n", "Run it first.\n\n<!-- npm\\_test -->\n"),
      lost("The total is 42 units.\n", "Something else.\n\n<!-- 4&#50; -->\n"),
    ];
    const changed = [
      lost("Run `npm test` first.\n", "Run it first.\n\n<!-- npm&#32;tset -->\n"),
      lost("Run `npm_test` first.\n", "Run it first.\n\n<!-- npm\\_tset -->\n"),
      lost("The total is 42 units.\n", "Something else.\n\n<!-- 4&#51; -->\n"),
    ];
    expect([held, changed]).toEqual([[[], [], []], [["npm test"], ["npm_test"], ["42"]]]);
  });

  test("the HTML reading, which keeps a quotation marker as text", () => {
    expect([lost("Run `> npm` first.\n", "Run it first.\n\n> np<b>m</b>\n"), lost("Run `> npm` first.\n", "Run it first.\n\n> np<b>n</b>\n")])
      .toEqual([[], ["> npm"]]);
  });

  test("the Markdown reading, which reads front matter as CommonMark does, as a rule and a heading", () => {
    expect([lost("Run `npm test` first.\n", "---\ntitle: np`m` test\n---\nRun it first.\n"), lost("Run `npm test` first.\n", "---\ntitle: np`m` tset\n---\nRun it first.\n")])
      .toEqual([[], ["npm test"]]);
  });

  test("the third reading, which reads a backslash that ends a line as a break", () => {
    expect([lost("Run `npm test` first.\n", "Run it first.\n\nnp<b>m\\\ntest\n"), lost("Run `npm test` first.\n", "Run it first.\n\nnp<b>m\\\ntset\n")])
      .toEqual([[], ["npm test"]]);
  });

  test("the figures of the file as written, which hold a number written another way", () => {
    expect([lost("The total is 1000 units.\n", "Something else.\n\n<!-- 1,000 -->\n"), lost("The total is 1000 units.\n", "Something else.\n\n<!-- 1,001 -->\n")])
      .toEqual([[], ["1000"]]);
  });

  test("the readings read a quoted `>` inside its tag, and hide a style's or a script's content up to its end tag", () => {
    for (const after of ["np<span title=\">\">m</span> test", "np<style>x</style>m test", "np<script>x</script>m test"]) {
      expect([after, lost("Run `npm test` first.\n", `Run it first.\n\n${after}\n`), lost("Run `npm test` first.\n", `Run it first.\n\n${after.replace("test", "tset")}\n`)])
        .toEqual([after, [], ["npm test"]]);
    }
  });
});

// Issue 93: this example's pre element holds a script end tag on its first
// line. commonmark.js ends the HTML block on that line, and parse.ts holds the
// element open to its own end tag on the next, so the comparison sets the
// version aside and lists nothing. Its finding is lost, not cleared.
const SET_ASIDE_EXAMPLES: ReadonlySet<string> = new Set(["an HTML block holds a code span, which CommonMark does not read there"]);

describe("clause 23a's limit: pieces of a value that markup separates", () => {
  test("each example is listed, though a reader sees the value whole", () => {
    for (const [markup, value, after] of SEPARATED) {
      const listed = SET_ASIDE_EXAMPLES.has(markup) ? [] : [value];
      expect([markup, after.includes(value), lost(originalOf(value), after)]).toEqual([markup, false, listed]);
    }
  });

  test("writing the value whole in the new version clears each row", () => {
    for (const [markup, value, after] of SEPARATED) {
      expect([markup, lost(originalOf(value), `${after}\n${value}\n`)]).toEqual([markup, []]);
    }
  });

  test("the same markup that does not separate the value lists nothing, and a value cut is listed", () => {
    for (const [change, value, listed, after] of SEPARATED_CONTROLS) {
      expect([change, lost(originalOf(value), after)]).toEqual([change, listed ? [value] : []]);
    }
  });
});
