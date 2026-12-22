import { readFileSync } from "node:fs";
import { join } from "node:path";
import { blocksInDoubt } from "./block-doubt.ts";
import { COMMON_WORDS } from "./lexicon.ts";
import { headings, toLines, type Reading } from "./parse.ts";
import type { Violation } from "./types.ts";

/** The name each finding of this rule carries. */
export const HEADING_ACRONYM_RULE = "heading-acronym-undefined";

/** The rule whose findings name the keys the prose already reports. */
const PROSE_RULE = "acronym-undefined";

/**
 * About how many in 100 of this rule's warnings were right when it was
 * measured, as the finding states it. The rule was frozen and run once on 63
 * held-out warnings from public READMEs and contributing guides. It kept 44,
 * and 38 of those were right: 86.4 per cent, with a 95 per cent
 * Clopper-Pearson interval of 72.7 to 94.8 per cent. Every right warning
 * concerned an acronym its readers would know. The record is
 * `check-run-1.txt` in the part I labelling folder, version 4, which is not
 * part of this repository. Any change to this rule or its list voids the
 * figure until it is measured again.
 */
export const MEASURED_RIGHT_IN_100 = 86;

/**
 * The `heading-acronym-undefined` findings: each acronym a heading uses
 * before the document explains it, which the prose rule does not already
 * report.
 *
 * It ports the frozen measurement detector, version 4, without change to
 * what it decides. Only a heading of level 2 to 6 can receive a finding.
 * Which headings are read again is judged by each one's first source line
 * alone, as `firstLineIsRead` sets out, and not by the container it sits in:
 * a "#" heading whose marks start within three spaces, and an underlined
 * heading unless a quotation or list marker starts within three spaces. So a
 * heading that continues a list item can be reported, and so can an
 * underlined heading whose marker sits four spaces into a nested list. Each
 * heading read again is read as a paragraph by the acronym reading, in a copy
 * of the text, and a key that reading reports in a heading is a candidate.
 * Every line above a heading counts as evidence that a key is explained. A
 * level-1 heading is read again too, so a key it uses first is not reported
 * in a later heading either.
 *
 * A candidate is refused when the prose findings name its key anywhere, when
 * the heading is one word, holds the key in brackets or holds two or more
 * acronyms, when the key has 5 or more letters, or when one of the gates
 * below refuses it. It is also refused when the key is not on the shipped
 * list in `known-acronyms.list`. A document `blocksInDoubt` names gives no
 * finding, nor does one where a key the prose findings name goes missing
 * from the copy.
 *
 * @param text The whole document, read as Markdown.
 * @param prose The `acronym-undefined` findings for the same text; findings
 *     of other rules are passed over.
 * @param readAcronyms The acronym reading, with the project's acronyms and
 *     the same reading of front matter as `prose`, applied to another text.
 * @param reading How front matter is read, the same as for `prose`. The block
 *     guard and the headings read the text this way too.
 * @returns One finding on the line of each reported heading, in document
 *     order. Empty when none, as for a text with no heading.
 */
export function headingAcronymViolations(
  text: string,
  prose: readonly Violation[],
  readAcronyms: (text: string) => readonly Violation[],
  reading: Reading = {},
): Violation[] {
  if (blocksInDoubt(text, reading)) return [];
  const original = prose.filter(finding => finding.rule === PROSE_RULE).map(finding => ({ key: keyOf(finding.detail), line: finding.line }));
  const result = headingAcronyms(text, original, readAcronyms, reading);
  if (result === null) return [];
  // Split as the frozen detector split it, once for every candidate.
  const lines = text.split(/\r\n|\n|\r/);
  const fires = result.hits.filter(hit => isFire(hit, original, lines, result.list));
  fires.sort((a, b) => a.headingLine - b.headingLine);
  return fires.map(hit => ({ rule: HEADING_ACRONYM_RULE, line: hit.headingLine, detail: detailOf(hit.display) }));
}

