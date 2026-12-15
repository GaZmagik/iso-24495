import { toLines } from "./parse.ts";
import { safePath } from "./safe-text.ts";
import { itemAt } from "./item-at.ts";

/**
 * A start or end tag of a raw element, whose content CommonMark keeps as
 * written. Group 1 is the slash of an end tag, group 2 the name, and group 3
 * what closes an end tag: `>` alone, or space and then `>`.
 */
const RAW_TAG = /<(\/?)(pre|script|style|textarea)(?![A-Za-z0-9-])(\s*>)?/gi;

/** A reason to print beside each document that `blocksInDoubt` names. */
export const SET_ASIDE_REASON = "set aside, because its code blocks may be read differently from CommonMark";

/** The warning an audit prints for a document it set aside, with the path made safe to print. */
export function setAsideWarning(path: string): string {
  return `warning: ${SET_ASIDE_REASON}: ${safePath(path)}`;
}

/**
 * Whether this document holds the one remaining condition on its plain
 * text known to make `parse.ts` and CommonMark read code blocks
 * differently: some raw element start tag, such as `<pre>`, wherever it
 * stands, where the first line after it holding any raw element's exact
 * end tag is not the first line holding its own end tag, spaced or not.
 * Either may be missing. CommonMark ends the HTML block at the first, and
 * `parse.ts` at the second.
 *
 * Two earlier conditions are gone, because `parse.ts` now reads those
 * blocks as CommonMark does: the rest of a comment, processing
 * instruction, declaration or CDATA line starts no fence or other block,
 * and front matter that would leave a fence open is not read as front
 * matter. A fence line inside a generic HTML block, such as the one a
 * `<div>` opens to the next blank line, pairs nothing either, in the
 * body and in front matter alike. It does not find every difference
 * between the two readers (issue 95 lists others).
 *
 * The condition is broader than the disagreement it stands for, so it can
 * cost findings, as with a start tag in inline code. It reads the text
 * alone: it does not depend on what earlier text would make code or an
 * open element, so a line added before a document can name it but never
 * clear it. The text is read a fixed number of times, so the time grows
 * with its length.
 *
 * @param text The whole document.
 * @returns True when the condition holds.
 */
export function blocksInDoubt(text: string): boolean {
  return rawEndsDiffer(toLines(text));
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
