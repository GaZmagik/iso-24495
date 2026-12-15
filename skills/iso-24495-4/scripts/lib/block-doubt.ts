import { frontMatterCarriesBlock, structure, toLines, type Reading } from "./parse.ts";
import { safePath } from "./safe-text.ts";
import { itemAt } from "./item-at.ts";

/**
 * A start or end tag of a raw element, whose content CommonMark keeps as
 * written. Group 1 is the slash of an end tag, group 2 the name, and group 3
 * what closes an end tag: `>` alone, or space and then `>`.
 */
const RAW_TAG = /<(\/?)(pre|script|style|textarea)(?![A-Za-z0-9-])(\s*>)?/gi;

/**
 * A tag at the start of a line, after any container markers, whose name is
 * followed by a space that is white space to JavaScript and not to
 * CommonMark, such as a no-break space. Group 1 is the line up to the
 * space. commonmark.js reads an HTML block there, and Bun's renderer and
 * `parse.ts` follow the specification and do not.
 */
const TAG_BEFORE_OTHER_SPACE = /^([ \t>*+\d.)-]*<\/?[A-Za-z][A-Za-z0-9-]*)[^\S \t\n\v\f\r]/m;

/** A line shaped like a fence, which one reading hides and the other keeps as HTML text. */
const FENCE_SHAPED = /^[ \t>*+\d.)-]*(?:`{3,}|~{3,})/;

/** A reason to print beside each document that `blocksInDoubt` names. */
export const SET_ASIDE_REASON = "set aside, because its code blocks may be read differently from CommonMark";

/** The warning an audit prints for a document it set aside, with the path made safe to print. */
export function setAsideWarning(path: string): string {
  return `warning: ${SET_ASIDE_REASON}: ${safePath(path)}`;
}

/**
 * Whether this document holds a condition on its plain text known to make
 * `parse.ts` and CommonMark read its blocks differently. There are three.
 *
 * - Some raw element start tag, such as `<pre>`, wherever it stands, where
 *   the first line after it holding any raw element's exact end tag is not
 *   the first line holding its own end tag, spaced or not. Either may be
 *   missing. CommonMark ends the HTML block at the first, and `parse.ts` at
 *   the second.
 * - Front matter is read, and a renderer without front matter, reading its
 *   lines as Markdown, leaves a fence, an HTML block or a paragraph open at
 *   the closing delimiter that reaches the body, as
 *   `frontMatterCarriesBlock` reads it. `parse.ts` starts the body afresh
 *   below the delimiter.
 * - A line opens with a tag whose name is followed by a space such as a
 *   no-break space, and reading that space as a plain one changes which
 *   lines are headings or code. commonmark.js opens an HTML block there
 *   and Bun's renderer does not, so no one reading is safe.
 *
 * `parse.ts` reads the other HTML blocks as CommonMark 0.31.2 opens and ends
 * them, so the rest of a comment, processing instruction, declaration or
 * CDATA line starts no block, and nor does a line of a generic block, such
 * as the one a `<div>` opens to the next blank line. It does not find every
 * difference between the two readers (issue 95 lists others).
 *
 * Each condition is broader than the disagreement it stands for, so it can
 * cost findings, as with a start tag in inline code. Neither depends on what
 * earlier text would make code or an open element, so a line added before a
 * document can name it but never clear it. The one exception is front
 * matter: a line before it stops it being front matter, for both readers.
 * The text is read a fixed number of times, so the time grows with its
 * length.
 *
 * @param text The whole document.
 * @param reading `frontMatter` set to false means a leading "---" block is
 *     text, as the rules then read it, so its lines are not front matter.
 * @returns True when any condition holds.
 */
export function blocksInDoubt(text: string, reading: Reading = {}): boolean {
  const lines = toLines(text);
  if (reading.frontMatter !== false && frontMatterCarriesBlock(lines)) return true;
  return rawEndsDiffer(lines) || otherSpaceChangesBlocks(text, reading);
}

/**
 * Whether reading each tag `TAG_BEFORE_OTHER_SPACE` finds as commonmark.js
 * does, with a plain space after its name, changes the headings or which
 * other lines hold text a rule reads. The lines from the tag to the next
 * blank line, which commonmark.js makes an HTML block, and lines shaped like
 * a fence are left out, since the two readings show those as HTML or as
 * text and code without changing a heading. A line past that blank line
 * that one reading hides as code and the other shows still counts. Most
 * such tags change nothing, and those documents are read.
 */
function otherSpaceChangesBlocks(text: string, reading: Reading): boolean {
  if (!TAG_BEFORE_OTHER_SPACE.test(text)) return false;
  const source = toLines(text);
  const tagLines = new Set(source.flatMap((line, index) => TAG_BEFORE_OTHER_SPACE.test(line) ? blockFrom(source, index) : []));
  // A pattern with the global flag keeps its place between calls, so each
  // replacement makes its own.
  const spaced = text.replace(new RegExp(TAG_BEFORE_OTHER_SPACE.source, "gm"), "$1 ");
  const readings = [text, spaced].map(written => {
    const read = structure(written, reading);
    const shown = read.lines.flatMap((line, index) => tagLines.has(index) || FENCE_SHAPED.test(line) || line.trim() === "" ? [] : [index]);
    return JSON.stringify([read.allHeadings.map(heading => [heading.line, heading.level, heading.lines]), shown]);
  });
  return readings[0] !== readings[1];
}

/** The indexes of the lines from `start` up to the next blank line, or the end. */
function blockFrom(lines: readonly string[], start: number): number[] {
  const blank = lines.findIndex((line, index) => index > start && line.trim() === "");
  const end = blank === -1 ? lines.length : blank;
  return lines.slice(start, end).map((line, offset) => start + offset);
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