/**
 * Keys that at least 1 repository in the stored corpus defines under the
 * frozen definition screens, or that at least 40 repositories write in
 * capitals, less keys the corpus writes as an ordinary word at least twice
 * as often as in capitals. A key off this list is refused as a likely name.
 * It is frozen measurement data: its corpus of 6198 third-party documents is
 * not shipped, so it cannot be rebuilt here, and changing it voids the
 * measured figure. Its name does not end in .txt, which every audit reads
 * as a document.
 */
const KNOWN_KEYS: ReadonlySet<string> = new Set(
  readFileSync(join(import.meta.dir, "known-acronyms.list"), "utf8").split(/\r?\n/).filter(key => key.length > 0),
);

/** One heading as `headings` gives it. */
interface HeadingRow {
  level: number;
  line: number;
  text: string;
  lines: number;
  setext: boolean;
}

/** A key the acronym reading reported in a heading of the copy. */
interface AcronymHit {
  key: string;
  display: string;
  headingLine: number;
  headingText: string;
  level: number;
}

/** A key the prose findings name, and the line they name it on. */
interface ProseKey {
  key: string;
  line: number;
}

/** The detail of a finding for a key, as the heading writes it. */
function detailOf(display: string): string {
  return `heading uses "${display}" before the document explains it. Some words this check flags are names, not acronyms; when it was measured, about ${MEASURED_RIGHT_IN_100} in 100 of its warnings were right. If "${display}" is a name, leave it.`;
}

/** The key an acronym finding's detail quotes, without its dots. Empty when it quotes none. */
function keyOf(detail: string): string {
  return displayOf(detail).replaceAll(".", "");
}

/** The acronym an acronym finding's detail quotes, as written. Empty when it quotes none. */
function displayOf(detail: string): string {
  return /"([^"]+)"/.exec(detail)?.[1] ?? "";
}

/** Every heading, and the index of the title: the first heading when it is level 1, or -1. */
function headingsWithTitle(text: string, reading: Reading): { list: HeadingRow[]; title: number } {
  const list = headings(text, reading) as HeadingRow[];
  const title = list[0]?.level === 1 ? 0 : -1;
  return { list, title };
}

/** A heading's text written so that it reads as a paragraph and not as another block. */
function asParagraph(text: string): string {
  let paragraph = text.trim();
  paragraph = paragraph.replace(/^(\d{1,9})([.)])/, "$1\\$2");
  if (/^[-+*>#|=<`~_]/.test(paragraph)) paragraph = "\\" + paragraph;
  return paragraph;
}

/** A "#" heading's first source line: its "#" marks within three leading spaces. */
const HASH_HEADING_LINE = /^ {0,3}#{1,6}(?:[ \t]|$)/;

/** A quotation or list marker within three leading spaces, which stops an underlined heading. */
const MARKER_WITHIN_THREE_SPACES = /^ {0,3}(?:>|[-+*]\s|\d{1,9}[.)]\s)/;

/**
 * Whether the frozen detector reads a heading again, judged by its first
 * source line alone. A "#" heading is read when its "#" marks start within
 * three spaces, so one after a quotation or list marker is not read, nor one
 * indented by four or more spaces inside a list item. An underlined heading is
 * read unless a quotation or list marker starts within three spaces, so one
 * whose marker sits four or more spaces in, as inside a nested list, is read.
 */
function firstLineIsRead(heading: HeadingRow, first: string): boolean {
  return heading.setext ? !MARKER_WITHIN_THREE_SPACES.test(first) : HASH_HEADING_LINE.test(first);
}

/**
 * The candidates: each key the acronym reading reports in a heading read
 * as a paragraph, in a copy of the text. Each heading `firstLineIsRead`
 * accepts is read again, whatever its level, so the title is too; the title
 * and any other level-1 heading give no candidate. Every other line, a
 * skipped heading included, is copied as it is and still counts as evidence.
 *
 * @returns The candidates and every heading, or null when a key the prose
 *     findings name is missing from the copy, so the document is dropped.
 */
