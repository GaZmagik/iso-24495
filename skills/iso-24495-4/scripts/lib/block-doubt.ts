import { frontMatterRange, toLines, type Reading } from "./parse.ts";
import { safePath } from "./safe-text.ts";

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
/** The start tag of a raw element, whose content CommonMark keeps as written. Group 1 is its name. */
const RAW_OPEN = /<(pre|script|style|textarea)(?![A-Za-z0-9-])/i;
/** Any raw element's end tag written exactly, where CommonMark ends the HTML block. */
const ANY_RAW_CLOSE = /<\/(?:pre|script|style|textarea)>/i;
/** Each raw element's own end tag, spaced or not, where `parse.ts` ends it. */
const OWN_RAW_CLOSE: Readonly<Record<string, RegExp>> = {
  pre: /<\/pre\s*>/i, script: /<\/script\s*>/i, style: /<\/style\s*>/i, textarea: /<\/textarea\s*>/i,
};

/** A reason to print beside each document that `blocksInDoubt` names. */
export const SET_ASIDE_REASON = "set aside, because its code blocks may be read differently from CommonMark";

/** The warning an audit prints for a document it set aside, with the path made safe to print. */
export function setAsideWarning(path: string): string {
  return `warning: ${SET_ASIDE_REASON}: ${safePath(path)}`;
}

/**
 * Whether `parse.ts` and CommonMark may disagree about where this
 * document's code blocks are, for one of three known reasons.
 *
 * - A fence run follows the end of a comment, a processing instruction or a
 *   declaration on the same line, such as `<!-- c -->~~~`. `parse.ts` sets
 *   the comment aside and reads a fence. CommonMark keeps the whole line in
 *   the HTML block, so the fences after it pair the other way round.
 * - Front matter is read and holds a line shaped like a fence. CommonMark
 *   has no front matter, so it reads that line as a fence that runs on into
 *   the document.
 * - A raw element such as `<pre>` meets the end tag of another raw element,
 *   such as `</style>`, or its own end tag with space before the `>`.
 *   CommonMark ends the HTML block at any of the four end tags written
 *   exactly. `parse.ts` holds the element open to its own end tag, spaced
 *   or not. A fence between the two ends is read by one and not the other.
 *
 * It matches more than these two forms, so it can cost findings, but it
 * never decides that a document is safe when one of the forms is present.
 * A fence after `-->`, `--!>` or `?>` counts anywhere, even in code. A fence
 * after `>` counts once any declaration or processing instruction has
 * opened earlier in the text, which includes a quoted fence below one, even
 * in code. A fence-shaped line counts
 * anywhere in the front matter, even where CommonMark would read it as
 * text or pair it inside the block.
 *
 * Each line is read once, so the time grows with the length of the text.
 *
 * @param text The whole document.
 * @param reading `frontMatter` set to false means a leading "---" block is
 *     text, as the rules then read it, so its lines are not front matter.
 * @returns True when either form is present.
 */
export function blocksInDoubt(text: string, reading: Reading = {}): boolean {
  const lines = toLines(text);
  if (reading.frontMatter !== false) {
    const range = frontMatterRange(lines);
    if (range !== null && lines.slice(range.start + 1, range.end).some(line => FENCE_SHAPED.test(line))) return true;
  }
  let angleClosed = false;
  // The raw element held open, by its name in lower case, or null.
  let raw: string | null = null;
  for (const line of lines) {
    let rest = line;
    if (raw === null) {
      const opening = RAW_OPEN.exec(line);
      if (opening !== null) {
        raw = (opening[1] ?? "").toLowerCase();
        rest = line.slice(opening.index);
      }
    }
    // Each reader ends the element at the end of a line: CommonMark at the
    // first line holding any exact end tag, parse.ts at the first holding its own.
    const own = raw === null ? undefined : OWN_RAW_CLOSE[raw];
    if (own !== undefined) {
      const ownEnds = own.test(rest);
      if (ownEnds !== ANY_RAW_CLOSE.test(rest)) return true;
      if (ownEnds) raw = null;
    }
    if (FENCE_AFTER_CLOSE.test(line)) return true;
    const opened = angleClosed ? 0 : line.search(ANGLE_CLOSED_OPEN);
    if (opened !== -1) {
      angleClosed = true;
      if (FENCE_AFTER_ANGLE.test(line.slice(opened))) return true;
    }
  }
  return false;
}
