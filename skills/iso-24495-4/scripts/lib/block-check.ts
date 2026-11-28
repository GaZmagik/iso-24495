// Independent, dependency-free Markdown block-boundary checker (Design D trial).
//
// Walks physical lines in lockstep under CommonMark 0.31.2 block rules and
// parse.ts's block rules. Anything not explicitly proven safe by an enabled
// admission class is refused (Design B default refusal).

import { blocksInDoubt } from "./block-doubt.ts";
import { itemAt } from "./item-at.ts";
import { codeSpanEnds, frontMatterRange, markdownLinks, tableCells, tickRun, toLines, type Reading } from "./parse.ts";

/**
 * The cumulative recovery classes supported by the checker, in the plan's order:
 * - "clean": no front matter and no CommonMark HTML blocks.
 * - "metadata": adds structurally confirmed YAML front-matter prefixes.
 * - "comments": adds standalone Type-2 HTML comments.
 * - "media": adds Type-6/7 blocks using only `img`, `a`, `p`, `br`.
 * - "media-inline": adds picture, source, div, center, span and inline text tags.
 * - "layout-headings": adds HTML headings (`h1` to `h6`), `details` and `summary`.
 * - "layout-full": adds HTML tables, lists and structural section tags.
 */
export type AdmissionClass =
  | "clean"
  | "metadata"
  | "comments"
  | "media"
  | "media-inline"
  | "layout-headings"
  | "layout-full";

/** Options for `checkBlockBoundaries`. */
export interface BlockCheckOptions extends Reading {
  /** Highest admission class to allow. Defaults to `"layout-full"`. */
  maxClass?: AdmissionClass;
}

/** The checker's verdict on one Markdown document. */
export interface BlockCheckResult {
  admit: boolean;
  /** Short machine-readable refusal code, or `"admitted"` when admitted. */
  reason: string;
  /** 1-indexed physical line where the refusal occurred, when applicable. */
  line?: number;
  /** Highest admission class exercised by the document when admitted. */
  usedClass?: AdmissionClass;
}

const CLASS_RANK: Readonly<Record<AdmissionClass, number>> = {
  clean: 0,
  metadata: 1,
  comments: 2,
  media: 3,
  "media-inline": 4,
  "layout-headings": 5,
  "layout-full": 6,
};

const MEDIA_TAGS: ReadonlySet<string> = new Set(["img", "a", "p", "br"]);

const MEDIA_INLINE_TAGS: ReadonlySet<string> = new Set([
  ...MEDIA_TAGS,
  "picture", "source", "div", "center", "span",
  "b", "strong", "em", "i", "u", "s", "del", "ins",
  "sub", "sup", "hr", "code", "kbd", "small", "mark",
  "q", "cite", "abbr", "var", "samp", "wbr", "bdi", "bdo",
  "ruby", "rt", "rp", "time", "data", "dfn", "font", "big", "tt",
]);

const LAYOUT_HEADING_TAGS: ReadonlySet<string> = new Set([
  ...MEDIA_INLINE_TAGS,
  "h1", "h2", "h3", "h4", "h5", "h6", "details", "summary",
]);

const LAYOUT_FULL_TAGS: ReadonlySet<string> = new Set([
  ...LAYOUT_HEADING_TAGS,
  "table", "thead", "tbody", "tfoot", "tr", "td", "th", "caption", "col", "colgroup",
  "ul", "ol", "li", "dl", "dt", "dd", "blockquote",
  "figure", "figcaption", "section", "header", "footer", "nav", "main", "article", "aside", "address",
]);

const TYPE6_TAGS: ReadonlySet<string> = new Set([
  "address", "article", "aside", "base", "basefont", "blockquote", "body",
  "caption", "center", "col", "colgroup", "dd", "details", "dialog", "dir",
  "div", "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form",
  "frame", "frameset", "h1", "h2", "h3", "h4", "h5", "h6", "head", "header",
  "hr", "html", "iframe", "legend", "li", "link", "main", "menu", "menuitem",
  "nav", "noframes", "ol", "optgroup", "option", "p", "param", "section",
  "search", "summary", "table", "tbody", "td", "tfoot", "th", "thead",
  "title", "tr", "track", "ul",
]);

const HIDDEN_INLINE_TAGS: ReadonlySet<string> = new Set([
  "script", "style", "pre", "textarea", "svg", "math", "title", "template",
  "noscript", "head", "iframe", "object", "embed", "canvas", "audio", "video",
  "select", "option", "optgroup", "frame", "frameset", "noframes",
]);

const HTML_TYPE1_OPEN = /^<(?:script|pre|textarea|style)(?:[ \t>]|$)/i;
const HTML_TYPE1_CLOSE = /<\/(?:script|pre|textarea|style)>/i;
const HTML_TYPE6_NAME = /^<\/?([A-Za-z][A-Za-z0-9-]*)(?:[ \t]|\/?>|$)/;
const FRONT_MATTER_DASH = /^---[ \t]*$/;
const ATX_HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const SETEXT_UNDERLINE = /^ {0,3}(?:=+|-+)[ \t]*$/;
const THEMATIC_BREAK = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const FENCE_OPEN = /^( {0,3})(`{3,}|~{3,})(.*)$/;
const QUOTE_MARKER = /^ {0,3}>[ \t]?/;
const LIST_MARKER = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)/;
const TASK_MARKER = /^\[[ xX]\][ \t]+/;
const ALERT_MARKER = /^\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]$/i;
const TABLE_DIVIDER = /^\|?[\s:|-]*-[\s:|-]*\|?$/;
const BLOCK_INVISIBLE_OPEN = /^ {0,3}(?:<!--|<\?|<![A-Z])/;
const RAW_OPEN = /^ {0,3}<(pre|script|style|textarea)(?=[\s>])/i;
const ESCAPABLE_PUNCTUATION = /\\[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;
const ACRONYM_DEF = /\([A-Z]{2,6}\)/;
const BOM_SENSITIVE_START = /^[ \t]*(?:<|#{1,6}(?:[ \t]|$)|>|`{3,}|~{3,}|[-*+]|={1,}[ \t]*$|\d{1,9}[.)]|\[)/;

/**
 * Decide whether a Markdown document's HTML and front matter can safely be
 * admitted to the audit without block-boundary or visibility disagreement
 * against CommonMark 0.31.2.
 *
 * Keeps all three PR 94 set-aside conditions unconditionally and refuses any
 * HTML or front-matter construct not explicitly proven safe by an enabled
 * admission class.
 *
 * @param text The whole document.
 * @param options Reading mode and highest admission class to permit.
 * @returns An admission verdict with a refusal reason and line when refused.
 */