function headingAcronyms(
  text: string,
  original: readonly ProseKey[],
  readAcronyms: (text: string) => readonly Violation[],
  reading: Reading,
): { hits: AcronymHit[]; list: HeadingRow[] } | null {
  const source = toLines(text);
  const { list, title } = headingsWithTitle(text, reading);
  const startAt = new Map<number, { heading: HeadingRow; index: number }>();
  list.forEach((heading, index) => {
    // Never undefined: the parser numbers each heading by a line of this same split.
    const first = source[heading.line - 1] ?? "";
    if (firstLineIsRead(heading, first)) startAt.set(heading.line, { heading, index });
  });
  const copy: string[] = [];
  const copyToHeading = new Map<number, { heading: HeadingRow; index: number }>();
  for (let i = 0; i < source.length; i++) {
    const entry = startAt.get(i + 1);
    if (entry === undefined) {
      // Never undefined: i stays below the split's length.
      copy.push(source[i] ?? "");
      continue;
    }
    copy.push("");
    copy.push(asParagraph(entry.heading.text));
    copyToHeading.set(copy.length, entry);
    copy.push("");
    if (entry.heading.setext) i += entry.heading.lines;
  }
  const copied = readAcronyms(copy.join("\n")).filter(finding => finding.rule === PROSE_RULE);
  const copiedKeys = new Set(copied.map(finding => keyOf(finding.detail)));
  if (original.some(entry => !copiedKeys.has(entry.key))) return null;
  const hits: AcronymHit[] = [];
  for (const finding of copied) {
    const entry = copyToHeading.get(finding.line);
    if (entry === undefined || entry.index === title) continue;
    const heading = entry.heading;
    hits.push({ key: keyOf(finding.detail), display: displayOf(finding.detail), headingLine: heading.line, headingText: heading.text, level: heading.level });
  }
  return { hits, list };
}

// The version 2 refusals. Wording in the frozen rule governs.
const SHIPPED_ALLOWLIST = new Set([
  "KG", "KM", "CM", "MM", "MB", "GB", "KB", "TB", "PDF", "URL", "HTML", "TV", "PIN",
  "UN", "USA", "ISO", "AI", "API", "CLI", "JSON", "HTTP", "HTTPS", "SSH", "MIT",
  "OK", "ID", "AM", "PM",
]);
const EVERYDAY_ADDITIONS = new Set(["FAQ", "USB", "PC", "DVD", "GPS", "UK", "US", "EU", "CEO"]);
const ACRONYM_SHAPE = /\b[A-Z]{2,6}\b/g;
const SMALL_WORDS = new Set(["a", "an", "and", "for", "in", "of", "on", "the", "to"]);
const AUXILIARY_VERBS = new Set([
  "CAN", "MAY", "MUST", "WILL", "IS", "ARE", "WAS", "WERE", "BE", "DO", "DOES", "DID",
  "HAS", "HAVE", "HAD",
]);

/**
 * Whether a candidate survives every refusal, and so is reported.
 *
 * Every refusal is a test with no side effect, so their order cannot change
 * the answer. The frozen detector tested the shipped list last. Here the
 * tests of the heading alone come first, then the list, and the tests that
 * scan the document come last, so a document of many unlisted keys is not
 * scanned once for each.
 */
function isFire(hit: AcronymHit, original: readonly ProseKey[], lines: readonly string[], list: readonly HeadingRow[]): boolean {
  const head = hit.headingText;
  const key = hit.key;
  if (hit.level < 2 || hit.level > 6) return false;
  if (EVERYDAY_ADDITIONS.has(key)) return false;
  if (original.some(entry => entry.key === key)) return false;
  if (headingWordsOf(head).length < 2) return false;
  if (new RegExp("\\(\\s*['\"\\u201c\\u2018]?\\s*" + escapeRe(key) + "\\b").test(head)) return false;
  const distinct = new Set([...head.matchAll(ACRONYM_SHAPE)].map(match => match[0]).filter(token => !SHIPPED_ALLOWLIST.has(token)));
  if (distinct.size > 1) return false;
  if (key.length > 4) return false;
  if (gateHeadingSelfExpansion(head, key)) return false;
  if (gatePrefixLabel(head, key)) return false;
  if (gateSlashItem(head, key)) return false;
  if (gateAuxiliaryMedial(head, key)) return false;
  if (gateTwoWordNamePhrase(head, key)) return false;
  if (gateKeyColonMid(head, key)) return false;
  if (!KNOWN_KEYS.has(key)) return false;
  if (list.some(heading => heading.line < hit.headingLine && gateHeadingSelfExpansion(heading.text, key))) return false;
  if (gateDirectoryTemplate(list, hit)) return false;
  if (fixedDefinedAtOrBefore(lines, key, hit.headingLine)) return false;
  if (gateNonLatinGloss(lines, key, hit.headingLine)) return false;
  return !gateMarkupOnly(lines, key, hit.headingLine);
}

