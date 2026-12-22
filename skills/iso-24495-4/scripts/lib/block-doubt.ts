import { frontMatterRange, holdsMarkupAfterMarkup, toLines, type Reading } from "./parse.ts";
import { safePath } from "./safe-text.ts";
import { itemAt } from "./item-at.ts";

/**
 * The end of a comment, then a fence run. `parse.ts` also ends a comment at
 * `--!>`, and `?>` is the end CommonMark gives a processing instruction.
 */
const FENCE_AFTER_CLOSE = /(?:-->|--!>|\?>)[ \t]*(?:`{3,}|~{3,})/;
/**
 * Any `>`, then a fence run. `parse.ts` ends a declaration and a processing
 * instruction at the first `>`, so this is read once either has opened.
 */
const FENCE_AFTER_ANGLE = />[ \t]*(?:`{3,}|~{3,})/;
/** The start of a declaration, such as `<!DOCTYPE` in either letter case, or of a processing instruction. */
const ANGLE_CLOSED_OPEN = /<![A-Za-z]|<\?/;
/** A line shaped like a fence, however far it stands in. */
const FENCE_SHAPED = /^[ \t]*(?:`{3,}|~{3,})/;
/**
 * A start or end tag of a raw element, whose content CommonMark keeps as
 * written. Group 1 is the slash of an end tag, group 2 the name, and group 3
 * what closes an end tag: `>` alone, or space and then `>`.
 */
const RAW_TAG = /<(\/?)(pre|script|style|textarea)(?![A-Za-z0-9-])(\s*>)?/gi;

/** A reason to print beside each document that `blocksInDoubt` names. */
export const SET_ASIDE_REASON = "set aside, because its structure may be read differently from CommonMark";

/** The warning an audit prints for a document it set aside, with the path made safe to print. */
export function setAsideWarning(path: string): string {
  return `warning: ${SET_ASIDE_REASON}: ${safePath(path)}`;
}

/**
 * Whether this document holds one of four conditions, each a known way for
 * `parse.ts` to read its structure differently from CommonMark or a browser.
 * The first three read the text alone: none depends on what earlier text
 * would make code or an open element, so a line added before a document can
 * name it but never clear it. The one exception is front
 * matter: a line before it stops it being front matter, for both readers.
 * It does not find every
 * difference between the two readers (issue 95 lists others).
 *
 * - A fence run follows `-->`, `--!>` or `?>` on a line, or follows `>`
 *   on a line at or after the first `<!` and letter, or `<?`, anywhere in
 *   the text. So a comment, instruction or declaration such as
 *   `<!-- c -->~~~` is caught: `parse.ts` sets the markup aside and reads
 *   a fence, while CommonMark keeps the line in the HTML block.
 * - Front matter is read and holds a line shaped like a fence, however far
 *   it stands in. CommonMark has no front matter, so it may read that line
 *   as a fence.
 * - Some raw element start tag, such as `<pre>`, wherever it stands: the
 *   first line after it holding any raw element's exact end tag is not the
 *   first line holding its own end tag, spaced or not. Either may be
 *   missing. CommonMark ends the HTML block at the first, and `parse.ts`
 *   at the second.
 * - The text a comment, instruction, declaration or CDATA section leaves in
 *   its HTML block holds a tag or further markup, such as
 *   `<!-- c -->See <span hidden>this</span>`. A browser can hide or show
 *   that text in ways `parse.ts` does not follow. This one asks `parse.ts`,
 *   so only lines it reads as that HTML block count, never code.
 *
 * Each condition is broader than the disagreement it stands for, so it can
 * cost findings, as with a start tag in inline code. The text is read a
 * fixed number of times, so the time grows with its length.
 *
 * @param text The whole document.
 * @param reading `frontMatter` set to false means a leading "---" block is
 *     text, as the rules then read it, so its lines are not front matter.
 * @returns True when any condition holds.
 */
export function blocksInDoubt(text: string, reading: Reading = {}): boolean {
  const lines = toLines(text);
  if (reading.frontMatter !== false) {
    const range = frontMatterRange(lines);
    if (range !== null && lines.slice(range.start + 1, range.end).some(line => FENCE_SHAPED.test(line))) return true;
  }
  if (rawEndsDiffer(lines)) return true;
  let angleClosed = false;
  for (const line of lines) {
    if (FENCE_AFTER_CLOSE.test(line)) return true;
    const opened = angleClosed ? 0 : line.search(ANGLE_CLOSED_OPEN);
    if (opened !== -1) {
      angleClosed = true;
      if (FENCE_AFTER_ANGLE.test(line.slice(opened))) return true;
    }
  }
  return mayHoldMarkupAfterMarkup(text) && holdsMarkupAfterMarkup(text, reading);
}

/**
 * Whether the text could hold markup after a comment, instruction,
 * declaration or CDATA section. Such markup follows the "<!" or "<?" that
 * opened its block, and both start with "<" and a letter, "!", "/" or "?",
 * so a text without "<!" or "<?", or with fewer than two such starts, holds
 * none. Checking this first keeps the parser, which is slow on some hostile
 * texts, away from texts that cannot hold any.
 */
function mayHoldMarkupAfterMarkup(text: string): boolean {
  if (!text.includes("<!") && !text.includes("<?")) return false;
  const start = /<[A-Za-z!/?]/g;
  return start.exec(text) !== null && start.exec(text) !== null;
}

/** One raw element tag, with the index of its line. */
interface RawTag {
  line: number;
  name: string;
  kind: "start" | "exact end" | "spaced end";
}

/**
 * Whether some raw element start tag, wherever it stands, would be ended on
 * different lines by the two readers. CommonMark ends the HTML block at the
 * first line, from the start tag on, holding any raw element's end tag
 * written exactly. `parse.ts` ends the element at the first line holding
 * its own end tag, spaced or not. Each start tag is judged by the text after
 * it alone, so text added before can name a document but never clear one.
 *
 * Every tag is gathered once, then read from the last, so the time grows
 * with the length of the text.
 */
function rawEndsDiffer(lines: readonly string[]): boolean {
  const tags: RawTag[] = [];
  for (const [index, line] of lines.entries()) {
    for (const match of line.matchAll(RAW_TAG)) {
      const name = (match[2] ?? "").toLowerCase();
      if (match[1] === "") tags.push({ line: index, name, kind: "start" });
      else if (match[3] === ">") tags.push({ line: index, name, kind: "exact end" });
      else if (match[3] !== undefined) tags.push({ line: index, name, kind: "spaced end" });
    }
  }
  // The first line after the tag being read that holds an exact end tag of
  // any raw element, and of each element's own end tag. Infinity is none.
  let anyExact = Infinity;
  const own = new Map<string, number>();
  for (let index = tags.length - 1; index >= 0; index--) {
    const tag = itemAt(tags, index);
    if (tag.kind === "start") {
      if (anyExact !== (own.get(tag.name) ?? Infinity)) return true;
      continue;
    }
    if (tag.kind === "exact end") anyExact = tag.line;
    own.set(tag.name, tag.line);
  }
  return false;
}
