import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { auditText, isAuditedDocument } from "../../scripts/audit-corpus.ts";
import type { Violation } from "../../scripts/lib/types.ts";
import { blocksInDoubt } from "../../scripts/lib/block-doubt.ts";
import { HEADING_ACRONYM_RULE, headingAcronymViolations, MEASURED_RIGHT_IN_100 } from "../../scripts/lib/heading-acronym.ts";

const LIST_PATH = join(import.meta.dir, "..", "..", "scripts", "lib", "known-acronyms.list");

/** A title and a sentence, so a heading below it is never the document's first line. */
const OPENING = "# Guide\n\nThis guide sets up the service.\n\n";

/** The findings of the heading rule on a Markdown text, as line and detail. */
function fires(text: string, knownAcronyms: ReadonlySet<string> = new Set()): Array<{ line: number; detail: string }> {
  return auditText(text, { markdown: true, knownAcronyms })
    .filter(finding => finding.rule === HEADING_ACRONYM_RULE)
    .map(finding => ({ line: finding.line, detail: finding.detail }));
}

/** The keys the heading rule reports on a Markdown text, in order. */
function keys(text: string): string[] {
  return fires(text).map(finding => /"([^"]+)"/.exec(finding.detail)?.[1] ?? "");
}

/** The detail the rule gives for a key, as written in the heading. */
function detailFor(key: string): string {
  return `heading uses "${key}" before the document explains it. Some words this check flags are names, not acronyms; when it was measured, about ${MEASURED_RIGHT_IN_100} in 100 of its warnings were right. If "${key}" is a name, leave it.`;
}

/** The acronym-undefined findings for a text, as the prose rule gives them. */
function proseReading(text: string): Violation[] {
  return auditText(text).filter(finding => finding.rule === "acronym-undefined");
}

/** A titled document with one section for each key, each heading using its key. */
function sectionsFor(keysUsed: readonly string[]): string {
  return [OPENING, ...keysUsed.map(key => `## Configure ${key} headers\n\nSet the allowed origins in the settings file for this part.\n`)].join("\n");
}

/** A key of four capitals that is not on the shipped list, one for each number below 17,576. */
function unlistedKey(index: number): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  return `Q${letters.charAt(index % 26)}${letters.charAt(Math.floor(index / 26) % 26)}${letters.charAt(Math.floor(index / 676) % 26)}`;
}

/** A document whose one heading below the title is the text given, followed by a sentence. */
function withHeading(heading: string): string {
  return `${OPENING}## ${heading}\n\nSet the allowed origins in the settings file.\n`;
}

/** Where a heading sits under the title and a sentence, and the lines the rule reports. */
const PLACEMENTS: ReadonlyArray<readonly [string, string, readonly number[]]> = [
  ["# heading at the top level", "## Configure CORS headers\n", [5]],
  ["underlined heading at the top level", "Configure CORS headers\n---\n", [5]],
  ["underlined, continuing a list item", "- Intro\n\n  Configure CORS headers\n  ---\n", [7]],
  ["underlined, continuing a nested list item", "- Intro\n\n  - Sub\n\n    Configure CORS headers\n    ---\n", [9]],
  ["# heading continuing a list item, two spaces in", "- Intro\n\n  ## Configure CORS headers\n", [7]],
  ["# heading continuing an ordered item, three spaces in", "1. Intro\n\n   ## Configure CORS headers\n", [7]],
  ["# heading continuing a nested item, four spaces in", "- Intro\n\n  - Sub\n\n    ## Configure CORS headers\n", []],
  ["# heading on a list marker's line", "- ## Configure CORS headers\n", []],
  ["underlined heading on a list marker's line", "- Configure CORS headers\n  ---\n", []],
  ["# heading in a quotation", "> ## Configure CORS headers\n", []],
  ["# heading further down a quotation", "> Intro\n>\n> ## Configure CORS headers\n", []],
  ["underlined heading further down a quotation", "> Intro\n>\n> Configure CORS headers\n> ---\n", []],
  ["underlined heading in a quotation two spaces in", "- Intro\n\n  > Configure CORS headers\n  > ---\n", []],
  ["underlined heading in a quotation four spaces in", "- Intro\n\n  - Sub\n\n    > Configure CORS headers\n    > ---\n", [9]],
  ["# heading in a quotation four spaces in", "- Intro\n\n  - Sub\n\n    > ## Configure CORS headers\n", []],
  ["underlined heading on a list marker's line four spaces in", "- Intro\n\n  - Sub\n\n    - Configure CORS headers\n      ---\n", [9]],
  ["underlined heading on a numbered marker's line four spaces in", "- Intro\n\n  - Sub\n\n    1. Configure CORS headers\n       ---\n", [9]],
  ["# heading after a second level-1 heading", "# Other guide\n\n## Configure CORS headers\n", [7]],
  ["underlined heading in a quotation three spaces in", "1. Intro\n\n   > Configure CORS headers\n   > ---\n", []],
  ["underlined heading on a list marker's line three spaces in", "1. Intro\n\n   - Configure CORS headers\n     ---\n", []],
];