/** The initials of the words, keeping or dropping the small words, in capitals. */
function initialsOf(words: readonly string[], keepSmall: boolean): string {
  return words
    .filter(word => keepSmall || !SMALL_WORDS.has(word.toLowerCase()))
    .map(word => word.charAt(0).toUpperCase())
    .join("");
}

/** The runs of Latin letters in a text. */
function wordsOf(text: string): string[] {
  return text.match(/[A-Za-z]+/g) ?? [];
}

/** The words of a heading as the one-word refusal and gates 11 and 14 count them: Latin letters, with a hyphen kept inside a word. Empty when it has none. */
function headingWordsOf(head: string): string[] {
  return head.match(/[A-Za-z][A-Za-z-]*/g) ?? [];
}

/** The words of a text, where a hyphen splits a word in two. */
function hyphenWordsOf(text: string): string[] {
  const out: string[] = [];
  for (const word of text.match(/[A-Za-z]+(?:-[A-Za-z]+)*/g) ?? []) {
    out.push(...word.split("-"));
  }
  return out;
}

/** Whether a run of words spells the key, keeping the small words or, when that leaves one word a letter, dropping them. */
function sequenceSpells(sequence: readonly string[], key: string): boolean {
  if (initialsOf(sequence, true) === key) return true;
  const nonSmall = sequence.filter(word => !SMALL_WORDS.has(word.toLowerCase()));
  return nonSmall.length === key.length && initialsOf(nonSmall, false) === key;
}

/** Whether any run of key.length to key.length + 2 words spells the key. */
function anySequenceSpells(words: readonly string[], key: string): boolean {
  for (let length = key.length; length <= Math.min(words.length, key.length + 2); length++) {
    for (let i = 0; i + length <= words.length; i++) {
      if (sequenceSpells(words.slice(i, i + length), key)) return true;
    }
  }
  return false;
}