export function checkBlockBoundaries(text: string, options: BlockCheckOptions = {}): BlockCheckResult {
  const reading: Reading = options.frontMatter === undefined ? {} : { frontMatter: options.frontMatter };
  if (blocksInDoubt(text, reading)) {
    return { admit: false, reason: "pr94-blocks-in-doubt" };
  }
  const maxClass: AdmissionClass = options.maxClass ?? "layout-full";
  const maxRank = CLASS_RANK[maxClass];

  if (text.includes("\u0000")) {
    return { admit: false, reason: "nul-character" };
  }

  const hasBom = text.startsWith("\uFEFF");
  const lines = toLines(text);
  const firstLine = lines[0] ?? "";
  if (hasBom && ((reading.frontMatter !== false && FRONT_MATTER_DASH.test(firstLine)) || BOM_SENSITIVE_START.test(firstLine))) {
    return { admit: false, reason: "bom-sensitive-opening", line: 1 };
  }

  let startLine = 0;
  let usedClass: AdmissionClass = "clean";

  if (reading.frontMatter !== false) {
    const fm = frontMatterRange(lines);
    if (fm !== null) {
      if (maxRank < CLASS_RANK.metadata) {
        return { admit: false, reason: "front-matter-disallowed", line: 1 };
      }
      const fmRefusal = verifyFrontMatter(lines, fm.end);
      if (fmRefusal !== null) return fmRefusal;
      usedClass = "metadata";
      startLine = fm.end + 1;
    }
  }

  return scanDocument(lines, startLine, maxRank, usedClass);
}

/**
 * Verify that a recognised front-matter range forms one root thematic break
 * followed by one root level-2 setext heading ending at `fmEnd`, followed by a
 * blank line or EOF, with no HTML or acronym definition inside it.
 */