describe("the heading acronym rule reports an acronym a heading uses before the document explains it", () => {
  test("a listed acronym in a level-2 heading is reported on the heading's line, with the measured figure and the names sentence", () => {
    expect(fires(withHeading("Configure CORS headers"))).toEqual([{ line: 5, detail: detailFor("CORS") }]);
  });

  test("the detail says some flagged words are names, and states the measured figure of about 86 in 100", () => {
    expect(MEASURED_RIGHT_IN_100).toBe(86);
    const [finding] = fires(withHeading("Configure CORS headers"));
    expect(finding?.detail).toContain("Some words this check flags are names, not acronyms");
    expect(finding?.detail).toContain("about 86 in 100 of its warnings were right");
    expect(finding?.detail).not.toContain("90");
  });

  test("it reads Markdown only, so plain text gives no finding", () => {
    const text = withHeading("Configure CORS headers");
    expect(auditText(text, { markdown: false }).filter(finding => finding.rule === HEADING_ACRONYM_RULE)).toEqual([]);
    expect(auditText(text).filter(finding => finding.rule === HEADING_ACRONYM_RULE)).toEqual([]);
  });

  test("a heading of level 2 to 6 can be reported, and a level-1 heading cannot", () => {
    for (const marks of ["##", "###", "####", "#####", "######"]) {
      expect(keys(`${OPENING}${marks} Configure CORS headers\n\nText.\n`)).toEqual(["CORS"]);
    }
    expect(keys(`${OPENING}# Configure CORS headers\n\nText.\n`)).toEqual([]);
    expect(keys("# Configure CORS headers\n\nText.\n")).toEqual([]);
  });

  test("a heading underlined with dashes is read as level 2, and a quotation or list marker at the start of a heading's first line stops it", () => {
    expect(keys(`${OPENING}Configure CORS headers\n----------------------\n\nText.\n`)).toEqual(["CORS"]);
    expect(keys(`${OPENING}> ## Configure CORS headers\n\nText.\n`)).toEqual([]);
    expect(keys(`${OPENING}- ## Configure CORS headers\n\nText.\n`)).toEqual([]);
  });

  // The 17 placement specimens of the round 2 review, plus three controls.
  // The frozen detector gives the same lines for all 20, so a change here
  // changes the measured rule.
  test("where a heading sits is judged by its first source line, so some headings in lists and quotations can be reported and others are skipped", () => {
    for (const [name, body, lines] of PLACEMENTS) {
      const text = `# Guide\n\nUse this guide.\n\n${body}\nSet the allowed origins.\n`;
      expect(fires(text).map(finding => finding.line), name).toEqual([...lines]);
    }
  });

  // These match the frozen detector. The round 3 witnesses below include
  // level-1 headings that do not take the key's first use.
  test("`# CORS guide` above a heading takes the key's first use, and `> ## Configure CORS headers` does not", () => {
    const below = "## Test the CORS rules\n\nText.\n";
    expect(keys(`# CORS guide\n\nThis guide sets up the service.\n\n${below}`)).toEqual([]);
    expect(keys(`# Origin guide\n\nThis guide sets up the service.\n\n${below}`)).toEqual(["CORS"]);
    expect(keys(`${OPENING}# Configure CORS headers\n\nText.\n\n${below}`)).toEqual([]);
    expect(keys(`${OPENING}# Configure origin headers\n\nText.\n\n${below}`)).toEqual(["CORS"]);
    expect(keys(`${OPENING}> ## Configure CORS headers\n\nText.\n\n${below}`)).toEqual(["CORS"]);
  });

  test("`Cross Origin Resource Sharing` in the title, another level-1 heading or a skipped heading explains `CORS` below it", () => {
    const below = "## Configure CORS headers\n\nText.\n";
    const above = [
      (words: string) => `# ${words}\n\nThis guide sets up the service.\n\n${below}`,
      (words: string) => `${OPENING}# ${words}\n\nText.\n\n${below}`,
      (words: string) => `${OPENING}> ## ${words}\n\nText.\n\n${below}`,
      (words: string) => `${OPENING}- ## ${words}\n\nText.\n\n${below}`,
      (words: string) => `${OPENING}- Intro\n\n  - Sub\n\n    ## ${words}\n\nText.\n\n${below}`,
    ];
    for (const make of above) {
      expect(keys(make("Cross Origin Resource Sharing")), make("")).toEqual([]);
      expect(keys(make("Cross Origin Resource Functions")), make("")).toEqual(["CORS"]);
    }
  });

  test("the project's own acronym list silences a key", () => {
    expect(fires(withHeading("Configure CORS headers"), new Set(["CORS"]))).toEqual([]);
    expect(fires(withHeading("Configure CORS headers"), new Set(["WAF"]))).toEqual([{ line: 5, detail: detailFor("CORS") }]);
  });

  test("`C.O.R.S.` in a heading is not reported, and `CORS` is", () => {
    expect(keys(withHeading("Configure C.O.R.S. headers"))).toEqual([]);
    expect(keys(withHeading("Configure CORS headers"))).toEqual(["CORS"]);
  });

  test("a document set aside unread gives no finding", () => {
    const text = `${OPENING}<!-- note -->\n\`\`\`\n\n## Configure CORS headers\n\nText.\n`;
    expect(fires(text)).toEqual([]);
  });

  test("`## QZX (Quick Zone Xfer) notes` above `The QZX tool runs daily.` gives no finding at all in the document", () => {
    const text = `${OPENING}## QZX (Quick Zone Xfer) notes\n\nThe QZX tool runs daily.\n\n## Configure CORS headers\n\nText.\n`;
    expect(keys(text)).toEqual([]);
    expect(keys(text.replace(" (Quick Zone Xfer)", ""))).toEqual(["CORS"]);
  });

  test("the block guard and the headings read front matter as the caller does", () => {
    // The fences sit inside a YAML block scalar. Read as front matter they are text;
    // read as Markdown they are a code block, and the default reading is in doubt.
    const fenced = "  ```\n  x\n  ```\n";
    const text = `---\ntitle: Probe\nbody: |\n${fenced}---\n\n${OPENING}## Configure CORS headers\n\nText.\n`;
    expect(blocksInDoubt(text)).toBe(true);
    expect(blocksInDoubt(text, { frontMatter: false })).toBe(false);
    expect(fires(text)).toHaveLength(0);
    expect(auditText(text, { markdown: true, frontMatter: false }).filter(finding => finding.rule === HEADING_ACRONYM_RULE)).toHaveLength(1);
    // Called on its own, the rule sets the document aside by the reading it is given.
    expect(headingAcronymViolations(text, [], proseAsText)).toEqual([]);
    expect(headingAcronymViolations(text, [], proseAsText, { frontMatter: false }).map(finding => finding.line)).toEqual([13]);
  });

  test("two headings give one finding each, in document order", () => {
    const text = `${OPENING}## Configure CORS headers\n\nText.\n\n## Enable the WAF rules\n\nText.\n`;
    expect(fires(text).map(finding => finding.line)).toEqual([5, 9]);
  });
});