/** A text written so that a regular expression matches it literally. */
function escapeRe(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The fixed definition screens A to D. Whether a line numbered 1 to the
 * heading's holds an expansion before the key in brackets, or the key
 * before a bracketed expansion; or, over those lines joined, a bracketed
 * span holding the key after words that spell it, or the key with a colon
 * or semicolon before words that spell it.
 */
function fixedDefinedAtOrBefore(lines: readonly string[], key: string, headingLine: number): boolean {
  const upto = Math.min(headingLine, lines.length);
  const bracketKey = new RegExp("\\(\\s*['\"\\u201c\\u2018]?\\s*" + escapeRe(key) + "\\s*['\"\\u201d\\u2019]?\\s*\\)", "g");
  const keyBracket = new RegExp("\\b" + escapeRe(key) + "\\b([^()\\n]{0,24})\\(([^)]{1,120})\\)", "g");
  for (const line of lines.slice(0, upto)) {
    bracketKey.lastIndex = 0;
    for (let match = bracketKey.exec(line); match !== null; match = bracketKey.exec(line)) {
      const before = wordsOf(line.slice(0, match.index));
      if (initialsOf(before.slice(-key.length), true) === key) return true;
      const nonSmall = before.filter(word => !SMALL_WORDS.has(word.toLowerCase()));
      if (initialsOf(nonSmall.slice(-key.length), false) === key) return true;
    }
    keyBracket.lastIndex = 0;
    for (let match = keyBracket.exec(line); match !== null; match = keyBracket.exec(line)) {
      // Never undefined: both groups take part in every match, empty at least.
      if (wordsOf(match[1] ?? "").length > 2) continue;
      const inside = wordsOf(match[2] ?? "");
      if (initialsOf(inside, true) === key) return true;
      if (initialsOf(inside, false) === key) return true;
    }
  }
  // Screens C and D read the same lines with line breaks as spaces, so a
  // definition wrapped across lines counts.
  const joined = lines.slice(0, upto).join(" ").replace(/\s+/g, " ");
  const spanRe = /\(([^)]{0,160})\)/g;
  for (let match = spanRe.exec(joined); match !== null; match = spanRe.exec(joined)) {
    // Never undefined: the group takes part in every match, empty at least.
    const insideWords = hyphenWordsOf(match[1] ?? "");
    const at = insideWords.findIndex(word => word.toUpperCase() === key);
    if (at === -1) continue;
    // The frozen detector also tried the last key.length + 2 words here. That
    // run is one of those anySequenceSpells tries, or too short to spell the
    // key, so it is left out.
    if (anySequenceSpells(insideWords.slice(0, at), key)) return true;
    const before = hyphenWordsOf(joined.slice(Math.max(0, match.index - 200), match.index));
    if (sequenceSpells(before.slice(-key.length), key)) return true;
    const nonSmall = before.filter(word => !SMALL_WORDS.has(word.toLowerCase()));
    if (sequenceSpells(nonSmall.slice(-key.length), key)) return true;
  }
  const colonRe = new RegExp("\\b" + escapeRe(key) + "\\b\\s*[:;\\uFF1A\\uFF1B]\\s*", "g");
  for (let match = colonRe.exec(joined); match !== null; match = colonRe.exec(joined)) {
    const after = hyphenWordsOf(joined.slice(match.index + match[0].length, match.index + match[0].length + 120));
    for (let length = key.length; length <= Math.min(after.length, key.length + 2); length++) {
      if (sequenceSpells(after.slice(0, length), key)) return true;
    }
  }
  // The bracket patterns again on the joined lines catch a bracketed
  // expansion or a bracketed key split across a line break.
  bracketKey.lastIndex = 0;
  for (let match = bracketKey.exec(joined); match !== null; match = bracketKey.exec(joined)) {
    const before = hyphenWordsOf(joined.slice(Math.max(0, match.index - 200), match.index));
    if (sequenceSpells(before.slice(-key.length), key)) return true;
    const nonSmall = before.filter(word => !SMALL_WORDS.has(word.toLowerCase()));
    if (sequenceSpells(nonSmall.slice(-key.length), key)) return true;
  }
  keyBracket.lastIndex = 0;
  for (let match = keyBracket.exec(joined); match !== null; match = keyBracket.exec(joined)) {
    // Never undefined: both groups take part in every match, empty at least.
    if (wordsOf(match[1] ?? "").length > 2) continue;
    if (sequenceSpells(hyphenWordsOf(match[2] ?? ""), key)) return true;
  }
  return false;
}

/** Gate 8: the heading's own words, between its uses of the key, spell the key. */
function gateHeadingSelfExpansion(head: string, key: string): boolean {
  let current: string[] = [];
  const segments: string[][] = [current];
  for (const word of hyphenWordsOf(head)) {
    if (word.toUpperCase() === key) {
      current = [];
      segments.push(current);
    } else {
      current.push(word);
    }
  }
  return segments.some(segment => anySequenceSpells(segment, key));
}

/** Gate 9: the key opens the heading as a label, before a colon, semicolon, bar, comma, spaced dash or spaced slash. */
function gatePrefixLabel(head: string, key: string): boolean {
  const match = /^[^\p{L}]*?([A-Za-z]+(?:\.[A-Za-z]\.?)*)/u.exec(head);
  // No match when a letter of another script comes before the first Latin
  // word. The group is never undefined when there is a match.
  if (!match || (match[1] ?? "").replaceAll(".", "").toUpperCase() !== key) return false;
  const rest = head.slice(match[0].length);
  return /^\s*[:;|,\uFF1A\uFF1B]/.test(rest) || /^\s+[-\u2013\u2014]\s/.test(rest) || /^\s*\/\s/.test(rest);
}