function verifyFrontMatter(lines: readonly string[], fmEnd: number): BlockCheckResult | null {
  if (fmEnd < 2) {
    return { admit: false, reason: "front-matter-empty", line: 1 };
  }
  if (!FRONT_MATTER_DASH.test(lines[fmEnd] ?? "")) {
    return { admit: false, reason: "front-matter-non-dash-close", line: fmEnd + 1 };
  }
  const afterClose = lines[fmEnd + 1];
  if (afterClose !== undefined && !isBlank(afterClose)) {
    return { admit: false, reason: "front-matter-no-blank-after", line: fmEnd + 2 };
  }
  for (let i = 1; i < fmEnd; i++) {
    const raw = lines[i] ?? "";
    const line = expandTabs(raw);
    if (isBlank(line)) {
      return { admit: false, reason: "front-matter-blank-line", line: i + 1 };
    }
    if (raw.includes("<!--") || raw.includes("<?") || raw.includes("<!")) {
      return { admit: false, reason: "front-matter-html-introducer", line: i + 1 };
    }
    if (ACRONYM_DEF.test(raw)) {
      return { admit: false, reason: "front-matter-acronym-definition", line: i + 1 };
    }
    if (i === 1) {
      if (indentOf(line) >= 4) {
        return { admit: false, reason: "front-matter-indented-first", line: 2 };
      }
      if (startsCmBlock(line, false)) {
        return { admit: false, reason: "front-matter-block-opener", line: 2 };
      }
      if (/^ {0,3}\[/.test(line)) {
        return { admit: false, reason: "front-matter-link-def-candidate", line: 2 };
      }
    } else {
      if (interruptsCmParagraph(line)) {
        return { admit: false, reason: "front-matter-paragraph-interrupt", line: i + 1 };
      }
    }
  }
  return null;
}

interface CmContainer {
  kind: "quote" | "item";
  column: number;
  hasChild: boolean;
}

interface CmFence {
  char: string;
  length: number;
}

interface CmHtmlBlock {
  type: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  startLine: number;
  containerDepth: number;
  interruptedParagraph: boolean;
  lines: string[];
}

interface ParseContainer {
  kind: "quote" | "item";
  column: number;
}

interface ParseState {
  stack: ParseContainer[];
  paragraph: boolean;
  paragraphDepth: number;
  fence: { char: string; length: number } | null;
  tableUntil: number;
  invisible: { until: string; depth: number } | null;
}

interface CmState {
  stack: CmContainer[];
  leaf: "none" | "paragraph" | "fenced" | "indented" | "html";
  fence: CmFence | null;
  html: CmHtmlBlock | null;
  paragraphLines: string[];
  paragraphStart: number;
  paragraphHasNonLinkDef: boolean;
}

/**
 * Walk lines from `startLine` to EOF in lockstep under CommonMark 0.31.2 and
 * `parse.ts`, verifying every HTML block, inline HTML token and code boundary.
 */
function scanDocument(
  lines: readonly string[],
  startLine: number,
  maxRank: number,
  initialClass: AdmissionClass,
): BlockCheckResult {
  const cm: CmState = {
    stack: [],
    leaf: "none",
    fence: null,
    html: null,
    paragraphLines: [],
    paragraphStart: 0,
    paragraphHasNonLinkDef: false,
  };
  const ps: ParseState = {
    stack: [],
    paragraph: false,
    paragraphDepth: 0,
    fence: null,
    tableUntil: -1,
    invisible: null,
  };

  let usedClass: AdmissionClass = initialClass;

  for (let i = startLine; i < lines.length; i++) {
    const source = itemAt(lines, i);
    const expanded = expandTabs(source);

    // 1. Advance CommonMark block state for line i.
    const cmClosedBlocks: CmHtmlBlock[] = [];
    const cmClosedParagraphs: Array<{ start: number; lines: string[] }> = [];
    const cmStep = stepCommonMark(cm, expanded, i, cmClosedBlocks, cmClosedParagraphs);
    if (cmStep.refusal !== null) return cmStep.refusal;

    for (const para of cmClosedParagraphs) {
      const inlineRefusal = verifyInlineHtmlInParagraph(para.lines, para.start);
      if (inlineRefusal !== null) return inlineRefusal;
    }
    for (const block of cmClosedBlocks) {
      const verdict = verifyHtmlBlock(block, maxRank);
      if (verdict.refusal !== null) return verdict.refusal;
      if (verdict.usedClass !== undefined) usedClass = higherClass(usedClass, verdict.usedClass);
    }

    // 2. Advance parse.ts block state for line i.
    const psStep = stepParse(ps, lines, i, source, expanded);

    // 3. Check lockstep agreement on code state and container/HTML transitions.
    if (cmStep.inCode !== psStep.inCode) {
      return { admit: false, reason: "code-state-divergence", line: i + 1 };
    }
    if (cmStep.inCode) {
      continue;
    }

    if (psStep.openedRawCode) {
      return { admit: false, reason: "raw-element-block", line: i + 1 };
    }
    if (cm.leaf !== "html" && cmClosedBlocks.length === 0) {
      if (psStep.inTable && hasDangerousInlineHtml(psStep.leafText)) {
        return { admit: false, reason: "inline-html-in-table", line: i + 1 };
      }
      if (cmStep.headingText !== null) {
        const headingRefusal = verifyInlineHtmlInParagraph([cmStep.headingText], i + 1);
        if (headingRefusal !== null) return headingRefusal;
      }
      if (!containersMatch(cm.stack, ps.stack) && (expanded.includes("<") || isRealFenceOpen(psStep.leafText) || isRealFenceOpen(cmStep.rest))) {
        return { admit: false, reason: "container-divergence-near-markup", line: i + 1 };
      }
      if (psStep.openedInvisible || (cm.leaf === "paragraph" && !ps.paragraph && !psStep.inTable && !psStep.openedLinkDef && expanded.includes("<"))) {
        return { admit: false, reason: "parser-state-divergence-near-html", line: i + 1 };
      }
    } else {
      // Inside or just closed a CommonMark HTML block: ensure parse.ts did not
      // trigger a Markdown leaf construct or container drift.
      const activeHtml = cm.html ?? cmClosedBlocks[cmClosedBlocks.length - 1];
      if (activeHtml !== undefined) {
        const isFirstLineOfBlock = activeHtml.startLine === i + 1;
        const closedByBlank = cm.leaf !== "html" && isBlank(expanded);
        const containersOk = containersMatch(cm.stack, ps.stack);
        if (activeHtml.type === 6 || activeHtml.type === 7) {
          if (!closedByBlank && (psStep.inTable || psStep.inCode || psStep.openedHeading || psStep.openedInvisible || psStep.openedRawCode || psStep.openedLinkDef || psStep.openedThematicBreak
            || (!isFirstLineOfBlock && (psStep.openedList || psStep.openedQuote)))) {
            return { admit: false, reason: "markdown-construct-in-html-block", line: i + 1 };
          }
          if (!containersOk) {
            // Allow parse.ts lazy continuation of an outer container ONLY when
            // CommonMark interrupted a paragraph with a single-line tag-only
            // Type-6 block immediately followed by blank/EOF, so both readers
            // exit the container cleanly with zero text added.
            const nextLine = lines[i + 1];
            const cleanLazyClose = activeHtml.type === 6
              && activeHtml.interruptedParagraph
              && activeHtml.lines.length === 1
              && (closedByBlank || (cm.leaf !== "html" && (nextLine === undefined || isBlank(nextLine))))
              && cmStackIsPrefix(cm.stack, ps.stack);
            const pendingSingleLineLazy = activeHtml.type === 6
              && activeHtml.interruptedParagraph
              && isFirstLineOfBlock
              && (nextLine === undefined || isBlank(nextLine))
              && cmStackIsPrefix(cm.stack, ps.stack);
            if (!cleanLazyClose && !pendingSingleLineLazy) {
              return { admit: false, reason: "html-block-container-mismatch", line: i + 1 };
            }
          }
        } else if (activeHtml.type === 2) {
          if (!containersOk) {
            const nextLine = lines[i + 1];
            const cleanLazyComment = activeHtml.interruptedParagraph
              && cm.leaf !== "html"
              && (nextLine === undefined || isBlank(nextLine))
              && cmStackIsPrefix(cm.stack, ps.stack);
            if (!cleanLazyComment) {
              return { admit: false, reason: "comment-container-mismatch", line: i + 1 };
            }
          }
        }
      }
    }
  }

  // Finalize open blocks at EOF.
  if (cm.leaf === "paragraph" && cm.paragraphLines.length > 0) {
    const inlineRefusal = verifyInlineHtmlInParagraph(cm.paragraphLines, cm.paragraphStart);
    if (inlineRefusal !== null) return inlineRefusal;
  }
  if (cm.html !== null) {
    const block = cm.html;
    if (block.type >= 1 && block.type <= 5) {
      return { admit: false, reason: `unclosed-html-type-${block.type}`, line: block.startLine };
    }
    const verdict = verifyHtmlBlock(block, maxRank);
    if (verdict.refusal !== null) return verdict.refusal;
    if (verdict.usedClass !== undefined) usedClass = higherClass(usedClass, verdict.usedClass);
  }

  return { admit: true, reason: "admitted", usedClass };
}

interface CmStepResult {
  inCode: boolean;
  rest: string;
  headingText: string | null;
  refusal: BlockCheckResult | null;
}

/**
 * Advance CommonMark 0.31.2 block state by one expanded line.
 */
function stepCommonMark(
  cm: CmState,
  expanded: string,
  lineIndex: number,
  closedHtml: CmHtmlBlock[],
  closedParagraphs: Array<{ start: number; lines: string[] }>,
): CmStepResult {
  let rest = expanded;
  let matched = 0;

  // Phase 1: match open containers.
  for (const container of cm.stack) {
    if (container.kind === "quote") {
      const m = QUOTE_MARKER.exec(rest);
      if (m === null) break;
      rest = rest.slice(m[0].length);
      matched++;
      continue;
    }
    if (isBlank(rest)) {
      if (!container.hasChild) break;
      matched++;
      continue;
    }
    if (indentOf(rest) >= container.column) {
      rest = rest.slice(container.column);
      matched++;
      continue;
    }
    break;
  }

  let allMatched = matched === cm.stack.length;

  // Phase 1b: continue open leaf block if all containers matched.
  let leafMatched = false;
  if (allMatched && cm.leaf !== "none") {
    if (cm.leaf === "fenced" && cm.fence !== null) {
      const closeMatch = FENCE_OPEN.exec(rest);
      const run = closeMatch?.[2];
      const after = closeMatch?.[3];
      if (run !== undefined && after !== undefined && run[0] === cm.fence.char && run.length >= cm.fence.length && isBlank(after)) {
        cm.leaf = "none";
        cm.fence = null;
        return { inCode: true, rest: "", headingText: null, refusal: null };
      }
      return { inCode: true, rest, headingText: null, refusal: null };
    }
    if (cm.leaf === "indented") {
      if (indentOf(rest) >= 4) {
        return { inCode: true, rest, headingText: null, refusal: null };
      }
      if (isBlank(rest)) {
        return { inCode: false, rest, headingText: null, refusal: null };
      }
      cm.leaf = "none";
    } else if (cm.leaf === "html" && cm.html !== null) {
      if ((cm.html.type === 6 || cm.html.type === 7) && isBlank(rest)) {
        closedHtml.push(cm.html);
        cm.html = null;
        cm.leaf = "none";
      } else {
        leafMatched = true;
      }
    } else if (cm.leaf === "paragraph") {
      if (isBlank(rest)) {
        closedParagraphs.push({ start: cm.paragraphStart, lines: cm.paragraphLines });
        cm.paragraphLines = [];
        cm.leaf = "none";
      }
    }
  } else if (!allMatched && cm.leaf !== "none" && cm.leaf !== "paragraph") {
    // Non-paragraph leaf cannot lazily continue; close it and unmatched containers.
    if (cm.leaf === "html" && cm.html !== null) {
      if (cm.html.type >= 1 && cm.html.type <= 5) {
        return {
          inCode: false,
          rest,
          headingText: null,
          refusal: { admit: false, reason: `html-type-${cm.html.type}-container-exit`, line: lineIndex + 1 },
        };
      }
      closedHtml.push(cm.html);
      cm.html = null;
    }
    cm.leaf = "none";
    cm.fence = null;
    cm.stack.length = matched;
    allMatched = true;
  }

  // If continuing an open HTML block (all containers matched, not blank for 6/7).
  if (leafMatched && cm.leaf === "html" && cm.html !== null) {
    cm.html.lines.push(rest);
    if (closesCmHtmlBlock(cm.html.type, rest)) {
      closedHtml.push(cm.html);
      cm.html = null;
      cm.leaf = "none";
    }
    return { inCode: false, rest, headingText: null, refusal: null };
  }

  // Blank line when not inside code or type 1-5 HTML.
  if (isBlank(rest)) {
    if (!allMatched) {
      if (cm.leaf === "paragraph") {
        closedParagraphs.push({ start: cm.paragraphStart, lines: cm.paragraphLines });
        cm.paragraphLines = [];
        cm.leaf = "none";
      }
      cm.stack.length = matched;
    }
    return { inCode: false, rest, headingText: null, refusal: null };
  }

  // Phase 2: try new container and leaf starts (matches commonmark blocks.js order).
  const hadOpenParagraph = cm.leaf === "paragraph";
  let openedNewContainerOrLeaf = false;
  let matchedLeaf = false;
  let headingText: string | null = null;
  let inCode = false;

  while (!matchedLeaf) {
    const ind = indentOf(rest);
    const indented = ind >= 4;
    const trimmedStart = rest.slice(ind);

    // 1. Block quote
    if (!indented && trimmedStart.startsWith(">")) {
      const q = QUOTE_MARKER.exec(rest);
      if (q !== null) {
        allMatched = closeCmUnmatched(cm, matched, allMatched, closedParagraphs);
        closeCmParagraph(cm, closedParagraphs);
        markTopHasChild(cm.stack);
        cm.stack.push({ kind: "quote", column: 0, hasChild: false });
        rest = rest.slice(q[0].length);
        openedNewContainerOrLeaf = true;
        if (isBlank(rest)) break;
        continue;
      }
    }

    // 2. ATX heading
    if (!indented && ATX_HEADING.test(rest)) {
      allMatched = closeCmUnmatched(cm, matched, allMatched, closedParagraphs);
      closeCmParagraph(cm, closedParagraphs);
      markTopHasChild(cm.stack);
      headingText = trimmedStart.replace(/^#{1,6}[ \t]*/, "").replace(/[ \t]+#+[ \t]*$/, "");
      openedNewContainerOrLeaf = true;
      matchedLeaf = true;
      break;
    }

    // 3. Fenced code block
    if (!indented) {
      const fm = FENCE_OPEN.exec(rest);
      const opener = fm?.[2];
      const info = fm?.[3];
      if (opener !== undefined && info !== undefined && !(opener[0] === "`" && info.includes("`"))) {
        allMatched = closeCmUnmatched(cm, matched, allMatched, closedParagraphs);
        closeCmParagraph(cm, closedParagraphs);
        markTopHasChild(cm.stack);
        cm.leaf = "fenced";
        cm.fence = { char: opener.charAt(0), length: opener.length };
        openedNewContainerOrLeaf = true;
        matchedLeaf = true;
        inCode = true;
        break;
      }
    }

    // 4. HTML block (Types 1 to 7)
    if (!indented && trimmedStart.startsWith("<")) {
      const maybeLazy = !allMatched && !isBlank(rest) && cm.leaf === "paragraph";
      const inPara = allMatched && cm.leaf === "paragraph";
      const htmlType = detectCmHtmlBlockType(trimmedStart, inPara || maybeLazy);
      if (htmlType !== null) {
        const interruptedParagraph = inPara || maybeLazy;
        allMatched = closeCmUnmatched(cm, matched, allMatched, closedParagraphs);
        closeCmParagraph(cm, closedParagraphs);
        markTopHasChild(cm.stack);
        const block: CmHtmlBlock = {
          type: htmlType,
          startLine: lineIndex + 1,
          containerDepth: cm.stack.length,
          interruptedParagraph,
          lines: [rest],
        };
        if (closesCmHtmlBlock(htmlType, rest)) {
          closedHtml.push(block);
          cm.leaf = "none";
          cm.html = null;
        } else {
          cm.leaf = "html";
          cm.html = block;
        }
        openedNewContainerOrLeaf = true;
        matchedLeaf = true;
        break;
      }
    }

    // 5. Setext heading underline (only if matched container tip is paragraph with non-link-def content)
    if (!indented && allMatched && cm.leaf === "paragraph" && SETEXT_UNDERLINE.test(rest) && cm.paragraphHasNonLinkDef) {
      headingText = cm.paragraphLines.join("\n");
      cm.paragraphLines = [];
      cm.leaf = "none";
      openedNewContainerOrLeaf = true;
      matchedLeaf = true;
      break;
    }

    // 6. Thematic break
    if (!indented && THEMATIC_BREAK.test(rest)) {
      allMatched = closeCmUnmatched(cm, matched, allMatched, closedParagraphs);
      closeCmParagraph(cm, closedParagraphs);
      markTopHasChild(cm.stack);
      openedNewContainerOrLeaf = true;
      matchedLeaf = true;
      break;
    }

    // 7. List item
    const midPara = allMatched && cm.leaf === "paragraph";
    const list = indented ? null : cmListMarkerAt(rest, midPara);
    if (list !== null) {
      allMatched = closeCmUnmatched(cm, matched, allMatched, closedParagraphs);
      closeCmParagraph(cm, closedParagraphs);
      markTopHasChild(cm.stack);
      cm.stack.push({ kind: "item", column: list.column, hasChild: false });
      rest = rest.slice(list.length);
      openedNewContainerOrLeaf = true;
      if (isBlank(rest)) break;
      continue;
    }

    // 8. Indented code block (cannot interrupt paragraph, including lazy)
    if (indented && cm.leaf !== "paragraph" && !isBlank(rest)) {
      allMatched = closeCmUnmatched(cm, matched, allMatched, closedParagraphs);
      markTopHasChild(cm.stack);
      cm.leaf = "indented";
      openedNewContainerOrLeaf = true;
      matchedLeaf = true;
      inCode = true;
      break;
    }

    break;
  }

  if (matchedLeaf || isBlank(rest)) {
    return { inCode, rest, headingText, refusal: null };
  }

  // Phase 3: remaining text goes to lazy paragraph continuation or open/new paragraph.
  if (!allMatched && !openedNewContainerOrLeaf && hadOpenParagraph && cm.leaf === "paragraph") {
    cm.paragraphLines.push(rest.trimStart());
    cm.paragraphHasNonLinkDef = true;
    return { inCode: false, rest, headingText: null, refusal: null };
  }

  closeCmUnmatched(cm, matched, allMatched, closedParagraphs);
  if (cm.leaf === "paragraph") {
    cm.paragraphLines.push(rest.trimStart());
    if (!cm.paragraphHasNonLinkDef && !/^ {0,3}\[/.test(rest)) {
      cm.paragraphHasNonLinkDef = true;
    }
  } else {
    markTopHasChild(cm.stack);
    cm.leaf = "paragraph";
    cm.paragraphStart = lineIndex + 1;
    cm.paragraphLines = [rest.trimStart()];
    cm.paragraphHasNonLinkDef = !/^ {0,3}\[/.test(rest);
  }
  return { inCode: false, rest, headingText: null, refusal: null };
}

interface ParseStepResult {
  inCode: boolean;
  inTable: boolean;
  leafText: string;
  openedHeading: boolean;
  openedList: boolean;
  openedQuote: boolean;
  openedInvisible: boolean;
  openedRawCode: boolean;
  openedLinkDef: boolean;
  openedThematicBreak: boolean;
}

/**
 * Mirror `parse.ts`'s block-structure transitions for one line so divergences
 * from CommonMark are detected at the exact line they occur.
 */
function stepParse(
  ps: ParseState,
  lines: readonly string[],
  i: number,
  source: string,
  expanded: string,
): ParseStepResult {
  const result: ParseStepResult = {
    inCode: false,
    inTable: false,
    leafText: "",
    openedHeading: false,
    openedList: false,
    openedQuote: false,
    openedInvisible: false,
    openedRawCode: false,
    openedLinkDef: false,
    openedThematicBreak: false,
  };

  if (i <= ps.tableUntil) {
    result.inTable = true;
    result.leafText = matchParseOpen(expanded, ps.stack).rest;
    return result;
  }

  const { rest, matched } = matchParseOpen(expanded, ps.stack);
  const allMatched = matched === ps.stack.length;
  let text = rest;

  if (ps.invisible !== null) {
    const closed = closeParseInvisible(text, ps.invisible.until);
    if (!closed.closed) return result;
    ps.invisible = null;
    ps.paragraph = false;
    return result;
  }

  if (ps.fence !== null) {
    if (allMatched) {
      result.inCode = true;
      const closeMatch = FENCE_OPEN.exec(rest);
      const run = closeMatch?.[2];
      const after = closeMatch?.[3];
      if (run !== undefined && after !== undefined && run[0] === ps.fence.char && run.length >= ps.fence.length && isBlank(after)) {
        ps.fence = null;
      }
      return result;
    }
    ps.fence = null;
    ps.stack.length = matched;
  }

  if (isBlank(rest)) {
    ps.paragraph = false;
    if (!allMatched) ps.stack.length = matched;
    return result;
  }

  const lazy = !allMatched && ps.paragraph && !parseStartsAnyBlock(rest);
  let openedQuote = false;
  if (!lazy) {
    if (!allMatched) {
      ps.paragraph = false;
      ps.stack.length = matched;
    }
    for (;;) {
      const quote = QUOTE_MARKER.exec(text);
      if (quote !== null) {
        ps.paragraph = false;
        text = text.slice(quote[0].length);
        ps.stack.push({ kind: "quote", column: 0 });
        openedQuote = true;
        result.openedQuote = true;
        continue;
      }
      const underlines = ps.paragraph && SETEXT_UNDERLINE.test(text);
      const marker = THEMATIC_BREAK.test(text) || underlines ? null : cmListMarkerAt(text, ps.paragraph);
      if (marker !== null) {
        ps.paragraph = false;
        text = text.slice(marker.length).replace(TASK_MARKER, "");
        ps.stack.push({ kind: "item", column: marker.column });
        result.openedList = true;
        continue;
      }
      break;
    }
  }

  if (openedQuote && ps.stack.length === 1 && ALERT_MARKER.test(text.trim())) {
    return result;
  }

  if (BLOCK_INVISIBLE_OPEN.test(text)) {
    result.openedInvisible = true;
    const inv = openParseInvisible(text);
    text = inv.after;
    if (inv.until !== null) {
      ps.invisible = { until: inv.until, depth: ps.stack.length };
    }
    ps.paragraph = false;
    if (text.trim() === "") return result;
  }

  if (RAW_OPEN.test(text)) {
    result.openedRawCode = true;
    ps.paragraph = false;
    return result;
  }

  if (!ps.paragraph && !source.includes("\t") && isParseLinkDefinition(text)) {
    result.openedLinkDef = true;
    return result;
  }

  const fm = FENCE_OPEN.exec(text);
  const opener = fm?.[2];
  const info = fm?.[3];
  if (opener !== undefined && info !== undefined && !(opener[0] === "`" && info.includes("`"))) {
    ps.paragraph = false;
    ps.fence = { char: opener.charAt(0), length: opener.length };
    result.inCode = true;
    return result;
  }

  if (ATX_HEADING.test(text)) {
    ps.paragraph = false;
    result.openedHeading = true;
    return result;
  }

  if (SETEXT_UNDERLINE.test(text) && !lazy && ps.paragraph && ps.paragraphDepth === ps.stack.length) {
    ps.paragraph = false;
    result.openedHeading = true;
    return result;
  }

  if (THEMATIC_BREAK.test(text)) {
    ps.paragraph = false;
    result.openedThematicBreak = true;
    return result;
  }

  if (!ps.paragraph && indentOf(text) >= 4) {
    result.inCode = true;
    return result;
  }

  const divider = nextParseContent(lines, i, ps.stack);
  if (divider !== null
    && text.includes("|")
    && isDividerRow(divider.trim())
    && tableCells(text.trim()).length === tableCells(divider.trim()).length) {
    ps.paragraph = false;
    result.inTable = true;
    result.leafText = text;
    let row = i + 2;
    for (; row < lines.length; row++) {
      const content = nextParseContent(lines, row - 1, ps.stack);
      if (content === null || !content.includes("|") || parseStartsBlock(content)) break;
    }
    ps.tableUntil = row - 1;
    return result;
  }

  if (!ps.paragraph) {
    ps.paragraph = true;
    ps.paragraphDepth = ps.stack.length;
  }
  result.leafText = text;
  return result;
}

/** Verify one completed CommonMark HTML block against the active class contract. */
function verifyHtmlBlock(
  block: CmHtmlBlock,
  maxRank: number,
): { refusal: BlockCheckResult | null; usedClass?: AdmissionClass } {
  if (block.type === 1 || block.type === 3 || block.type === 4 || block.type === 5) {
    return { refusal: { admit: false, reason: `html-type-${block.type}-disallowed`, line: block.startLine } };
  }

  if (block.type === 2) {
    if (maxRank < CLASS_RANK.comments) {
      return { refusal: { admit: false, reason: "comment-class-disallowed", line: block.startLine } };
    }
    const first = block.lines[0] ?? "";
    const openAt = first.indexOf("<!--");
    const afterOpen = first.slice(openAt + 4);
    if (afterOpen.startsWith(">") || afterOpen.startsWith("->")) {
      return { refusal: { admit: false, reason: "comment-abrupt-close", line: block.startLine } };
    }
    const raw = block.lines.join("\n");
    const closeAt = raw.indexOf("-->", openAt + 4);
    if (closeAt !== -1 && raw.slice(openAt + 4, closeAt).includes("--!>")) {
      return { refusal: { admit: false, reason: "comment-malformed-close", line: block.startLine } };
    }
    const lastLine = block.lines[block.lines.length - 1] ?? "";
    const lastClose = lastLine.indexOf("-->");
    if (lastClose === -1 || !isBlank(lastLine.slice(lastClose + 3))) {
      return { refusal: { admit: false, reason: "comment-trailing-suffix", line: block.startLine + block.lines.length - 1 } };
    }
    return { refusal: null, usedClass: "comments" };
  }

  // Type 6 or Type 7 HTML block.
  if (maxRank < CLASS_RANK.media) {
    return { refusal: { admit: false, reason: "html-block-class-disallowed", line: block.startLine } };
  }

  const allowedTags = allowedTagsForRank(maxRank);
  for (let offset = 0; offset < block.lines.length; offset++) {
    const ln = itemAt(block.lines, offset);
    const lineNo = block.startLine + offset;
    if (QUOTE_MARKER.test(ln)
      || FENCE_OPEN.test(ln)
      || ATX_HEADING.test(ln)
      || SETEXT_UNDERLINE.test(ln)
      || THEMATIC_BREAK.test(ln)
      || LIST_MARKER.test(ln)
      || BLOCK_INVISIBLE_OPEN.test(ln)
      || RAW_OPEN.test(ln)
      || (offset > 0 && isDividerRow(ln.trim()))
      || (offset === 0 && /^ {0,3}\[/.test(ln))) {
      return { refusal: { admit: false, reason: "markdown-block-in-html", line: lineNo } };
    }
  }

  const raw = block.lines.join("\n");
  if (raw.includes("`")) {
    return { refusal: { admit: false, reason: "backtick-in-html-block", line: block.startLine } };
  }
  if (raw.includes("<!--") || raw.includes("<?") || raw.includes("<!")) {
    return { refusal: { admit: false, reason: "comment-or-decl-in-html-block", line: block.startLine } };
  }

  // Tokenise every `<` in the block with a linear-time tag scanner and collect visible text.
  let visibleText = "";
  let highestClass: AdmissionClass = "media";
  let cursor = 0;
  while (cursor < raw.length) {
    const lt = raw.indexOf("<", cursor);
    if (lt === -1) {
      visibleText += raw.slice(cursor);
      break;
    }
    visibleText += raw.slice(cursor, lt);
    const tag = scanHtmlTag(raw, lt, true);
    if (tag === null) {
      return { refusal: { admit: false, reason: "malformed-or-unmatched-tag", line: block.startLine } };
    }
    if (!allowedTags.has(tag.name)) {
      return { refusal: { admit: false, reason: `disallowed-tag:${tag.name}`, line: block.startLine } };
    }
    const tagClass = classForTag(tag.name);
    if (CLASS_RANK[tagClass] > CLASS_RANK[highestClass]) highestClass = tagClass;
    visibleText += " ";
    cursor = tag.end;
  }

  if (block.interruptedParagraph && visibleText.trim() !== "") {
    return { refusal: { admit: false, reason: "text-bearing-type6-interrupt", line: block.startLine } };
  }
  if (visibleText.includes("[")) {
    return { refusal: { admit: false, reason: "bracket-in-html-text", line: block.startLine } };
  }
  if (ESCAPABLE_PUNCTUATION.test(visibleText)) {
    return { refusal: { admit: false, reason: "backslash-escape-in-html-text", line: block.startLine } };
  }
  if (markdownLinks(raw).some(link => link.kind === "inline" && link.label.includes("\n"))) {
    return { refusal: { admit: false, reason: "multiline-md-link-in-html", line: block.startLine } };
  }

  return { refusal: null, usedClass: highestClass };
}

/** Check inline HTML tokens inside a normal Markdown paragraph or heading. */
function verifyInlineHtmlInParagraph(lines: readonly string[], startLine: number): BlockCheckResult | null {
  const joined = lines.join("\n");
  if (!joined.includes("<")) return null;
  if (hasDangerousInlineHtml(joined)) {
    return { admit: false, reason: "unsafe-inline-html", line: startLine };
  }
  return null;
}

/**
 * True when text outside code spans and backslash escapes holds inline HTML
 * that CommonMark and `parse.ts` treat differently (abrupt/malformed/unclosed
 * comments, PIs, declarations, CDATA, or hidden/raw element tags).
 */
function hasDangerousInlineHtml(text: string): boolean {
  if (!text.includes("<")) return false;
  const ends = codeSpanEnds(text);
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\" && i + 1 < text.length) {
      i += 2;
      continue;
    }
    if (ch === "`") {
      const end = ends.get(i);
      i = end === undefined ? i + tickRun(text, i) : end;
      continue;
    }
    if (ch !== "<") {
      i++;
      continue;
    }
    if (text.startsWith("<!--", i)) {
      if (text.startsWith(">", i + 4) || text.startsWith("->", i + 4)) return true;
      const closeAt = text.indexOf("-->", i + 4);
      if (closeAt === -1) return true;
      if (text.slice(i + 4, closeAt).includes("--!>")) return true;
      i = closeAt + 3;
      continue;
    }
    if (text.startsWith("<?", i) || text.startsWith("<!", i)) {
      return true;
    }
    const tag = scanHtmlTag(text, i, true);
    if (tag !== null) {
      if (HIDDEN_INLINE_TAGS.has(tag.name)) return true;
      i = tag.end;
      continue;
    }
    i++;
  }
  return false;
}

/**
 * Detect CommonMark HTML block type (1 to 7) at the first non-space character
 * of a line (indent < 4). Returns null when the line does not start one.
 */
function detectCmHtmlBlockType(trimmedStart: string, cannotInterruptParagraph: boolean): 1 | 2 | 3 | 4 | 5 | 6 | 7 | null {
  if (HTML_TYPE1_OPEN.test(trimmedStart)) return 1;
  if (trimmedStart.startsWith("<!--")) return 2;
  if (trimmedStart.startsWith("<?")) return 3;
  if (/^<![A-Za-z]/.test(trimmedStart)) return 4;
  if (trimmedStart.startsWith("<![CDATA[")) return 5;
  const t6 = HTML_TYPE6_NAME.exec(trimmedStart);
  if (t6 !== null && t6[1] !== undefined && TYPE6_TAGS.has(t6[1].toLowerCase())) return 6;
  if (!cannotInterruptParagraph) {
    const tag = scanHtmlTag(trimmedStart, 0, false);
    if (tag !== null && isBlank(trimmedStart.slice(tag.end))) return 7;
  }
  return null;
}

function closesCmHtmlBlock(type: 1 | 2 | 3 | 4 | 5 | 6 | 7, line: string): boolean {
  switch (type) {
    case 1:
      return HTML_TYPE1_CLOSE.test(line);
    case 2:
      return line.includes("-->");
    case 3:
      return line.includes("?>");
    case 4:
      return line.includes(">");
    case 5:
      return line.includes("]]>");
    default:
      return false;
  }
}

/**
 * Linear-time HTML open or close tag scanner matching both CommonMark's
 * `OPENTAG`/`CLOSETAG` and `parse.ts`'s `HTML_TAG_AT_START`.
 */
function scanHtmlTag(text: string, start: number, allowNewlines: boolean): { name: string; end: number } | null {
  if (text[start] !== "<") return null;
  let i = start + 1;
  const isClose = text[i] === "/";
  if (isClose) i++;

  const nameStart = i;
  if (i >= text.length || !isAsciiLetter(text.charCodeAt(i))) return null;
  i++;
  while (i < text.length && isTagNameChar(text.charCodeAt(i))) {
    i++;
  }
  const name = text.slice(nameStart, i).toLowerCase();

  if (isClose) {
    while (i < text.length && isTagSpace(text.charCodeAt(i), allowNewlines)) {
      i++;
    }
    if (text[i] === ">") return { name, end: i + 1 };
    return null;
  }

  for (;;) {
    const wsStart = i;
    while (i < text.length && isTagSpace(text.charCodeAt(i), allowNewlines)) {
      i++;
    }
    if (i >= text.length) return null;
    if (text[i] === ">") return { name, end: i + 1 };
    if (text[i] === "/" && text[i + 1] === ">") return { name, end: i + 2 };
    if (i === wsStart) return null;

    if (!isAttrNameStart(text.charCodeAt(i))) return null;
    i++;
    while (i < text.length && isAttrNameChar(text.charCodeAt(i))) {
      i++;
    }

    const afterAttrName = i;
    while (i < text.length && isTagSpace(text.charCodeAt(i), allowNewlines)) {
      i++;
    }
    if (text[i] !== "=") {
      i = afterAttrName;
      continue;
    }
    i++;
    while (i < text.length && isTagSpace(text.charCodeAt(i), allowNewlines)) {
      i++;
    }
    if (i >= text.length) return null;
    const quote = text[i];
    if (quote === "\"" || quote === "'") {
      i++;
      const closeQuote = text.indexOf(quote, i);
      if (closeQuote === -1) return null;
      if (!allowNewlines && text.slice(i, closeQuote).includes("\n")) return null;
      i = closeQuote + 1;
    } else {
      const valStart = i;
      while (i < text.length && isUnquotedAttrChar(text.charCodeAt(i))) {
        i++;
      }
      if (i === valStart) return null;
    }
  }
}

function isAsciiLetter(c: number): boolean {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

function isTagNameChar(c: number): boolean {
  return isAsciiLetter(c) || (c >= 48 && c <= 57) || c === 45;
}

function isAttrNameStart(c: number): boolean {
  return isAsciiLetter(c) || c === 95 || c === 58;
}

function isAttrNameChar(c: number): boolean {
  return isAttrNameStart(c) || (c >= 48 && c <= 57) || c === 46 || c === 45;
}

function isTagSpace(c: number, allowNewlines: boolean): boolean {
  return c === 32 || c === 9 || (allowNewlines && c === 10);
}

function isUnquotedAttrChar(c: number): boolean {
  if (c <= 32) return false;
  return c !== 34 && c !== 39 && c !== 61 && c !== 60 && c !== 62 && c !== 96;
}

function allowedTagsForRank(rank: number): ReadonlySet<string> {
  if (rank >= CLASS_RANK["layout-full"]) return LAYOUT_FULL_TAGS;
  if (rank >= CLASS_RANK["layout-headings"]) return LAYOUT_HEADING_TAGS;
  if (rank >= CLASS_RANK["media-inline"]) return MEDIA_INLINE_TAGS;
  return MEDIA_TAGS;
}

function classForTag(tag: string): AdmissionClass {
  if (MEDIA_TAGS.has(tag)) return "media";
  if (MEDIA_INLINE_TAGS.has(tag)) return "media-inline";
  if (LAYOUT_HEADING_TAGS.has(tag)) return "layout-headings";
  return "layout-full";
}

function isBlank(line: string): boolean {
  return /^[ \t]*$/.test(line);
}

function indentOf(line: string): number {
  let count = 0;
  while (count < line.length && line[count] === " ") {
    count++;
  }
  return count;
}

function expandTabs(line: string): string {
  if (!line.includes("\t")) return line;
  let out = "";
  for (const ch of line) {
    if (ch !== "\t") {
      out += ch;
      continue;
    }
    out += " ".repeat(4 - (out.length % 4));
  }
  return out;
}

function higherClass(current: AdmissionClass, candidate: AdmissionClass): AdmissionClass {
  return CLASS_RANK[candidate] > CLASS_RANK[current] ? candidate : current;
}

function closeCmParagraph(cm: CmState, closedParagraphs: Array<{ start: number; lines: string[] }>): void {
  if (cm.leaf === "paragraph") {
    closedParagraphs.push({ start: cm.paragraphStart, lines: cm.paragraphLines });
    cm.paragraphLines = [];
    cm.leaf = "none";
  }
}

function closeCmUnmatched(
  cm: CmState,
  matched: number,
  allMatched: boolean,
  closedParagraphs: Array<{ start: number; lines: string[] }>,
): boolean {
  if (!allMatched) {
    closeCmParagraph(cm, closedParagraphs);
    cm.stack.length = matched;
  }
  return true;
}

function markTopHasChild(stack: CmContainer[]): void {
  const top = stack[stack.length - 1];
  if (top !== undefined) top.hasChild = true;
}

function containersMatch(cmStack: readonly CmContainer[], psStack: readonly ParseContainer[]): boolean {
  if (cmStack.length !== psStack.length) return false;
  for (let i = 0; i < cmStack.length; i++) {
    const a = itemAt(cmStack, i);
    const b = itemAt(psStack, i);
    if (a.kind !== b.kind || a.column !== b.column) return false;
  }
  return true;
}

function cmStackIsPrefix(cmStack: readonly CmContainer[], psStack: readonly ParseContainer[]): boolean {
  if (cmStack.length >= psStack.length) return false;
  for (let i = 0; i < cmStack.length; i++) {
    const a = itemAt(cmStack, i);
    const b = itemAt(psStack, i);
    if (a.kind !== b.kind || a.column !== b.column) return false;
  }
  return true;
}

function isRealFenceOpen(line: string): boolean {
  const m = FENCE_OPEN.exec(line);
  if (m === null || m[2] === undefined || m[3] === undefined) return false;
  return !(m[2][0] === "`" && m[3].includes("`"));
}

function cmListMarkerAt(line: string, midParagraph: boolean): { length: number; column: number } | null {
  const m = LIST_MARKER.exec(line);
  if (m === null) return null;
  const whole = m[0];
  const indent = m[1] ?? "";
  const bullet = m[2] ?? "";
  const gap = m[3] ?? "";
  const restAfter = line.slice(whole.length);
  if (midParagraph && isBlank(restAfter)) return null;
  const ordered = /^\d/.test(bullet);
  if (midParagraph && ordered && bullet.slice(0, -1) !== "1") return null;
  const spaces = gap.length;
  const blankItem = isBlank(restAfter);
  if (spaces > 4 || spaces < 1 || blankItem) {
    const consumed = indent.length + bullet.length + (spaces >= 1 ? 1 : 0);
    return { length: consumed, column: indent.length + bullet.length + 1 };
  }
  return { length: whole.length, column: indent.length + bullet.length + spaces };
}

function startsCmBlock(line: string, midParagraph: boolean): boolean {
  const ind = indentOf(line);
  if (ind >= 4) return !midParagraph;
  const trimmed = line.slice(ind);
  if (QUOTE_MARKER.test(line) || ATX_HEADING.test(line) || THEMATIC_BREAK.test(line)) return true;
  const fm = FENCE_OPEN.exec(line);
  if (fm !== null && fm[2] !== undefined && fm[3] !== undefined && !(fm[2][0] === "`" && fm[3].includes("`"))) return true;
  if (trimmed.startsWith("<") && detectCmHtmlBlockType(trimmed, midParagraph) !== null) return true;
  if (cmListMarkerAt(line, midParagraph) !== null) return true;
  return false;
}

function interruptsCmParagraph(line: string): boolean {
  if (SETEXT_UNDERLINE.test(line)) return true;
  return startsCmBlock(line, true);
}

function matchParseOpen(line: string, stack: readonly ParseContainer[]): { rest: string; matched: number } {
  let rest = line;
  let matched = 0;
  for (const container of stack) {
    if (container.kind === "quote") {
      const m = QUOTE_MARKER.exec(rest);
      if (m === null) break;
      rest = rest.slice(m[0].length);
      matched++;
      continue;
    }
    if (isBlank(rest)) {
      matched++;
      continue;
    }
    if (indentOf(rest) >= container.column) {
      rest = rest.slice(container.column);
      matched++;
      continue;
    }
    break;
  }
  return { rest, matched };
}

function parseStartsAnyBlock(text: string): boolean {
  return ATX_HEADING.test(text)
    || THEMATIC_BREAK.test(text)
    || FENCE_OPEN.test(text)
    || QUOTE_MARKER.test(text)
    || LIST_MARKER.test(text);
}

function parseStartsBlock(line: string): boolean {
  return /^ {0,3}<[a-zA-Z/!?]/.test(line)
    || /^ {0,3}#{1,6}[ \t]/.test(line)
    || /^ {4}/.test(line)
    || THEMATIC_BREAK.test(line);
}

function isDividerRow(row: string): boolean {
  if (!TABLE_DIVIDER.test(row) || !row.includes("-")) return false;
  if (LIST_MARKER.test(row)) return false;
  const inner = row.replace(/^\|/, "").replace(/\|$/, "");
  return inner.split("|").every(cell => /^:?-+:?$/.test(cell.trim()));
}

function nextParseContent(lines: readonly string[], index: number, stack: readonly ParseContainer[]): string | null {
  const next = lines[index + 1];
  if (next === undefined) return null;
  const { rest, matched } = matchParseOpen(expandTabs(next), stack);
  return matched === stack.length ? rest : null;
}

function openParseInvisible(text: string): { after: string; until: string | null } {
  const opening = /^ {0,3}(<!--|<\?|<![A-Z])/.exec(text);
  if (opening === null || opening[1] === undefined) return { after: text, until: null };
  const afterOpen = text.slice(opening.index + opening[0].length);
  if (opening[1] === "<!--") {
    if (afterOpen.startsWith("->")) return { after: " " + afterOpen.slice(2), until: null };
    if (afterOpen.startsWith(">")) return { after: " " + afterOpen.slice(1), until: null };
  }
  const close = opening[1] === "<!--" ? "-->" : ">";
  const closing = findClosingMarkup(text, close, opening[0].length);
  if (closing === null) return { after: "", until: close };
  return { after: " " + text.slice(closing.at + closing.length), until: null };
}

function closeParseInvisible(text: string, until: string): { closed: boolean; after: string } {
  const closing = findClosingMarkup(text, until, 0);
  if (closing === null) return { closed: false, after: "" };
  return { closed: true, after: text.slice(closing.at + closing.length) };
}

function findClosingMarkup(text: string, close: string, start: number): { at: number; length: number } | null {
  const standard = text.indexOf(close, start);
  const malformed = close === "-->" ? text.indexOf("--!>", start) : -1;
  if (standard === -1 && malformed === -1) return null;
  if (standard !== -1 && (malformed === -1 || standard < malformed)) {
    return { at: standard, length: close.length };
  }
  return { at: malformed, length: 4 };
}

/** Matches `parse.ts`'s conservative single-line link reference definition test. */
function isParseLinkDefinition(line: string): boolean {
  const start = /^ {0,3}\[/.exec(line);
  if (start === null) return false;
  let index = start[0].length;
  let label = "";
  while (index < line.length) {
    if (line[index] === "\\" && index + 1 < line.length) {
      label += line.slice(index, index + 2);
      index += 2;
      continue;
    }
    if (line[index] === "]") break;
    if (line[index] === "[") return false;
    label += line[index] ?? "";
    index++;
  }
  if (line[index] !== "]" || line[index + 1] !== ":") return false;
  if (label.trim() === "" || label.startsWith("^") || label.length > 999) return false;
  index += 2;
  while (line[index] === " ") {
    index++;
  }
  if (line[index] === "<") {
    index++;
    let closed = false;
    while (index < line.length) {
      if (line[index] === "\\" && index + 1 < line.length) {
        index += 2;
        continue;
      }
      if (line[index] === "<") return false;
      if (line[index] === ">") {
        index++;
        closed = true;
        break;
      }
      index++;
    }
    if (!closed) return false;
  } else {
    const destStart = index;
    let depth = 0;
    while (index < line.length && line[index] !== " " && line[index] !== "\t") {
      if (line[index] === "\\" && index + 1 < line.length) {
        index += 2;
        continue;
      }
      const code = line.charCodeAt(index);
      if ((code >= 0x01 && code <= 0x1f) || code === 0x7f) return false;
      if (line[index] === "(") depth++;
      if (line[index] === ")") depth--;
      if (depth < 0 || depth > 32) return false;
      index++;
    }
    if (index === destStart || depth !== 0) return false;
  }
  if (index === line.length) return true;
  if (line[index] !== " ") return false;
  while (line[index] === " ") {
    index++;
  }
  if (index === line.length) return true;
  const opening = line[index];
  const closing = opening === "(" ? ")" : opening;
  if (opening !== "\"" && opening !== "'" && opening !== "(") return false;
  index++;
  while (index < line.length && line[index] !== closing) {
    index++;
  }
  if (line[index] !== closing) return false;
  index++;
  while (line[index] === " ") {
    index++;
  }
  return index === line.length;
}