describe("a key the prose rule reports, or an earlier heading takes, is not reported again", () => {
  test("a key the prose rule reports anywhere is not reported in a heading", () => {
    const text = `${OPENING}## Configure CORS headers\n\nThe CORS rules apply to every request.\n`;
    expect(keys(text)).toEqual([]);
    expect(auditText(text, { markdown: true }).filter(finding => finding.rule === "acronym-undefined").map(finding => finding.line)).toEqual([7]);
  });

  test("near miss: the same prose with the key written as an ordinary word leaves the heading reported", () => {
    expect(keys(`${OPENING}## Configure CORS headers\n\nThe Cors rules apply to every request.\n`)).toEqual(["CORS"]);
  });

  test("`CORS` in two headings is reported once, at the first", () => {
    const text = `${OPENING}## Configure CORS headers\n\nText.\n\n## Test the CORS rules\n\nText.\n`;
    expect(fires(text).map(finding => finding.line)).toEqual([5]);
  });
});

describe("the version 2 refusals each refuse their case, and a near miss is reported", () => {
  test("everyday keys: a heading using USB is not reported, and one using CORS is", () => {
    expect(keys(withHeading("Connect the USB cable"))).toEqual([]);
    expect(keys(withHeading("Connect the CORS cable"))).toEqual(["CORS"]);
  });

  test("a heading of one word", () => {
    expect(keys(withHeading("CORS"))).toEqual([]);
    expect(keys(withHeading("CORS setup"))).toEqual(["CORS"]);
  });

  test("a key in brackets", () => {
    expect(keys(withHeading("Origin rules (CORS)"))).toEqual([]);
    expect(keys(withHeading("Origin rules CORS"))).toEqual(["CORS"]);
  });

  test("a heading with two or more distinct acronyms, where a shipped allowlist acronym does not count", () => {
    expect(keys(withHeading("CORS and WAF setup"))).toEqual([]);
    expect(keys(withHeading("CORS and HTTP setup"))).toEqual(["CORS"]);
  });

  test("gate 8, the heading spells the key itself", () => {
    expect(keys(withHeading("Cross Origin Resource Sharing CORS rules"))).toEqual([]);
    expect(keys(withHeading("Cross Origin CORS rules"))).toEqual(["CORS"]);
  });

  test("gate 8 tries a run up to two words longer than the key, so a longer run is reported", () => {
    expect(keys(withHeading("Council for Oversight of Rail Services CORS rules"))).toEqual([]);
    expect(keys(withHeading("Council for the Oversight of Rail Services CORS rules"))).toEqual(["CORS"]);
  });

  test("the word readers take ASCII letters only, so an accent inside a word of an expansion leaves the finding", () => {
    expect(keys(`${OPENING}\`\`\`\nCross Orig\u00EDn Resource Sharing (CORS)\n\`\`\`\n\n## Configure CORS headers\n\nText.\n`)).toEqual(["CORS"]);
    expect(keys(`${OPENING}\`\`\`\nCross Origin Resource Sharing (CORS)\n\`\`\`\n\n## Configure CORS headers\n\nText.\n`)).toEqual([]);
  });

  test("a heading's copy without its markers can read as a link reference definition, and then gives no finding", () => {
    expect(keys(withHeading('[ref]: /guide "CORS rules"'))).toEqual([]);
    expect(keys(withHeading('See [ref]: /guide "CORS rules"'))).toEqual(["CORS"]);
  });

  test("gate 9, the key opens the heading as a label", () => {
    expect(keys(withHeading("CORS: allowed origins"))).toEqual([]);
    expect(keys(withHeading("CORS allowed origins"))).toEqual(["CORS"]);
  });

  test("gate 10, the key is one item of a slash list", () => {
    expect(keys(withHeading("Origins / CORS"))).toEqual([]);
    expect(keys(withHeading("Origins / CORS rules"))).toEqual(["CORS"]);
  });

  test("a slash with no spaces leaves no candidate at all", () => {
    expect(keys(withHeading("Origins/CORS"))).toEqual([]);
    expect(keys(withHeading("Read the CORS/WAF notes"))).toEqual([]);
  });

  test("gate 11, an auxiliary verb in capitals between lower-case words, which the list refuses as well", () => {
    expect(keys(withHeading("why it CAN fail"))).toEqual([]);
    expect(keys(withHeading("why it CORS fail"))).toEqual(["CORS"]);
    expect(keys(withHeading("CAN bus setup"))).toEqual([]);
  });

  test("gate 12, an earlier heading spells the key", () => {
    const earlier = `${OPENING}## Cross Origin Resource Sharing\n\nText.\n\n## Configure CORS headers\n\nText.\n`;
    expect(keys(earlier)).toEqual([]);
    expect(keys(earlier.replace("Resource Sharing", "Rules"))).toEqual(["CORS"]);
  });

  test("gate 13, a directory of three or more headings with one ending after a dash", () => {
    const rows = ["CORS rules - Plugin", "Cache rules - Plugin", "Mail rules - Plugin"].map(row => `## ${row}\n\nText.\n`).join("\n");
    expect(keys(`${OPENING}${rows}`)).toEqual([]);
    expect(keys(`${OPENING}${rows.replace("Mail rules - Plugin", "Mail rules - Theme")}`)).toEqual(["CORS"]);
    // With another ASCII word first, the same directory is reported.
    expect(keys(`${OPENING}${rows.replace("CORS rules - Plugin", "Set CORS - Plugin")}`)).toEqual(["CORS"]);
  });

  test("gate 13 compares the key with the first ASCII word before the dash, so a word in another script before it can be passed", () => {
    const directory = "\n\nSet the allowed origins.\n\n## West policy - options\n\n## Central policy - options\n";
    expect(keys(`${OPENING}## \u6771\u4EAC CORS policy - options${directory}`)).toEqual([]);
    expect(keys(`${OPENING}## East CORS policy - options${directory}`)).toEqual(["CORS"]);
  });

  test("gate 14, a capitalised name and the key as a two-word heading", () => {
    expect(keys(withHeading("Acme CORS"))).toEqual([]);
    expect(keys(withHeading("Enable CORS"))).toEqual(["CORS"]);
  });

  test("a definition the prose reading accepts, above the heading, leaves no candidate", () => {
    const text = `${OPENING}Browsers apply Cross Origin Resource Sharing (CORS) to scripts.\n\n## Configure CORS headers\n\nText.\n`;
    expect(keys(text)).toEqual([]);
  });

  test("near miss for the screens: the same definition below the heading leaves it reported", () => {
    const text = `${OPENING}## Configure CORS headers\n\nBrowsers apply Cross Origin Resource Sharing (CORS) to scripts.\n`;
    expect(keys(text)).toEqual(["CORS"]);
  });

  test("each way a screen reads a definition refuses one that no other way reads", () => {
    const fence = "```";
    // Screen C looks back 200 characters, so words this long put the start of
    // a definition beyond it, and only screen A, which reads the whole line, sees it.
    const long = "x".repeat(70);
    const definitions = [
      // Screen A, every word's initial: "of" gives the O.
      `C${long} of R${long} S${long} (CORS)`,
      // Screen A, the initials of the words that are not small: "of" is passed over.
      `C${long} O${long} of R${long} S${long} (CORS)`,
      // Screen B, every word's initial. Screen B runs again over the lines
      // joined, where the CORS above takes the brackets with three words
      // between and is passed over, so only the reading of one line sees it.
      "CORS a b\nCORS (Cats of Red Sand)",
      // Screen B, the initials of the words that are not small.
      "CORS a b\nCORS (Cats Orange the Red Sand)",
      // Screen C, a run of words inside the brackets, ahead of other words.
      "(Cats Orange Red Sand, also called CORS)",
      // Screen C, every word's initial before the brackets.
      "Use Cats of Red Sand (the CORS policy)",
      // Screen A over the lines joined, every word's initial. The line break
      // hides it from screen A on one line, and screen C starts at the first
      // bracket, so it never sees the word before it.
      "Cats (of Red\nSand (CORS)",
      // Screen A over the lines joined, the initials of the words that are not small.
      "Cross (Origin for Resource\nSharing (CORS)",
    ];
    for (const definition of definitions) {
      expect(keys(`${OPENING}${fence}\n${definition}\n${fence}\n\n## Configure CORS headers\n\nText.\n`), definition).toEqual([]);
    }
  });

  test("screens A to D read a definition the prose reading skips, such as one in code, and a near miss in code is reported", () => {
    const fence = "```";
    const definitions = [
      "Cross Origin Resource Sharing (CORS)",
      "Cross Origin Resource Sharing (\"CORS\")",
      "Cross Origin for Resource Sharing (CORS)",
      "CORS (Cross Origin Resource Sharing)",
      "CORS, the (Cross Origin Resource Sharing)",
      "(Cross Origin Resource Sharing, CORS)",
      "(the Cross Origin Resource Sharing CORS)",
      "Cross Origin Resource Sharing (see CORS)",
      "Cross Origin for Resource Sharing (see CORS)",
      "CORS: Cross Origin Resource Sharing",
      "Cross Origin Resource\nSharing (CORS)",
      "Cross Origin for Resource\nSharing (CORS)",
      "CORS (Cross Origin\nResource Sharing)",
    ];
    for (const definition of definitions) {
      expect(keys(`${OPENING}${fence}\n${definition}\n${fence}\n\n## Configure CORS headers\n\nText.\n`), definition).toEqual([]);
    }
    expect(keys(`${OPENING}${fence}\nbrowser rules (CORS)\n${fence}\n\n## Configure CORS headers\n\nText.\n`)).toEqual(["CORS"]);
    expect(keys(`${OPENING}${fence}\nCORS: the browser rules\n${fence}\n\n## Configure CORS headers\n\nText.\n`)).toEqual(["CORS"]);
    expect(keys(`${OPENING}${fence}\nCORS, as set in the old (Cross Origin Resource Sharing)\n${fence}\n\n## Configure CORS headers\n\nText.\n`)).toEqual(["CORS"]);
  });
});