/** Gate 10: the key is one item of a list split by slashes. */
function gateSlashItem(head: string, key: string): boolean {
  if (!head.includes("/")) return false;
  return head.split("/").some(item => {
    const words = wordsOf(item).map(word => word.toUpperCase());
    return words.length === 1 && words[0] === key;
  });
}

/** Gate 11: the key is an auxiliary verb in capitals between two lower-case words. */
function gateAuxiliaryMedial(head: string, key: string): boolean {
  if (!AUXILIARY_VERBS.has(key)) return false;
  const words = headingWordsOf(head);
  // Never undefined: i - 1 and i + 1 stay inside the words.
  for (let i = 1; i + 1 < words.length; i++) {
    if (words[i] === key && /^[a-z][a-z-]*$/.test(words[i - 1] ?? "") && /^[a-z][a-z-]*$/.test(words[i + 1] ?? "")) return true;
  }
  return false;
}

/** A heading split at its first spaced dash, or null when it has none or a side is empty. */
function splitDash(text: string): { before: string; after: string } | null {
  const match = /\s[-\u2013\u2014]\s/.exec(text);
  if (!match) return null;
  const before = text.slice(0, match.index).trim();
  const after = text.slice(match.index + match[0].length).trim();
  return before && after ? { before, after } : null;
}

/** Gate 13: the heading opens with the key before a dash, and 3 or more headings of its level share what follows the dash. */
function gateDirectoryTemplate(list: readonly HeadingRow[], hit: AcronymHit): boolean {
  const mine = splitDash(hit.headingText);
  if (!mine) return false;
  const first = hyphenWordsOf(mine.before)[0];
  if (!first || first.toUpperCase() !== hit.key) return false;
  let count = 0;
  for (const heading of list) {
    if (heading.level !== hit.level) continue;
    const parts = splitDash(heading.text);
    if (parts && parts.after === mine.after) count++;
  }
  return count >= 3;
}

/** Gate 14: the heading is two words, a capitalised word that is not a common word and then the key. */
function gateTwoWordNamePhrase(head: string, key: string): boolean {
  const words = headingWordsOf(head);
  if (words.length !== 2) return false;
  if (words[1] !== key) return false;
  // Never undefined: there are two words.
  const first = words[0] ?? "";
  return /^[A-Z][a-z]{2,}$/.test(first) && !COMMON_WORDS.has(first.toLowerCase());
}

/**
 * Gate 18: on a line up to and including the heading, the key opens a round
 * bracket, ASCII or full width, straight after a letter of a non-Latin
 * script, which says what the key is.
 */
function gateNonLatinGloss(lines: readonly string[], key: string, headingLine: number): boolean {
  const before = lines.slice(0, headingLine).join("\n");
  const glossed = new RegExp("(\\p{L})\\s*[(\\uFF08]\\s*" + escapeRe(key) + "(?![A-Za-z])", "gu");
  for (const match of before.matchAll(glossed)) {
    // Never undefined: the group takes part in every match.
    if (!/[A-Za-z]/.test(match[1] ?? "")) return true;
  }
  return false;
}

/**
 * Gate 19: in the heading the key is followed at once by a colon or
 * semicolon, after a letter: an error message or a trailing label.
 */
function gateKeyColonMid(head: string, key: string): boolean {
  const match = new RegExp("(?<![A-Za-z])" + escapeRe(key) + "[:;\\uFF1A\\uFF1B]").exec(head);
  return match !== null && /\p{L}/u.test(head.slice(0, match.index));
}

/**
 * Gate 21: on the raw heading line, every use of the key sits inside image
 * alternative text, a link destination or an HTML tag, as in a badge row.
 */
function gateMarkupOnly(lines: readonly string[], key: string, headingLine: number): boolean {
  // Never undefined: the parser numbers the heading by a line of the same
  // text, and dropping a byte order mark keeps the count of lines.
  const raw = lines[headingLine - 1] ?? "";
  const use = new RegExp("(?<![A-Za-z])" + escapeRe(key) + "(?![A-Za-z])");
  const visible = raw.replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\]\([^)]*\)/g, "]").replace(/<[^>]*>/g, " ");
  return use.test(raw) && !use.test(visible);
}
