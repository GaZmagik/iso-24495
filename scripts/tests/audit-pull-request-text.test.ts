import { describe, expect, test } from "bun:test";
import { chmodSync, constants, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { REAL_FILES, readRegularFile, realDependencies, runCli, type Dependencies, type FileCalls } from "../audit-pull-request-text.ts";
import { itemAt } from "../../skills/iso-24495-4/scripts/lib/item-at.ts";

const ROOT = join(import.meta.dir, "..", "..");
const PASS_MEANING = "A pass means the audit ran on a description that is not empty.";
const FILE = { isFile: () => true, isDirectory: () => false, isSymbolicLink: () => false };
// Making a symbolic link needs a right that Windows gives few accounts. A test that
// needs a link is skipped where none can be made, so the runner counts it as skipped
// rather than as a pass that checked nothing. Issue 55.
const CAN_MAKE_LINKS = canMakeSymbolicLink();

/** What one run printed, and what it asked of the file system. */
interface Run {
  exit: number;
  stdout: string[];
  stderr: string[];
  inspected: string[];
  read: string[];
  summary: string[];
}

/** Runs the check over a file that exists only in the test, and counts every read. */
function run(path: string, contents: string[], replace: Partial<Dependencies> = {}): Run {
  const result: Run = { exit: -1, stdout: [], stderr: [], inspected: [], read: [], summary: [] };
  const real = realDependencies(ROOT, undefined);
  const dependencies: Dependencies = {
    inspect: (asked) => {
      result.inspected.push(asked);
      return FILE;
    },
    // Each read gives the next of the contents, so a second read would see a changed file.
    readText: (asked) => {
      result.read.push(asked);
      return itemAt(contents, result.read.length - 1);
    },
    audit: real.audit,
    appendText: (path, text) => {
      result.summary.push(text);
    },
    summaryPath: undefined,
    ...replace,
  };
  result.exit = runCli(["bun", "cli", path], (text) => result.stdout.push(text), (text) => result.stderr.push(text), dependencies);
  return result;
}

describe("the file is read once, and that reading is what is judged", () => {
  // A review replaced the description with a line of white space after the script had
  // tested it for emptiness and before the audit read it. The script passed, and said
  // the description was not empty. There were three reads then. There is one now, so a
  // file that changes afterwards changes nothing.
  test("a file that turns to white space after the read is judged as it was read", () => {
    const result = run("description.md", ["We shall pay.\n", " \n", " \n"]);
    expect(result.exit).toBe(0);
    expect(result.read).toEqual(["description.md"]);
    expect(result.inspected).toEqual(["description.md"]);
    expect(result.stdout.join("\n")).toContain("| 1 | legalese | banned term \"shall\" |");
    expect(result.stdout.join("\n")).toContain("The audit reported 1 finding. It is advice");
  });

  test("a file that was white space when read is empty, whatever it holds later", () => {
    const result = run("description.md", [" \n", "We shall pay.\n"]);
    expect(result.exit).toBe(1);
    expect(result.read).toHaveLength(1);
    expect(result.stdout).toEqual([
      "The description is empty for this check. It reads source characters and does not render the description. Write what the change does and why.",
    ]);
  });

  // The same review put a directory where the description had been, at the same moment.
  // The script exited 3, where its header promised 2 for a path that cannot be read.
  test("what the path names is asked once, before the read, and never again", () => {
    let asked = 0;
    const result = run("description.md", ["Plain words.\n"], {
      inspect: () => {
        asked++;
        return asked === 1 ? FILE : { isFile: () => false, isDirectory: () => true, isSymbolicLink: () => false };
      },
    });
    expect(asked).toBe(1);
    expect(result.exit).toBe(0);
    expect(result.stdout.join("\n")).toContain("The audit reported no findings.");
  });

  test("the text that was read is the text the audit is given", () => {
    const audited: Array<[text: string, fileName: string, markdown: boolean]> = [];
    const text = "---\nnote: words\n---\n";
    const result = run("notes.txt", [text], {
      audit: (content, fileName, markdown) => {
        audited.push([content, fileName, markdown]);
        return [];
      },
    });
    expect(result.exit).toBe(0);
    expect(audited).toEqual([[text, "notes.txt", false]]);
    expect(run("notes.MD", [text], { audit: (content, fileName, markdown) => (audited.push([content, fileName, markdown]), []) }).exit).toBe(0);
    expect(audited[1]).toEqual([text, "notes.MD", true]);
  });
});

// A description of one zero width space passed as not empty: the test for emptiness
// asked for white space, and that character is none. Empty means the source holds
// only white space, control or format characters, lone surrogates, characters marked
// default ignorable by Unicode, or U+FFFC. U+FFFC is the object replacement character.
// The check reads source characters and does not render the description. Issues 47 and 53.
describe("a description made only of characters the source check removes is empty", () => {
  const empty = "The description is empty for this check. It reads source characters and does not render the description. Write what the change does and why.";
  const unseen: Array<[name: string, text: string]> = [
    ["a zero width space", String.fromCodePoint(0x200b)],
    ["a word joiner", String.fromCodePoint(0x2060)],
    ["a byte order mark", String.fromCodePoint(0xfeff)],
    ["a no-break space", String.fromCodePoint(0xa0)],
    ["one space", " "],
    ["nothing", ""],
    ["a zero width joiner, a soft hyphen and a mark that changes direction", String.fromCodePoint(0x200d, 0xad, 0x202e)],
    ["a variation selector and a tag character", String.fromCodePoint(0xfe0f, 0xe0041)],
    ["several of them among spaces, tabs and line breaks", ` ${String.fromCodePoint(0x200b)}${String.fromCharCode(9, 10)} ${String.fromCodePoint(0x2060, 0xfeff)}${String.fromCharCode(13, 10)}${String.fromCodePoint(0xa0, 0x200b)} `],
  ];

  test.each(unseen)("%s", (name, text) => {
    const result = run("description.md", [text]);
    expect(result.exit).toBe(1);
    expect(result.stdout).toEqual([empty]);
    expect(result.stderr).toEqual([]);
  });

  test("one letter among them is a description, and the audit reads it", () => {
    const [, several] = unseen.at(-1) as [string, string];
    for (const text of [`${several}a${several}`, `${String.fromCodePoint(0x200b)}a`, `a${String.fromCodePoint(0x2060)}`, "-", String.fromCodePoint(0x1f600), String.fromCodePoint(0x301)]) {
      const result = run("description.md", [text]);
      expect(result.exit, JSON.stringify(text)).toBe(0);
      expect(result.stdout.join(" ")).toContain(PASS_MEANING);
    }
  });

  // A known limit, as the README states it: the check renders nothing, so a page
  // that would show nothing still passes when its source holds a character to read.
  test("a comment, or the braille blank, is a description, because nothing is rendered", () => {
    for (const text of ["<!-- comment -->", String.fromCodePoint(0x2800), `${String.fromCodePoint(0x2800)}\n`]) {
      const result = run("description.md", [text]);
      expect(result.exit, JSON.stringify(text)).toBe(0);
      expect(result.stdout.join(" ")).toContain(PASS_MEANING);
    }
  });
});

describe("a path that is not a file to read is a wrong argument", () => {
  const kinds: Array<[name: string, kind: Partial<typeof FILE>, words: string]> = [
    ["a directory", { isFile: () => false, isDirectory: () => true }, "names a directory, where a file is needed."],
    ["a symbolic link", { isFile: () => false, isSymbolicLink: () => true }, "names a symbolic link, which this check does not follow."],
    ["a pipe or a device", { isFile: () => false }, "names something that is not a regular file."],
  ];
  test.each(kinds)("%s is refused before anything is read", (name, kind, words) => {
    const path = "some/PRIVATE/description.md";
    const result = run(path, ["Plain words.\n"], { inspect: () => ({ ...FILE, ...kind }) });
    expect(result.exit).toBe(2);
    expect(result.read).toEqual([]);
    expect(result.stdout).toEqual([]);
    expect(result.stderr).toEqual([`The path given as the first argument, ${path.length} characters long, ${words}`]);
  });

  test("a path that names nothing, and a file that refuses to be read, say so in fixed words", () => {
    const path = "some/PRIVATE/description.md";
    const thrower = missingFileThrower(path);
    const missing = run(path, [], { inspect: thrower });
    expect(missing.exit).toBe(2);
    expect(missing.read).toEqual([]);
    expect(missing.stderr).toEqual([`The path given as the first argument, ${path.length} characters long, names no file to read.`]);
    const locked = run(path, [], { readText: thrower });
    expect(locked.exit).toBe(2);
    expect(locked.stdout).toEqual([]);
    expect(locked.stderr)
      .toEqual([`The path given as the first argument, ${path.length} characters long, names a file that exists but cannot be read.`]);
  });

  test("no argument is a usage error", () => {
    const stderr: string[] = [];
    expect(runCli(["bun", "cli"], () => {}, (text) => stderr.push(text), realDependencies(ROOT, undefined))).toBe(2);
    expect(stderr).toEqual(["usage: bash scripts/audit-pull-request-text.sh <file>"]);
  });
});

// The text audit prints a Part 5 checklist reading after its table. That
// reading is printed outside `formatFindings`, which this check reuses, so a
// pull request check prints none of it. The expected output was measured on
// `design-audit` at c9715a3, before the reading was added.
describe("the check prints what it printed before the checklist reading was added", () => {
  test("a description with three findings gives the same output, byte for byte", () => {
    const text = "# Notes\n\nClick [here](x.md) to read the utilise guide.\n\n| Name | |\n|---|---|\n| a | b |\n";
    const result = run("description.md", [text]);
    expect(result.exit).toBe(0);
    expect(result.stderr).toEqual([]);
    expect(result.stdout).toEqual([
      "| File | Line | Rule | Finding |\n|------|------|------|---------|\n"
        + "| `description.md` | 3 | complex-word | \"utilise\" where \"use\" would do |\n"
        + "| `description.md` | 5 | table-header | table header has an empty column name |\n"
        + "| `description.md` | 3 | link-text | link text \"here\" describes no destination (x.md) |\n"
        + "\nFinding count: 3. Files read: 1. Skipped entries: 0.\nMechanical findings are proxies, not an ISO judgement.\n"
        + "The user decides whether the text suits its readers and purpose.",
      "The audit reported 3 findings. They are advice, and do not block this pull request. Edit the text where a finding points at a real problem for its readers.",
      "A pass means the audit ran on a description that is not empty. It is not a judgement that the description is clear, and a description holding only a comment or an image gives it little to read.",
    ]);
    expect(result.stdout.join("\n")).not.toContain("checklist");
  });
});

describe("an audit that does not run has a code of its own", () => {
  test("a file with an ending the audit does not read", () => {
    const result = run("description.rst", ["Plain words.\n"]);
    expect(result.exit).toBe(3);
    expect(result.stdout).toEqual([
      "The audit did not run, because it reads a file ending in .md, .markdown or .txt and was given another ending. The description was not checked.",
    ]);
    // An empty description is empty whatever its ending.
    expect(run("description.rst", [" \n"]).exit).toBe(1);
  });

  test("an audit that throws is reported by its kind, never in its own words", () => {
    const result = run("description.md", ["Plain words.\n"], {
      audit: () => {
        throw new TypeError("PRIVATE text from the runtime");
      },
    });
    expect(result.exit).toBe(3);
    expect(result.stdout).toEqual([
      "The audit did not run to completion: it was stopped by an unexpected TypeError. The description was not checked.",
    ]);
    expect(result.stderr).toEqual([]);
  });
});

describe("the findings are counted in words", () => {
  test.each([
    ["Plain words.\n", "The audit reported no findings."],
    ["We shall pay.\n", "The audit reported 1 finding. It is advice, and does not block this pull request. Edit the text if the finding points at a real problem for its readers."],
    ["We shall pay.\n\nWe hereby agree.\n", "The audit reported 2 findings. They are advice, and do not block this pull request. Edit the text where a finding points at a real problem for its readers."],
  ])("for %j", (text, sentence) => {
    const result = run("description.md", [text]);
    expect(result.exit).toBe(0);
    expect(result.stdout).toHaveLength(3);
    expect(result.stdout[0]).toStartWith("| File | Line | Rule | Finding |\n|------|------|------|---------|\n");
    expect(result.stdout[0]).toContain("Files read: 1. Skipped entries: 0.");
    expect(result.stdout[1]).toBe(sentence);
    expect(result.stdout[2]).toStartWith(PASS_MEANING);
  });
});

describe("the step summary", () => {
  test("holds a heading and everything the log holds, in one write", () => {
    const result = run("description.md", ["We shall pay.\n"], { summaryPath: "summary.md" });
    expect(result.exit).toBe(0);
    expect(result.summary).toEqual([`## Pull request description audit\n\n${result.stdout.join("\n\n")}\n\n`]);
    const empty = run("description.md", [" \n"], { summaryPath: "summary.md" });
    expect(empty.summary).toEqual([`## Pull request description audit\n\n${empty.stdout[0]}\n\n`]);
  });

  test("is not written where none is named, or for a path that was refused", () => {
    expect(run("description.md", ["Plain words.\n"]).summary).toEqual([]);
    expect(run("description.md", ["Plain words.\n"], { summaryPath: "" }).summary).toEqual([]);
    const refused = run("description.md", [], { summaryPath: "summary.md", inspect: () => ({ ...FILE, isFile: () => false }) });
    expect(refused.exit).toBe(2);
    expect(refused.summary).toEqual([]);
  });

  // With the summary variable naming a directory, the shell failed on its own
  // redirect: bash printed its diagnostic with the whole path, and the script left
  // with 1, the code for an empty description.
  test("that cannot be written is said in fixed words, and the verdict stands", () => {
    const workspace = mkdtempSync(join(tmpdir(), "iso-24495-PRIVATE-summary-"));
    try {
      const description = join(workspace, "description.md");
      writeFileSync(description, "We shall pay.\n");
      const readOnly = join(workspace, "read-only.md");
      writeFileSync(readOnly, "Earlier step.\n");
      chmodSync(readOnly, 0o444);
      mkdirSync(join(workspace, "a-directory"));
      const unwritable: Array<[name: string, path: string]> = [
        ["a directory", join(workspace, "a-directory")],
        ["a file in a directory that is not there", join(workspace, "missing", "summary.md")],
        ["a file that may not be written", readOnly],
      ];
      for (const [name, summary] of unwritable) {
        const stdout: string[] = [];
        const stderr: string[] = [];
        const exit = runCli(["bun", "cli", description], (text) => stdout.push(text), (text) => stderr.push(text),
          realDependencies(ROOT, summary));
        expect(exit, name).toBe(0);
        expect(stdout.join("\n"), name).toContain("The audit reported 1 finding.");
        expect(stderr, name).toEqual([
          `The step summary named by GITHUB_STEP_SUMMARY, a path ${summary.length} characters long, could not be written. The result above is complete without it.`,
        ]);
        expect(stderr.join("").includes("PRIVATE"), name).toBe(false);
      }
      expect(readFileSync(readOnly, "utf8")).toBe("Earlier step.\n");
      chmodSync(readOnly, 0o644);

      // An empty description is still exit 1 when its summary cannot be written.
      writeFileSync(description, " \n");
      expect(runCli(["bun", "cli", description], () => {}, () => {}, realDependencies(ROOT, join(workspace, "a-directory")))).toBe(1);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });
});

describe("the real file system", () => {
  test("a real file is read, audited with the acronyms of this repository, and added to a real summary", () => {
    const workspace = mkdtempSync(join(tmpdir(), "iso-24495-description-"));
    try {
      const description = join(workspace, "description.md");
      writeFileSync(description, "Use the SDK here.\n\nThe tenant shall vacate.\n");
      const summary = join(workspace, "summary.md");
      writeFileSync(summary, "Earlier step.\n");
      const stdout: string[] = [];
      expect(runCli(["bun", "cli", description], (text) => stdout.push(text), () => {}, realDependencies(ROOT, summary))).toBe(0);
      const printed = stdout.join("\n");
      expect(printed).toContain("| 3 | legalese |");
      // SDK is in .iso-24495-4/acronyms.json here, so it is not reported.
      expect(printed).not.toContain("acronym-undefined");
      expect(readFileSync(summary, "utf8")).toBe(`Earlier step.\n## Pull request description audit\n\n${stdout.join("\n\n")}\n\n`);
      // A description has no front matter, so a leading block is read as the text it is.
      writeFileSync(description, "---\nnote: We shall pay.\n---\n");
      const block: string[] = [];
      expect(runCli(["bun", "cli", description], (text) => block.push(text), () => {}, realDependencies(ROOT, undefined))).toBe(0);
      expect(block.join("\n")).toContain("| legalese |");
      // A directory and a path that names nothing are refused by the real inspection.
      const stderr: string[] = [];
      expect(runCli(["bun", "cli", workspace], () => {}, (text) => stderr.push(text), realDependencies(ROOT, undefined))).toBe(2);
      expect(runCli(["bun", "cli", join(workspace, "gone.md")], () => {}, (text) => stderr.push(text), realDependencies(ROOT, undefined))).toBe(2);
      expect(stderr.map((line) => line.replace(/^.*long, /, ""))).toEqual(["names a directory, where a file is needed.", "names no file to read."]);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });
});

// The path was inspected by one call and read by another. A file swapped for a link
// between the two would have been read through the link, and the check would have
// audited a file nobody named. The file is now opened once: what the open handle is
// gets inspected, it is held against what the path names, and the text is read from
// that handle. So the thing inspected is the thing read.
describe("the file is opened once, and what was opened is what is read", () => {
  const refused = "what was opened is not the regular file the path names";
  test("a regular file is opened once, inspected by its handle, and read from that handle", () => {
    expect(reading(kind(5), kind(5))).toEqual({
      text: "the text",
      thrown: null,
      calls: ["open a.md", "ofHandle 7", "ofPath a.md", "read 7", "close 7"],
    });
  });

  test("a handle that is not the file the path names is not read", () => {
    // The path named a link when it was opened, and names another file now.
    for (const [name, handle, path] of [
      ["another file", kind(5), kind(6)],
      ["a file of the same number on another volume", kind(5, 1), kind(5, 2)],
      ["a link", kind(5), kind(5, 1, false, true)],
      ["a link that says it is a file", kind(5), kind(5, 1, true, true)],
      ["a directory, opened", kind(5, 1, false), kind(5, 1, false)],
      ["something that is no file", kind(5, 1, false), kind(5)],
    ] as Array<[string, Kind, Kind]>) {
      const result = reading(handle, path);
      expect(message(result.thrown), name).toBe(refused);
      expect(result.text, name).toBeNull();
      expect(result.calls.some((call) => call.startsWith("read")), name).toBe(false);
      expect(result.calls.at(-1), name).toBe("close 7");
    }
  });

  test("a link refused where the system can refuse one at open, and every other failure, is thrown as it came", () => {
    const loop = reading(kind(5), kind(5), {
      open: () => {
        throw failure("ELOOP");
      },
    });
    expect(message(loop.thrown)).toBe(refused);
    expect(loop.calls).toEqual([]);
    const missing = reading(kind(5), kind(5), {
      open: () => {
        throw failure("ENOENT");
      },
    });
    expect((missing.thrown as NodeJS.ErrnoException).code).toBe("ENOENT");
    // A read that fails still closes what was opened.
    const unread = reading(kind(5), kind(5), {
      read: () => {
        throw failure("EIO");
      },
    });
    expect((unread.thrown as NodeJS.ErrnoException).code).toBe("EIO");
    expect(unread.calls.at(-1)).toBe("close 7");
    // So does a path that has gone by the time it is asked what it is.
    const gone = reading(kind(5), kind(5), {
      ofPath: () => {
        throw failure("ENOENT");
      },
    });
    expect((gone.thrown as NodeJS.ErrnoException).code).toBe("ENOENT");
    expect(gone.calls.at(-1)).toBe("close 7");
  });

  test("on the real file system: a file is read, a second name for it is read, and a directory and a link are not", () => {
    const workspace = mkdtempSync(join(tmpdir(), "iso-24495-opened-"));
    try {
      const file = join(workspace, "description.md");
      writeFileSync(file, "We shall pay.\n");
      expect(readRegularFile(file)).toBe("We shall pay.\n");
      // A hard link is the same file under a second name, and is no link to follow.
      linkSync(file, join(workspace, "second.md"));
      expect(readRegularFile(join(workspace, "second.md"))).toBe("We shall pay.\n");
      mkdirSync(join(workspace, "a-directory"));
      // A directory can be opened, so it is the handle that says it is no file. The
      // command reads through the same function, and so says the same.
      expect(() => readRegularFile(join(workspace, "a-directory"))).toThrow(refused);
      expect(() => realDependencies(ROOT, undefined).readText(join(workspace, "a-directory"))).toThrow(refused);
      expect(realDependencies(ROOT, undefined).readText(file)).toBe(readRegularFile(file));
      expect(() => readRegularFile(join(workspace, "nothing.md"))).toThrow();
      // The command says the same of a file replaced under it as of one it cannot read.
      const stderr: string[] = [];
      const swapped = { ...realDependencies(ROOT, undefined), inspect: () => FILE };
      expect(runCli(["bun", "cli", join(workspace, "a-directory")], () => {}, (text) => stderr.push(text), swapped)).toBe(2);
      expect(stderr).toEqual([
        `The path given as the first argument, ${join(workspace, "a-directory").length} characters long, names a file that exists but cannot be read.`,
      ]);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  test.skipIf(!CAN_MAKE_LINKS)("on the real file system: a symbolic link to a file is not read", () => {
    const workspace = mkdtempSync(join(tmpdir(), "iso-24495-opened-"));
    try {
      const file = join(workspace, "description.md");
      writeFileSync(file, "We shall pay.\n");
      symlinkSync(file, join(workspace, "link.md"), "file");
      expect(() => readRegularFile(join(workspace, "link.md"))).toThrow(refused);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  // The comparison in readRegularFile refuses a link on every system, so a test through
  // it still passes with the no-follow flag taken off the open. This asks the open call
  // alone. Windows has no such flag, so there the test is skipped. Issue 55.
  test.skipIf(!CAN_MAKE_LINKS || constants.O_NOFOLLOW === undefined)("on a system that can refuse a link at open, the open refuses one", () => {
    const workspace = mkdtempSync(join(tmpdir(), "iso-24495-opened-"));
    try {
      const file = join(workspace, "description.md");
      writeFileSync(file, "We shall pay.\n");
      symlinkSync(file, join(workspace, "link.md"), "file");
      expect(errorCodeOfOpening(join(workspace, "link.md"))).toBe("ELOOP");
      expect(errorCodeOfOpening(file)).toBeNull();
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  // A named pipe opened to read waits for something to write to it, and the check writes
  // nothing. One swapped in for the file between the inspection and the open held the
  // check for ever. Windows has no named pipe in its file system. Issue 52.
  test.skipIf(process.platform === "win32")("on the real file system: a named pipe is refused at once, not waited on", () => {
    const workspace = mkdtempSync(join(tmpdir(), "iso-24495-opened-"));
    try {
      const pipe = join(workspace, "description.md");
      expect(Bun.spawnSync(["mkfifo", pipe]).exitCode).toBe(0);
      // In a second process, because an open that waits holds the whole of this one,
      // and no test timeout could end it. A wait shows as that process being stopped.
      const probe = join(workspace, "probe.ts");
      writeFileSync(probe, [
        `import { readRegularFile } from ${JSON.stringify(join(import.meta.dir, "..", "audit-pull-request-text.ts"))};`,
        "try {",
        `  readRegularFile(${JSON.stringify(pipe)});`,
        "  process.stdout.write(\"read\");",
        "} catch (error) {",
        "  process.stdout.write((error as Error).message);",
        "}",
      ].join("\n"));
      const result = Bun.spawnSync([process.execPath, probe], { timeout: 10000 });
      expect(result.exitedDueToTimeout).toBeFalsy();
      expect(result.stdout.toString()).toBe(refused);
      expect(result.exitCode).toBe(0);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });
});

/**
 * Whether this account may make a symbolic link to a file, found by making one in a
 * folder of its own and removing the folder.
 */
function canMakeSymbolicLink(): boolean {
  const workspace = mkdtempSync(join(tmpdir(), "iso-24495-link-probe-"));
  try {
    writeFileSync(join(workspace, "file.md"), "");
    symlinkSync(join(workspace, "file.md"), join(workspace, "link.md"), "file");
    return true;
  } catch {
    return false;
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

/**
 * The code the real open call fails with for the path, or null where it opens. A
 * handle that opens is closed at once.
 */
function errorCodeOfOpening(path: string): unknown {
  try {
    REAL_FILES.close(REAL_FILES.open(path));
    return null;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code;
  }
}

/**
 * A stand-in for a file system call that finds no file at the path.
 *
 * @returns A function that throws an `Error` saying that no file is at the path.
 */
function missingFileThrower(path: string): () => never {
  return () => {
    throw new Error(`ENOENT: no such file or directory, open '${path}'`);
  };
}

/** What a handle or a path is found to be, as far as the reading asks. */
interface Kind { isFile(): boolean; isSymbolicLink(): boolean; dev: bigint; ino: bigint }

/** A thing on disk with the given inode and device, a file and no link unless told. */
function kind(ino: number, dev = 1, file = true, link = false): Kind {
  return { isFile: () => file, isSymbolicLink: () => link, dev: BigInt(dev), ino: BigInt(ino) };
}

/** Reads through calls that stand in for the file system, and lists the calls made. */
function reading(handle: Kind, path: Kind, replace: Partial<FileCalls> = {}): { text: string | null; thrown: unknown; calls: string[] } {
  const calls: string[] = [];
  const files: FileCalls = {
    open: (asked) => {
      calls.push(`open ${asked}`);
      return 7;
    },
    ofHandle: (asked) => {
      calls.push(`ofHandle ${asked}`);
      return handle;
    },
    ofPath: (asked) => {
      calls.push(`ofPath ${asked}`);
      return path;
    },
    read: (asked) => {
      calls.push(`read ${asked}`);
      return "the text";
    },
    close: (asked) => {
      calls.push(`close ${asked}`);
    },
    ...replace,
  };
  try {
    return { text: readRegularFile("a.md", files), thrown: null, calls };
  } catch (error) {
    return { text: null, thrown: error, calls };
  }
}

/** The message of a value that was thrown, read as an `Error`. */
function message(thrown: unknown): string {
  return (thrown as Error).message;
}

/** A file system error with the given code, and a message holding a secret. */
function failure(code: string): Error {
  return Object.assign(new Error(`${code}: hunter2`), { code });
}

describe("a description whose code blocks may be read differently from CommonMark", () => {
  test("is set aside by name, not reported as clean, and does not block", () => {
    const workspace = mkdtempSync(join(tmpdir(), "pr-set-aside-"));
    try {
      const description = join(workspace, "description.md");
      writeFileSync(description, "# T\n\n<!-- c -->~~~\n\n~~~\n\nWe did this in order to help.\n");
      const stdout: string[] = [];
      expect(runCli(["bun", "cli", description], (text) => stdout.push(text), () => {}, realDependencies(ROOT, undefined))).toBe(0);
      const printed = stdout.join("\n");
      expect(printed).toContain("set aside, because its code blocks may be read differently from CommonMark");
      expect(printed).toContain("The description was not checked");
      expect(printed).not.toContain("Finding count");
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });
});