describe("the version 4 refusals each refuse their case, and a near miss is reported", () => {
  test("gate 18, a key glossed in a non-Latin script before a full-width bracket on an earlier line", () => {
    const glossed = `${OPENING}\u5927\u6a21\u578b\u4f9b\u5e94\u5546\uff08LLM Provider\uff09\n\n## Choose an LLM provider\n\nText.\n`;
    expect(keys(glossed)).toEqual([]);
    expect(keys(glossed.replace("\u5927\u6a21\u578b\u4f9b\u5e94\u5546", "Model vendor"))).toEqual(["LLM"]);
  });

  test("a key in a full-width bracket in the heading itself is not a candidate at all", () => {
    expect(keys(withHeading("\u8de8\u57df\u8d44\u6e90\u5171\u4eab\uff08CORS\uff09 rules"))).toEqual([]);
    expect(keys(withHeading("Origin rules\uff08CORS\uff09 setup"))).toEqual([]);
  });

  test("gate 19, the key followed by a colon mid heading", () => {
    expect(keys(withHeading("Fixing the error CORS: blocked"))).toEqual([]);
    expect(keys(withHeading("CORS setup errors"))).toEqual(["CORS"]);
  });

  test("gate 21, a key used only in badge markup", () => {
    expect(keys(withHeading("[![CORS](https://example.org/b.svg)](https://example.org) Status"))).toEqual([]);
    expect(keys(withHeading("Read the [CORS rules](https://example.org) first"))).toEqual(["CORS"]);
  });

  test("gate 22, a key off the shipped list", () => {
    expect(keys(withHeading("Configure QZXW headers"))).toEqual([]);
    expect(keys(withHeading("Configure CORS headers"))).toEqual(["CORS"]);
  });

  test("keys of 5 or more letters are never reported, and a 4-letter key is", () => {
    expect(keys(withHeading("Configure CORSX headers"))).toEqual([]);
    expect(keys(withHeading("Configure CORS headers"))).toEqual(["CORS"]);
  });
});

/**
 * The 56 scope and limit probes of the round 3 review, with the findings the
 * frozen detector and the port both gave, as line and key.
 */
const ROUND_3_WITNESSES: ReadonlyArray<readonly [string, string, ReadonlyArray<readonly [number, string]>]> = [
  ["bareTitleUses", "# CORS guide\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["bareTitleControl", "# Origin guide\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[3,"CORS"]]],
  ["titleOnly", "# Configure CORS headers\n", []],
  ["otherH1Uses", "# Service guide\n\nUse this guide to set up the service.\n\n# CORS guide\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["otherH1Control", "# Service guide\n\nUse this guide to set up the service.\n\n# Origin guide\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[7,"CORS"]]],
  ["quotedH1FirstUses", "> # CORS guide\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[3,"CORS"]]],
  ["quotedH1Uses", "# Service guide\n\nUse this guide to set up the service.\n\n> # CORS guide\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[7,"CORS"]]],
  ["quotedH1Expansion", "# Service guide\n\nUse this guide to set up the service.\n\n> # Cross Origin Resource Sharing\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["quotedH1ExpansionControl", "# Service guide\n\nUse this guide to set up the service.\n\n> # Cross Origin Resource Functions\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[7,"CORS"]]],
  ["listH1Uses", "# Service guide\n\nUse this guide to set up the service.\n\n- # CORS guide\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[7,"CORS"]]],
  ["deepH1Uses", "# Service guide\n\nUse this guide to set up the service.\n\n- Parent\n\n  - Child\n\n    # CORS guide\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[11,"CORS"]]],
  ["equalsH1Uses", "# Service guide\n\nUse this guide to set up the service.\n\nCORS guide\n==========\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["quotedEqualsH1Uses", "# Service guide\n\nUse this guide to set up the service.\n\n> CORS guide\n> ==========\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[8,"CORS"]]],
  ["deepQuotedEqualsH1Uses", "# Service guide\n\nUse this guide to set up the service.\n\n- Parent\n\n  - Child\n\n    > CORS guide\n    > ==========\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["deepQuotedEqualsH1Only", "# Service guide\n\nUse this guide to set up the service.\n\n- Parent\n\n  - Child\n\n    > Configure CORS headers\n    > ======================\n", []],
  ["deepQuotedDashH2", "# Service guide\n\nUse this guide to set up the service.\n\n- Parent\n\n  - Child\n\n    > Configure CORS headers\n    > ----------------------\n", [[9,"CORS"]]],
  ["deepQuotedDashH2Explained", "# Service guide\n\nUse this guide to set up the service.\n\nCross Origin Resource Sharing (CORS)\n\n- Parent\n\n  - Child\n\n    > Configure CORS headers\n    > ----------------------\n", []],
  ["shoutedH1Uses", "# Service guide\n\nUse this guide to set up the service.\n\n# ENABLE CORS NOW\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[7,"CORS"]]],
  ["normalCaseH1Uses", "# Service guide\n\nUse this guide to set up the service.\n\n# Enable CORS now\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["ordinaryTitleExpansion", "# Cross Origin Resource Sharing\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["ordinaryTitleExpansionControl", "# Cross Origin Resource Functions\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[3,"CORS"]]],
  ["literalYAMLDefinition", "---\nterm: Cross Origin Resource Sharing (CORS)\n---\n\n# Service guide\n\nUse this guide to set up the service.\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["literalYAMLDefinitionControl", "---\nterm: Cross Origin Resource Functions (CORS)\n---\n\n# Service guide\n\nUse this guide to set up the service.\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[9,"CORS"]]],
  ["literalCodeDefinition", "# Service guide\n\nUse this guide to set up the service.\n\n` `.\n\n```txt\nCross Origin Resource Sharing (CORS)\n```\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["literalCodeDefinitionControl", "# Service guide\n\nUse this guide to set up the service.\n\n```txt\nCross Origin Resource Functions (CORS)\n```\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[9,"CORS"]]],
  ["proseDuplicate", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure CORS headers\n\nSet the allowed origins.\n\nThe CORS rules apply.\n", []],
  ["dotted", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure C.O.R.S. headers\n\nProceed below.\n", []],
  ["twoNonAllowed", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure CORS and WAF headers\n\nProceed below.\n", []],
  ["twoOneAllowlisted", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure CORS and API headers\n\nProceed below.\n", [[5,"CORS"]]],
  ["squareBrackets", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure [CORS] headers\n\nProceed below.\n", [[5,"CORS"]]],
  ["parentheses", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure (CORS) headers\n\nProceed below.\n", []],
  ["nameTwoWords", "# Service guide\n\nUse this guide to set up the service.\n\n## Acme CORS\n\nProceed below.\n", []],
  ["nameThreeWords", "# Service guide\n\nUse this guide to set up the service.\n\n## Acme CORS headers\n\nProceed below.\n", [[5,"CORS"]]],
  ["namesTODO", "# Service guide\n\nUse this guide to set up the service.\n\n## Recent changes and TODO\n\nProceed below.\n", [[5,"TODO"]]],
  ["namesPHP", "# Service guide\n\nUse this guide to set up the service.\n\n## Install the PHP Mailer\n\nProceed below.\n", [[5,"PHP"]]],
  ["namesAMD", "# Service guide\n\nUse this guide to set up the service.\n\n## Configuring AMD drivers\n\nProceed below.\n", [[5,"AMD"]]],
  ["unknownPVC", "# Service guide\n\nUse this guide to set up the service.\n\n## Cut the PVC pipes\n\nProceed below.\n", []],
  ["unknownNFT", "# Service guide\n\nUse this guide to set up the service.\n\n## Mint an NFT today\n\nProceed below.\n", []],
  ["dropExampleWithUnrelated", "# Service guide\n\nUse this guide to set up the service.\n\n## QZX (Quick Zone Xfer) notes\n\nThe QZX tool runs daily.\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["dropControl", "# Service guide\n\nUse this guide to set up the service.\n\n## QZX (Quick Zone Gains) notes\n\nThe QZX tool runs daily.\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[9,"CORS"]]],
  ["multiLineLateExpansion", "# Service guide\n\nUse this guide to set up the service.\n\nConfigure CORS headers\nwith Cross Origin Resource Sharing options\n------------------------------------------\n", []],
  ["multiLineLateLabel", "# Service guide\n\nUse this guide to set up the service.\n\nConfigure CORS headers\nwith options\n-----------------------\n", [[5,"CORS"]]],
  ["dropWhenExplanationComesAfterProse", "# Service guide\n\nUse this guide to set up the service.\n\nThe QZX tool runs daily.\n\n## QZX (Quick Zone Xfer) notes\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[9,"CORS"]]],
  ["repeatedAcronym", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure CORS and CORS headers\n\nProceed below.\n", [[5,"CORS"]]],
  ["badgeOnFirstLine", "# Service guide\n\nUse this guide to set up the service.\n\n## [![CORS](b.svg)](https://example.org) Status\n", []],
  ["badgeOnSecondLine", "# Service guide\n\nUse this guide to set up the service.\n\nStatus\n[![CORS](b.svg)](https://example.org)\n------------------\n", [[5,"CORS"]]],
  ["nestedTabbedHash", "# Service guide\n\nUse this guide to set up the service.\n\n- Parent\n\n  - Child\n\n\t## Configure CORS headers\n", []],
  ["nestedTabbedDash", "# Service guide\n\nUse this guide to set up the service.\n\n- Parent\n\n  - Child\n\n\t> Configure CORS headers\n\t> ----------------------\n", [[9,"CORS"]]],
  ["bareParagraphExpansion", "# Service guide\n\nUse this guide to set up the service.\n\nCross Origin Resource Sharing\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[7,"CORS"]]],
  ["bareParagraphExpansionControl", "# Service guide\n\nUse this guide to set up the service.\n\nCross Origin Resource Sharing (CORS)\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["bareCodeExpansion", "# Service guide\n\nUse this guide to set up the service.\n\n```txt\nCross Origin Resource Sharing\n```\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[9,"CORS"]]],
  ["lateUnbracketedDefinition", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure CORS headers\n\nSet the allowed origins.\n\nCross Origin Resource Sharing is required.\n", [[5,"CORS"]]],
  ["singleUseExpansionBefore", "# Service guide\n\nUse this guide to set up the service.\n\n## Cross Origin Resource Sharing CORS rules\n\nProceed below.\n", []],
  ["singleUseExpansionBeforeControl", "# Service guide\n\nUse this guide to set up the service.\n\n## Cross Origin Resource Functions CORS rules\n\nProceed below.\n", [[5,"CORS"]]],
  ["singleUseExpansionAfter", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure CORS Cross Origin Resource Sharing\n\nProceed below.\n", []],
  ["singleUseExpansionAfterControl", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure CORS Cross Origin Resource Functions\n\nProceed below.\n", [[5,"CORS"]]],
];

describe("the round 3 review's witnesses give what the frozen detector gave", () => {
  test("each of the 56 probes gives the frozen detector's findings", () => {
    expect(ROUND_3_WITNESSES).toHaveLength(56);
    for (const [name, text, expected] of ROUND_3_WITNESSES) {
      expect(fires(text).map(finding => [finding.line, /"([^"]+)"/.exec(finding.detail)?.[1]]), name).toEqual(expected.map(([line, key]) => [line, key]));
    }
  });
});

/**
 * The 53 new witnesses of the round 4 review and its 3 comment fixtures, with
 * the findings the port gave and the frozen detector matched, as line and key.
 */
const ROUND_4_WITNESSES: ReadonlyArray<readonly [string, string, ReadonlyArray<readonly [number, string]>]> = [
  ["only-prose", "# Service guide\n\nUse this guide to set up the service.\n\nThe CORS rules apply.\n", []],
  ["h1-only", "# Service guide\n\nUse this guide to set up the service.\n\n# Configure CORS headers\n", []],
  ["h2-capitals4", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[5,"CORS"]]],
  ["h3-capitals3", "# Service guide\n\nUse this guide to set up the service.\n\n### Install the PHP Mailer\n", [[5,"PHP"]]],
  ["h4-capitals4", "# Service guide\n\nUse this guide to set up the service.\n\n#### Configure CORS headers\n", [[5,"CORS"]]],
  ["h5-capitals4", "# Service guide\n\nUse this guide to set up the service.\n\n##### Configure CORS headers\n", [[5,"CORS"]]],
  ["h6-capitals2", "# Service guide\n\nUse this guide to set up the service.\n\n###### Configure IP forwarding\n", [[5,"IP"]]],
  ["h7", "# Service guide\n\nUse this guide to set up the service.\n\n####### Configure CORS headers\n", []],
  ["ordinary-term", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure the sharding rules\n\nSet the allowed origins.\n", []],
  ["uppercase-five", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure CORSX headers\n\nSet the allowed origins.\n", []],
  ["uppercase-one", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure C headers\n\nSet the allowed origins.\n", []],
  ["mixed-case", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure Cors headers\n\nSet the allowed origins.\n", []],
  ["dotted-partial-one", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure C.ORS headers\n\nSet the allowed origins.\n", []],
  ["dotted-partial-two", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure CO.RS headers\n\nSet the allowed origins.\n", []],
  ["dotted-partial-three", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure COR.S headers\n\nSet the allowed origins.\n", []],
  ["two-headings", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure CORS headers\n\nSet the allowed origins.\n\n## Recent changes and TODO\n", [[5,"CORS"],[9,"TODO"]]],
  ["list-continuation-two", "# Service guide\n\nUse this guide to set up the service.\n\n- Intro\n\n  ## Configure CORS headers\n", [[7,"CORS"]]],
  ["list-continuation-three", "# Service guide\n\nUse this guide to set up the service.\n\n- Intro\n\n   ## Configure CORS headers\n", [[7,"CORS"]]],
  ["list-continuation-four", "# Service guide\n\nUse this guide to set up the service.\n\n- Intro\n\n    ## Configure CORS headers\n", []],
  ["quoted-underlined-shallow", "# Service guide\n\nUse this guide to set up the service.\n\n> Configure CORS headers\n> ---------------------\n", []],
  ["quoted-underlined-shallow-control", "# Service guide\n\nUse this guide to set up the service.\n\nConfigure CORS headers\n---------------------\n", [[5,"CORS"]]],
  ["one-word", "# Service guide\n\nUse this guide to set up the service.\n\n## CORS\n\nSet the allowed origins.\n", []],
  ["one-word-control", "# Service guide\n\nUse this guide to set up the service.\n\n## Enable CORS\n\nSet the allowed origins.\n", [[5,"CORS"]]],
  ["literal-parentheses", "# Service guide\n\nUse this guide to set up the service.\n\n## Origin rules (CORS)\n\nSet the allowed origins.\n", []],
  ["literal-parentheses-control", "# Service guide\n\nUse this guide to set up the service.\n\n## Origin rules CORS\n\nSet the allowed origins.\n", [[5,"CORS"]]],
  ["colon-label", "# Service guide\n\nUse this guide to set up the service.\n\n## CORS: allowed origins\n\nSet the allowed origins.\n", []],
  ["colon-label-control", "# Service guide\n\nUse this guide to set up the service.\n\n## CORS allowed origins\n\nSet the allowed origins.\n", [[5,"CORS"]]],
  ["colon-medial", "# Service guide\n\nUse this guide to set up the service.\n\n## Fixing the error CORS: blocked\n\nSet the allowed origins.\n", []],
  ["colon-medial-control", "# Service guide\n\nUse this guide to set up the service.\n\n## Fixing the error CORS blocked\n\nSet the allowed origins.\n", [[5,"CORS"]]],
  ["colon-with-digits-only", "# Service guide\n\nUse this guide to set up the service.\n\n## 123 CORS: blocked\n\nSet the allowed origins.\n", []],
  ["colon-after-earlier-letter", "# Service guide\n\nUse this guide to set up the service.\n\n## Fixing 123 CORS: blocked\n\nSet the allowed origins.\n", []],
  ["prefix-spaced-slash", "# Service guide\n\nUse this guide to set up the service.\n\n## CORS / setup options\n\nSet the allowed origins.\n", []],
  ["prefix-attached-slash", "# Service guide\n\nUse this guide to set up the service.\n\n## CORS/ setup options\n\nSet the allowed origins.\n", []],
  ["slash-item", "# Service guide\n\nUse this guide to set up the service.\n\n## Origins / CORS\n\nSet the allowed origins.\n", []],
  ["slash-item-control", "# Service guide\n\nUse this guide to set up the service.\n\n## Origins / CORS rules\n\nSet the allowed origins.\n", [[5,"CORS"]]],
  ["false-expansion-code", "# Service guide\n\nUse this guide to set up the service.\n\n```txt\nCats Often Run Sideways (CORS)\n```\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["false-expansion-code-control", "# Service guide\n\nUse this guide to set up the service.\n\n```txt\nCats Often Run Fast (CORS)\n```\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[9,"CORS"]]],
  ["code-plain-definition", "# Service guide\n\nUse this guide to set up the service.\n\n    Cross Origin Resource Sharing (CORS)\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["code-plain-definition-control", "# Service guide\n\nUse this guide to set up the service.\n\n    Cross Origin Resource Functions (CORS)\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[7,"CORS"]]],
  ["bare-def-below", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure CORS headers\n\nSet the allowed origins.\n\nCross Origin Resource Sharing (CORS) is also discussed in the settings.\n", [[5,"CORS"]]],
  ["prose-first", "# Service guide\n\nUse this guide to set up the service.\n\nThe CORS rules apply.\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["shorter-prose-name", "# Service guide\n\nUse this guide to set up the service.\n\nThe CORS rules apply.\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["after-guard-doubt", "# Service guide\n\nUse this guide to set up the service.\n\n<!--sample-->```\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["refusal-skips-later-uses", "# Service guide\n\nUse this guide to set up the service.\n\n## CORS: allowed origins\n\nSet the allowed origins.\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["refusal-skips-later-control", "# Service guide\n\nUse this guide to set up the service.\n\n## Origin restrictions\n\nSet the allowed origins.\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[9,"CORS"]]],
  ["unrelated-gloss", "# Service guide\n\nUse this guide to set up the service.\n\nTake some café (CORS).\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["unrelated-gloss-control", "# Service guide\n\nUse this guide to set up the service.\n\nTake some cafe (CORS).\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[7,"CORS"]]],
  ["gloss-with-space", "# Service guide\n\nUse this guide to set up the service.\n\nTake some café   (CORS).\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["no-closing-gloss", "# Service guide\n\nUse this guide to set up the service.\n\nTake some café (CORS.\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["unrelated-gloss-chinese", "# Service guide\n\nUse this guide to set up the service.\n\n午饭 (CORS).\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["front-matter-prose-definition", "---\nterm: Cross Origin Resource Sharing (CORS)\n---\n\n# Service guide\n\nUse this guide to set up the service.\n\nThe CORS rules apply.\n", []],
  ["front-matter-raw-definition", "---\nterm: Cross Origin Resource Sharing (CORS)\n---\n\n# Service guide\n\nUse this guide to set up the service.\n\n## Configure CORS headers\n\nSet the allowed origins.\n", []],
  ["different-sentence", "# Service guide\n\nUse this guide to set up the service.\n\nFit the valve before you run the service.\n\n## Configure CORS headers\n\nSet the allowed origins.\n", [[7,"CORS"]]],
  ["two-keys-one-heading", "# Service guide\n\nUse this guide to set up the service.\n\n## Configure A*AL* and AL*B* headers\n", [[5,"AAL"],[5,"ALB"]]],
  ["false-heading-expansion", "# Service guide\n\nUse this guide to set up the service.\n\n## Cats Often Run Sideways CORS rules\n", []],
  ["false-heading-expansion-control", "# Service guide\n\nUse this guide to set up the service.\n\n## Cats Often Run Fast CORS rules\n", [[5,"CORS"]]],
];

describe("the round 4 review's witnesses give what the frozen detector gave", () => {
  test("each of the 56 witnesses gives the frozen detector's findings", () => {
    expect(ROUND_4_WITNESSES).toHaveLength(56);
    for (const [name, text, expected] of ROUND_4_WITNESSES) {
      expect(fires(text).map(finding => [finding.line, /"([^"]+)"/.exec(finding.detail)?.[1]]), name).toEqual(expected.map(([line, key]) => [line, key]));
    }
  });
});

describe("the shipped list of known acronyms", () => {
  const bytes = readFileSync(LIST_PATH);
  const lines = bytes.toString("utf8").split("\n");

  test("is the frozen measurement list, byte for byte", () => {
    expect(createHash("sha256").update(bytes).digest("hex")).toBe("ce562c2f966ea7be18fc2b248e54770af3cb283d3a03fbd77072a304cd02d4f9");
    expect(bytes.length).toBe(5486);
  });

  test("holds 1342 keys of 2 to 4 capitals, one to a line, sorted, with a final newline", () => {
    expect(lines.pop()).toBe("");
    expect(lines.length).toBe(1342);
    expect(lines.every(line => /^[A-Z]{2,4}$/.test(line))).toBe(true);
    expect([...lines].sort()).toEqual(lines);
    expect(new Set(lines).size).toBe(1342);
  });

  test("is not a document any audit reads", () => {
    expect(isAuditedDocument(LIST_PATH)).toBe(false);
  });

  test("keeps TODO as measured", () => {
    expect(lines).toContain("TODO");
  });
});

describe("the rule's cost on a large document", () => {

  test("4,000 headings, each with its own unlisted key, are read in under 10 seconds", () => {
    // A port that scans the text above each heading before it checks the
    // list took 27 seconds here; this order took 2.4 seconds.
    const unlisted = Array.from({ length: 4000 }, (unused, index) => unlistedKey(index));
    const text = sectionsFor(unlisted);
    const started = performance.now();
    expect(fires(text)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(10_000);
  }, 60_000);

  test("every listed key in a heading of its own is read in under 15 seconds", () => {
    // Each listed key costs a scan of the text above its heading, so a
    // document holds at most 1342 such scans. This took 3.8 seconds.
    const listed = readFileSync(LIST_PATH, "utf8").trim().split("\n");
    const started = performance.now();
    expect(fires(sectionsFor(listed)).length).toBeGreaterThan(1000);
    expect(performance.now() - started).toBeLessThan(15_000);
  }, 60_000);
});

describe("the rule's own entry point", () => {
  test("reads a text with the acronym reading it is given, and refuses keys the prose findings name", () => {
    const text = withHeading("Configure CORS headers");
    expect(headingAcronymViolations(text, proseReading(text), proseReading)).toEqual([{ rule: HEADING_ACRONYM_RULE, line: 5, detail: detailFor("CORS") }]);
    expect(headingAcronymViolations(text, [{ rule: "acronym-undefined", line: 7, detail: "define acronym \"CORS\" on first use" }], proseReading)).toEqual([]);
  });

  test("a prose finding that quotes no key drops the document, since no copy can hold an empty key", () => {
    const text = withHeading("Configure CORS headers");
    expect(headingAcronymViolations(text, [{ rule: "acronym-undefined", line: 1, detail: "an acronym is not defined" }], proseReading)).toEqual([]);
  });

  test("a heading with no Latin word is refused as one word, even when a reading reports a key there", () => {
    expect(headingAcronymViolations(`${OPENING}## 123456\n\nText.\n`, [], reportOn("123456")).map(finding => finding.line)).toEqual([]);
    expect(headingAcronymViolations(`${OPENING}## Configure 123456 headers\n\nText.\n`, [], reportOn("Configure 123456 headers")).map(finding => finding.line)).toEqual([5]);
  });
});

describe("each way a refusal can pass a heading by is reported", () => {
  test("brackets above the heading that hold no Latin word explain nothing", () => {
    expect(fires(`${OPENING}Call init() first.\n\n## Configure CORS headers\n\nText.\n`).map(finding => finding.line)).toEqual([7]);
  });

  test("gate 9 passes a heading whose first word comes after a letter of another script", () => {
    expect(keys(withHeading("\u4e2d\u6587 Configure CORS headers"))).toEqual(["CORS"]);
  });

  test("gate 13 passes a heading whose dash has nothing on one side, or no Latin word before it", () => {
    expect(keys(withHeading("<i></i> - CORS setup"))).toEqual(["CORS"]);
    expect(keys(withHeading("CORS rules - <i></i>"))).toEqual(["CORS"]);
    expect(keys(withHeading("1 - CORS setup"))).toEqual(["CORS"]);
  });

  test("a heading whose text starts like a list item can be reported", () => {
    expect(keys(withHeading("1. Configure CORS headers"))).toEqual(["CORS"]);
    expect(keys(withHeading("1) Configure CORS headers"))).toEqual(["CORS"]);
    expect(keys(withHeading("- Configure CORS headers"))).toEqual(["CORS"]);
  });

  test("gate 13 passes over a heading of the same level with no dash", () => {
    expect(keys(`${OPENING}## CORS rules - Plugin\n\nText.\n\n## Folder rules\n\nText.\n`)).toEqual(["CORS"]);
  });

  test("gate 14 passes a two-word heading that opens in lower case", () => {
    expect(keys(withHeading("enable CORS"))).toEqual(["CORS"]);
  });

  test("gate 21 passes an underlined heading whose key is on its second line", () => {
    expect(fires(`${OPENING}Configure the\nCORS headers\n------------\n\nText.\n`).map(finding => finding.line)).toEqual([5]);
  });
});

/** The acronym-undefined findings for a text whose front matter is read as text. */
function proseAsText(text: string): Violation[] {
  return auditText(text, { frontMatter: false }).filter(finding => finding.rule === "acronym-undefined");
}

/** A reading that reports CORS on the line of the copy that is exactly the text given. */
function reportOn(line: string): (text: string) => Violation[] {
  return text => {
    const at = text.split("\n").indexOf(line);
    return at === -1 ? [] : [{ rule: "acronym-undefined", line: at + 1, detail: "define acronym \"CORS\" on first use" }];
  };
}
