// The Part 5 self-audit checklist, split into the clauses a document can fail
// one at a time, with what the audit reads of each. It is data and nothing
// else: it imports nothing and computes nothing, so no Jev answer can reach it.
//
// One rule decides what a clause is: a demand a document can fail while
// meeting the rest of its line. An "or" stays one clause. A condition or an
// exemption is written into the demand it limits, and is not a clause.
//
// A clause's needs name what a run must have for its checks to run:
//
// - markdown: the document is a Markdown file, ending in .md or .markdown.
//   The text audit reads a .txt file as plain text, and the design audit
//   does not read one.
// - jev-route: the run explicitly previews or requests the Jev second opinion.
//   Either audit accepts --jev-preview. A send needs --send on the design
//   audit and --jev with --send on the text audit.
// - send: the run requests a send of eligible openings after agreement.
//   A preview sends nothing and receives no answer.
// - front-matter: a leading "---" block is read as front matter. Both
//   audits read it so, except the plain text audit with --no-front-matter,
//   which reads it as text. Both Jev routes refuse that option.
// - before: the run compares the document with its original. Only the plain
//   text audit does, given --before and one file. The design audit and both
//   Jev routes refuse that option.
//
// Both user-invoked audits can also prompt on an opening with no prose. The
// prompt establishes no fault on the task, scope or audience clauses.
//
// The test of this module measures each need by running those commands with
// and without what the need names, with a stand-in for the transport.

/**
 * Every item of the self-audit checklist in `skills/iso-24495-5/SKILL.md`, in
 * order, each with its checklist line word for word and its clauses.
 *
 * A clause's state says what the audit can do with it today. Its checks name
 * the rules or Jev gates that can report on it, its needs say what a run
 * must have for those checks to run, and its limits say what the checks miss.
 * A clause with no check has no needs and no limits.
 */
export const CHECKLIST: readonly ChecklistItem[] = [
  {
    item: 1,
    line: "- [ ] **Hierarchy depth:** Are there 3 or fewer heading levels below the title?",
    clauses: [
      {
        id: "1a", demand: "The document has 3 or fewer heading levels below its title.", state: "fault",
        checks: [{ rule: "heading-depth", kind: "offline" }], needs: [],
        limits: [
          "It reads Markdown headings and reports those deeper than level 4. It counts the absolute level, not the levels below the title, so under a level-2 title a heading 3 levels below it is reported. An HTML heading such as `<h5>Deep</h5>` is not reported, while a `#####` line inside an HTML block such as `<div>` can be, though it shows as text.",
        ],
      },
    ],
  },
  {
    item: 2,
    line: "- [ ] **Heading quality:** Does each heading state its section's message, or a name its genre expects, free of wordplay and of terms not yet explained?",
    clauses: [
      { id: "2a", demand: "Each heading states its section's message, or is a name its genre expects.", state: "not-read", checks: [], needs: [], limits: [] },
      { id: "2b", demand: "No heading uses wordplay.", state: "not-read", checks: [], needs: [], limits: [] },
      {
        id: "2c", demand: "No heading uses a term the document has not yet explained.", state: "fault",
        checks: [{ rule: "heading-acronym-undefined", kind: "offline" }], needs: ["markdown"],
        limits: [
          "It looks for acronyms rather than other terms a reader may find hard, so `## Configure the sharding rules` can go unreported. It can report a word of 2 to 4 capitals, as the audit reads the heading, in a Markdown heading of level 2 to 6. A level-1 heading, such as `# Configure CORS headers`, and a word the audit reads as 5 or more capitals, such as `CORSX`, can go unreported. An HTML comment inside a word splits it for the audit, so `CORS` in `## Configure CORS<!--split-->X headers` can be reported. It judges where a heading sits by the heading's first source line, so it can report some headings inside lists and quotations and skip others, such as `> ## Configure CORS headers` and `- ## Configure CORS headers`. A `##` heading continuing a list item can be reported two or three spaces in, and skipped four spaces in. An underlined heading in a quotation can be reported four spaces in, and skipped two spaces in. An acronym written with dots, such as `C.O.R.S.`, can go unreported.",
          "It flags some names written in capitals as acronyms, such as `TODO`, `PHP` and `AMD`, as in `## Recent changes and TODO` or `## Install the PHP Mailer`. Its finding says that some flagged words are names, and that a name can be left as it is.",
          "It can report an acronym on its shipped list of 1342 and can miss others, such as `PVC` in `## Cut the PVC pipes` and `NFT` in `## Mint an NFT today`.",
          "An acronym that the `acronym-undefined` rule reports anywhere in the document, even below the heading, can go unreported in a heading, as with `The CORS rules apply` below `## Configure CORS headers`. A heading the rule skips can still take an acronym's first use, as `# CORS guide` can, and then a later heading using it can go unreported.",
          "It can count an acronym as explained by earlier text that spells it out, including code, front matter and headings it skips. It can accept words that spell the acronym without meaning it, so `Cats Often Run Sideways (CORS)` in code can count. A bare expansion such as `Cross Origin Resource Sharing` can count in an earlier heading, but in a paragraph it can leave the warning. `Cross Origin Resource Sharing (CORS)` in a paragraph can count, and so can `CORS: Cross Origin Resource Sharing` in code.",
          "It passes over some headings to avoid false warnings, so it can miss an acronym in a heading. It can pass over `## CORS`, a heading of one word, and `## Origin rules (CORS)`, where the acronym follows an opening round bracket. It can pass over a heading whose own words spell the acronym, as in `## Cats Often Run Sideways CORS rules`. It can also pass over two acronyms, as in `## CORS and WAF setup`, or an acronym before a colon, as in `## CORS: allowed origins`. It can pass over a slash list item, as in `## Origins / CORS`, a name before the acronym, as in `## Acme CORS`, a badge on a heading's first line, or a set of three or more headings of one level that end alike after a dash.",
          "It was measured once on 63 warnings sampled from public READMEs and contributing guides. Of the 44 it kept, 38 were right: 86.4 per cent, with a 95 per cent interval of 72.7 to 94.8 per cent. Every right warning concerned an acronym its readers would know. A project's own list in `.iso-24495-4/acronyms.json` can stop an acronym being reported. The measurement used an empty project list, so how a list changes the figure is unmeasured.",
          "It can set a whole document aside, as when `## QZX (Quick Zone Xfer) notes` explains an acronym that the `acronym-undefined` rule reports below it, in `The QZX tool runs daily.`",
        ],
      },
    ],
  },
  {
    item: 3,
    line: "- [ ] **Navigation:** Does a document with 6 or more sections carry a table of contents worded identically to its headings?",
    clauses: [
      {
        id: "3a", demand: "A document with 6 or more sections carries a table of contents.", state: "fault",
        checks: [{ rule: "contents-list", kind: "offline" }], needs: ["markdown"],
        limits: [
          "It reads a document only when it counts 6 or more level-2 headings outside any Markdown list or quotation, and takes those as its sections. It does not count an HTML heading such as `<h2>Six</h2>`, but it can count a `##` line that shows as text, such as one inside an HTML block like `<div>`. It can also count a heading inside an HTML `<blockquote>`.",
          "Under a contents heading, such as Contents or Table of contents, a list item or table body row outside any Markdown quotation can satisfy it even when it is not a link, such as `- bananas`. So can one inside an HTML `<blockquote>`. Some entries that render do not, such as `- :` or the row `| - |`. A paragraph there can satisfy it when it holds a link to a fragment and little else, such as `[Install](#install)`, and text in square brackets can count as a link, as in `[Install](#install) [draft]`. Other words can stop it, as in `Install` or `Read [Install](#install).`, and so can a link whose title holds a parenthesis, such as `[Install](#install \"Step (1)\")`, or whose text runs over a line.",
          "Two or more links to fragments in the opening, outside any Markdown quotation, can also satisfy it, even when neither reaches a heading, if they sit in one list, in the body rows of one table, or in one paragraph that would count under a contents heading. So can a list inside an HTML `<blockquote>`. Some are not counted, such as a link whose text runs over a line or one whose fragment holds a malformed escape such as `#%zz`. A link with a title in brackets, such as `[One](#one (Hint))`, can be counted in a list or in a table's body rows, but it can stop a whole paragraph counting, so `[One](#one (Hint)), [Two](#two), [Three](#three)` does not satisfy it. `Read [One](#one) and [Two](#two).` as a paragraph does not satisfy it, though the same sentence in a list item can. Two links in a table's header row do not, nor do `[One](#one)` and `[Two](#two)` as two separate paragraphs outside a list. In a reference link whose text runs over a line, such as `- [One` followed by `x][o]`, the second line's `[o]` can be read as a link of its own. It does not check that every section is listed.",
        ],
      },
      {
        id: "3b", demand: "The table of contents is worded identically to the headings.", state: "fault",
        checks: [{ rule: "contents-list", kind: "offline" }], needs: ["markdown"],
        limits: [
          "It can compare links that reach a level-2 section by fragment, under a contents heading or among two or more links to fragments in one list, table or paragraph of the opening. Some such links are not compared, such as one with a title like `[Wrong](#one \"Step\")`, an inline link whose text runs over a line, or one in a Markdown quotation or a table's header row, though one inside an HTML `<blockquote>` can be compared. A paragraph outside a list or table can be compared when, apart from what it reads as links, it holds little else. Some syntax does not stop it, such as the escaped full stop `\\.`, a code span holding `!` or an HTML comment, even one holding words, but other words can, so `See [Wrong](#one).` is not compared. Text in square brackets can count as a link for this, as in `[Wrong](#one) [draft]` or `[Begin](#two junk)`. In a reference link whose text runs over a line, such as `- [Wrong` followed by `x][w]`, the second line's `[w]` can be compared instead. An entry that is not a link, or a link to a fragment that matches none of its sections, such as `#missing`, is not compared.",
          "It reads a document only when it counts 6 or more level-2 headings outside any Markdown list or quotation. It can count a `##` line that shows as text, such as one inside an HTML block like `<div>`, and a heading inside an HTML `<blockquote>`.",
        ],
      },
    ],
  },
  {
    item: 4,
    line: "- [ ] **Numbering:** Are headings numbered only where a reader must cite one by its identifier?",
    clauses: [
      {
        id: "4a", demand: "Headings are numbered only where a reader must cite one by its identifier.", state: "fault",
        checks: [{ rule: "uncited-numbering", kind: "offline" }], needs: ["markdown"],
        limits: [
          "It asks whether readers need the numbers when at least two headings outside lists and quotations start with numeric identifiers, and two are neighbours such as 1. and 2. or 2. and 2.1. It excludes the first level-1 heading and can read a document without a title. A dotted identifier counts only below a heading that opens with its parent number. The number must appear in the source without formatting, escapes or character references. Change logs and licences are exempt by file name.",
          "It searches for number citations, including words up to ninety-nine, ranges, dotted identifiers and numbers in links or paths. For example, section 2, the second step and #2-setup can each cite heading 2. It also searches wrapped text, code, comments and front matter. It skips the counted headings and contents sections, including On this page. A number that looks like a citation can quiet the check, and the check passes over numbering above ninety-nine.",
          "It abstains and tells you why if front matter may carry a block into the body, a fence may belong to HTML or a table, or a numbered or contents heading has an uncertain boundary. It also abstains for the whole file when an empty list item or quotation, such as `-` or `>` alone, stands anywhere above a line shaped like a fence, however far apart they are. These checks can also set aside some valid heading pairs. The whole-document set-aside rules still apply.",
          "The project can declare headingNumbers by exact path in .iso-24495-4/document-facts.json. Use cited to suppress the question or not-cited to turn it into advice to remove the numbers. The report counts any change. Only a declaration can tell the check about citations from outside the file.",
        ],
      },
    ],
  },
  {
    item: 5,
    line: "- [ ] **Chunking:** Does each chunk carry one idea, separated from the next by a blank line?",
    clauses: [
      { id: "5a", demand: "Each chunk carries one idea.", state: "not-read", checks: [], needs: [], limits: [] },
      { id: "5b", demand: "Each chunk is separated from the next by a blank line.", state: "not-read", checks: [], needs: [], limits: [] },
    ],
  },
  {
    item: 6,
    line: "- [ ] **Structure fit:** Are sequences in ordered lists, sets in bullets, and forks in a decision table or labelled conditions, with a legal document's clause identifiers exempt?",
    clauses: [
      {
        id: "6a", demand: "Sequences are in ordered lists, except a legal document's clause identifiers.", state: "fault",
        checks: [{ rule: "prose-enumeration", kind: "offline" }], needs: [],
        limits: [
          "It can report a prose block that holds rank 1 among at least 3 ranks, written as ordinal words such as `first` or as the numbers 1 to 6 in forms such as `1.` or `(1)`. It misses some, such as `Steps (1), (2) and (3) are required.`, where punctuation touches the numbers, or `**(1)**` in a block that also holds a link. It does not report `Open the box, then lift the lid, then read the note.`, nor the same steps written as separate bullets. It cannot tell a numbered set from a sequence, so `Bring: (1) gloves, (2) goggles and (3) boots.` is reported as well.",
          "It has no exemption for a legal document's clause identifiers.",
        ],
      },
      { id: "6b", demand: "Sets are in bulleted lists.", state: "not-read", checks: [], needs: [], limits: [] },
      { id: "6c", demand: "Forks are in a decision table or labelled conditions.", state: "not-read", checks: [], needs: [], limits: [] },
    ],
  },
  {
    item: 7,
    line: "- [ ] **Comparisons:** Is the table tested at a named target width, or are labelled records used because no width is named?",
    clauses: [
      { id: "7a", demand: "A table is tested at a named target width, or labelled records are used because no width is named.", state: "not-read", checks: [], needs: [], limits: [] },
    ],
  },
  {
    item: 8,
    line: "- [ ] **Restraint:** Is every bulleted item one paragraph on one idea, nested no deeper than 2 levels, with longer material promoted to a subsection?",
    clauses: [
      {
        id: "8a", demand: "Each bulleted item is one paragraph.", state: "fault",
        checks: [{ rule: "bullet-paragraphs", kind: "offline" }], needs: ["markdown"],
        limits: [
          "It reports an unordered list item that holds two or more paragraphs and nothing else, on its marker line, and names how many. A loose list, one with blank lines between its items, is read item by item, so items of one paragraph each give nothing. Ordered items are not read, such as `1. One` with a second paragraph.",
          "An item that holds anything but paragraphs is not read, so an item of two paragraphs and a code block is missed. That covers any line in it that may start another block, such as a fence, indented code, a quotation, a list, a heading, a table's delimiter row, an underline, a thematic break, HTML or `$$`, and any line holding `]:`, which may define a link. A paragraph that is one code span and nothing else, such as `` `make test` ``, counts as code. White space at its ends that commonmark.js drops, such as a no-break space, does not count.",
          "It reads an item only when its marker line is up to three spaces, a `-`, `*` or `+`, one to four spaces and text. So items in quotations, on another item's line, four or more columns in, or with only white space on the marker line, such as a form feed, are not read. Nor is an item with a tab in the indentation of any line that is not blank, from its marker line to the line that ends it, or with a line four or more columns past its text. It ends at a less indented line after a blank line, or at a bullet with text at its marker's indent. Any other less indented line straight below its text leaves it unread, such as a lazy line or `2. Two`.",
          "It reports only items it is sure of, so some are missed. It reads no item that holds or stands below a line holding the start of HTML that runs past a blank line, such as `<!--`, `<?`, `<!DOCTYPE` or `<pre`, or that Bun's renderer reads as one, such as `<style/>`. Nor does it read one below a line shaped like a fence, such as ```` ``` ```` or `> ~~~`, or below a line that opens an empty quotation or list item, such as `> >` or `-`. Such a line counts wherever it stands, in code too. Nor does it read an item with a `<` on any line between it and the blank line above it, or on the first line of a text that starts with a byte order mark.",
          "It counts paragraphs, not ideas, so a label paragraph above its body, such as `**Windows:**`, is reported. So is an item whose other paragraph is an image alone, such as `![shot](a.png)`, or shows nothing, such as `&nbsp;` alone. It reads CommonMark's blocks, not what a browser makes of raw HTML, so an item below a paragraph that leaves a tag such as `<details>` open is still read.",
        ],
      },
      { id: "8b", demand: "Each bulleted item holds one idea.", state: "not-read", checks: [], needs: [], limits: [] },
      {
        id: "8c", demand: "Bulleted items are nested no deeper than 2 levels.", state: "fault",
        checks: [{ rule: "bullet-depth", kind: "offline" }], needs: ["markdown"],
        limits: [
          "It can report a Markdown bullet nested more than 2 unordered list items deep, counting the item itself. It counts across a quotation but not an ordered list, so a bullet beneath an ordered item beneath a bullet has depth 2 and passes. It misses some lists that render nested, such as nested HTML `<ul>` lists, or `-` above `  -` above `    - Three`.",
        ],
      },
      { id: "8d", demand: "Longer material is promoted to a subsection.", state: "not-read", checks: [], needs: [], limits: [] },
    ],
  },
  {
    item: 9,
    line: "- [ ] **Callouts:** Does each change what the reader does, with adjacent ones merged and each named in a word?",
    clauses: [
      { id: "9a", demand: "Each callout changes what the reader does.", state: "not-read", checks: [], needs: [], limits: [] },
      {
        id: "9b", demand: "Adjacent callouts are merged.", state: "fault",
        checks: [{ rule: "adjacent-alerts", kind: "offline" }], needs: ["markdown"],
        limits: [
          "It reads a GitHub alert as a callout: a quotation outside every list and quotation whose first line is its marker alone, such as `> [!NOTE]`, with only spaces or tabs after it. The marker may name `NOTE`, `TIP`, `IMPORTANT`, `WARNING` or `CAUTION`, in any letter case. Other callouts are not read, such as a bold `**Note:**` line, an HTML `<div>` or an admonition such as `!!! note`.",
          "It reports an alert that follows an alert of the same kind with only blank lines between, on the later alert's marker line, so three in a row give two findings. Alerts of different kinds are not reported, even with nothing between them, such as a `NOTE` and then a `WARNING`. Nor are alerts with anything else between them, such as a paragraph, a comment, a link definition, a thematic break or a zero-width space.",
          "It reports only alerts it is sure of, so some adjacent alerts are not reported. One example is an alert straight below a line that is not blank, such as a heading or `<div>`. Another is an alert whose next line is not text in it, such as `> ---`, `>`, `> |---|` or `> <b>Note</b> said.`. So is an alert with an underline or a row of dashes, such as `> ===` or `> ---`, on any line up to the next blank line. So is an alert with text after its marker. So is every alert of a kind the text also defines as a link label, such as `[!NOTE]: notes.md`. So is every alert below a line that holds a `<`, as all HTML starts with one. A `<` counts wherever it stands: in closed HTML such as `<kbd>Ctrl</kbd>`, in a comment, in code, or in text such as `a < b`. So is every alert below a line that opens an empty quotation or list item, such as `> >`, `>>`, `-` or `> 1.`. That is a line of only markers, spaces and tabs that holds a list marker or two or more `>`, though a lone `>` does not count. Such a line counts wherever it stands, in code too and as a thematic break such as `- - -`.",
          "It does not read what the alerts say, so two alerts on unrelated subjects are reported, though the clause asks to merge only those serving one purpose.",
        ],
      },
      { id: "9c", demand: "Each callout is named in a word.", state: "not-read", checks: [], needs: [], limits: [] },
    ],
  },
  {
    item: 10,
    line: "- [ ] **Signal consistency:** Does each device carry one meaning, no two devices carry the same meaning, and no meaning ride on a device alone?",
    clauses: [
      { id: "10a", demand: "Each device carries one meaning.", state: "not-read", checks: [], needs: [], limits: [] },
      { id: "10b", demand: "No two devices carry the same meaning.", state: "not-read", checks: [], needs: [], limits: [] },
      {
        id: "10c", demand: "No meaning rides on a device alone.", state: "advisory",
        checks: [{ rule: "colour-reference", kind: "offline" }], needs: ["markdown"],
        limits: [
          "It prompts for common English colour words in visible Markdown prose. It misses other shades, colour codes and words in headings, tables or code blocks. It also misses colour shown only in images and words in HTML image alternative text.",
          "It also prompts when a colour word has another meaning or the text already identifies the item. The reader decides whether colour carries meaning on its own.",
        ],
      },
    ],
  },
  {
    item: 11,
    line: "- [ ] **Alternatives:** Is a text alternative present only beside a picture or diagram, or beside a table whose headers miss values or whose order breaks the comparison?",
    clauses: [
      { id: "11a", demand: "A text alternative is present only beside a picture or diagram, or beside a table whose headers miss values or whose order breaks the comparison.", state: "not-read", checks: [], needs: [], limits: [] },
    ],
  },
  {
    item: 12,
    line: "- [ ] **Links and images:** Does link text name its destination, does a meaningful image say what it shows, and is a decorative one marked as decorative?",
    clauses: [
      {
        id: "12a", demand: "Link text names its destination.", state: "fault",
        checks: [{ rule: "link-text", kind: "offline" }], needs: [],
        limits: [
          "It can report link text that is empty, a bare web address, or one of a fixed list of vague labels such as `click here`. It skips some links that render, such as `[here]()`, the autolink `<https://example.org>` or `[&#104;ere](repair.md)`. It removes some marks first, so `[h_ere](x)` is reported as `here`, and it can report text that begins with a web address even when words follow, such as `[https://example.org is the guide](x)`. Other text can pass even when it names the wrong destination, such as `[repair guide](install.md)`.",
          "Some links that run over a line are not read, though they still render, such as `[here](` with the destination on the next line, `[here](repair.md` with `\"Repair\")` on the next line, or `[click` with `here][r]` on the next line. Some are read, such as `[click` with `here](repair.md)` on the next line, or `[click here](repair.md \"Repair (advanced)` with `manual\")` on the next. In `[click` with `here][here]` on the next line, the second line is read as the link `[here]`.",
        ],
      },
      {
        id: "12b", demand: "A meaningful image says what it shows.", state: "fault",
        checks: [{ rule: "image-alt", kind: "offline" }, { rule: "generic-alt", kind: "offline" }], needs: [],
        limits: [
          "It can report a Markdown image with empty alternative text and a HyperText Markup Language (HTML) image with no alt attribute. It skips some that render, such as `![]()`, and other text in an HTML tag can pass for an alt attribute, such as `data-alt=\"\"`. `<img src=\"chart.png\" alt=\"\">` is taken as decorative and not reported, even when the image is meaningful, but `<img src=\"chart.png\" alt>` is reported. A title reading decorative marks a Markdown image as decorative only in this form: `![](chart.png \"decorative\")`, or `![][c]` with `[c]: chart.png \"decorative\"` on a line of its own. In that form nothing stands between the brackets of `![]`, and one space comes before the title. In a heading a tab can stand there instead, though only Bun's renderer then shows an image. The title can be in any letter case, in double or single quotes. The destination holds no space, quote, backslash, angle bracket or parenthesis, and no Unicode space, separator, control or format character. Nor does it hold a lone surrogate, which is half of a pair of code units that encode one character. Only a string passed to the audit from code can hold one. Nothing on the image's line is a code span, an HTML tag or an escape. Outside a heading, no tab stands in the text of its line. A reference image comes after no other image syntax in its paragraph. Its definition starts its line and has one space after the colon. Its label holds only American Standard Code for Information Interchange (ASCII) letters and digits, spaces, hyphens and underscores. No other text in the document is shaped like a definition, as `[x]:` is, with a label of the same ASCII letters and digits. Nor is any text shaped like one with a label holding a character beyond ASCII. Written any other way, an image with empty alternative text and that title is still reported, even where a renderer shows the title. The exceptions are the images this limit and the one on lines say are skipped. To clear such a finding, write the image in the form above. The reported spellings named next are examples, not a complete list. Images still reported include `![](chart(1).png \"decorative\")`, `![](<chart.png> \"decorative\")` and `![](chart.png (decorative))`. So are `![](chart.png  \"decorative\")` with two spaces, `![](chart.png \"decorative\" )` and `![](my'chart.png \"decorative\")`. So is a destination holding a no-break space, the next-line character, a zero-width space or a lone surrogate. So is a title written with a character reference, such as `![](chart.png \"&#100;ecorative\")`, which renderers read as decorative. So is an image on a line with a code span, an HTML tag or an escape, as in `<b>bold</b> ![](chart.png \"decorative\")`. Bun's renderer, though not the CommonMark reference, shows the title in `![](my\\ chart.png \"decorative\")`, and in a paragraph where a tab comes before the title. Both are reported. A reference image is reported when its definition's title is on the line below, or when other image syntax comes before it, as in `![x](a.png) ![][c]`. So is one beside another definition that could match its label, such as `[C]: other.png`, or text shaped like one, such as `See [c]: here.`. So is one in a document holding `[ß]: other.png`, or `[é]:` inside a destination, as in `[c]: a[é]:b \"decorative\"`. Text shaped like that has the same effect in a paragraph, in code, in an HTML comment, in a title or in alternative text. Neither renderer reads it as a definition there. Such text does not affect an inline image. It also skips `![][c]` when a tab, not a space, separates the parts of its definition. Text that renders no image can still be reported, such as `![](<chart.png>x \"decorative\")`. Text that renders no image goes unreported when it carries such a title in a raw HTML block, or in an earlier link's destination or title. In an earlier link it looks like `[t](<a) ![][c]>)` or `[t](a 'x) ![](chart.png \"decorative\")')`.",
          "It cannot tell whether the text says what the image shows, so `![nonsense](chart.png)` passes. Text that looks like HTML can still be reported, as in `![The <img> tag](chart.png)`.",
          "Some images that run over a line are not reported, though they still render, such as `![](` with the destination on the next line, or `![](chart.png` with `\"Chart\")` on the next line.",
          "The `generic-alt` check can report alternative text that is only one word naming the kind of image, or only an image's file name. The words are image, picture, photo, screenshot, graphic, figure, diagram, icon and logo, in any letter case, so `![Logo](logo.png)` is reported. A file name holds no space, slash or backslash, and ends in `.png`, `.jpg`, `.jpeg`, `.gif`, `.svg`, `.webp`, `.bmp`, `.ico`, `.tif`, `.tiff` or `.avif`, in any letter case. So `![IMG_0042.jpg](photo.jpg)` is reported. Emphasis and code marks and spaces at either end are not read, paired or not, so `![**logo**](logo.png)` is reported too. A mark inside the text stays, so `![lo_go](logo.png)` passes. A title does not clear a finding, even a decorative one, as in `![logo](logo.png \"decorative\")`. To clear a finding, say what the image shows, as in `![Acme logo](logo.png)`. For an image that adds nothing to the text beside it, empty the alternative text and mark it decorative instead, as in `![](logo.png \"decorative\")`. The passing forms named next are examples, not a complete list. Text that says more passes, such as `an image`, `Figure 1`, `logos` or `Image:`, and so does a path such as `images/chart.png`. So does a word written with a character reference, such as `&#108;ogo`, or with a letter beyond ASCII, such as a dotted capital I in place of the I of Image.",
          "The `generic-alt` check reads Markdown images, inline or by reference, including one in a table, a link or a heading. It finds them in each line as the audit reads it, with HTML tags, code spans and escapes set aside. It finds an HTML image by its `<img` tag, and reads its alt attribute, as in `<img src=\"logo.png\" alt=\"logo\">`. It reads no other attribute, so `data-alt=\"logo\"` passes. Found this way, some spellings of an image that renders are missed, and some text that renders no image is reported. The cases named next are examples, not a complete list. It skips an image with nothing between its parentheses, such as `![logo]()`, though `![logo]( )` is read. It skips a reference image whose label has no definition, such as `![logo][l]` alone. It also skips one whose label holds HTML, a code span or an escape, as in `![logo][<b>]`, `![logo][a<b>]` or `![logo][a\\_]`, even where that label is defined. With the label `[a]` and `[a]: logo.png`, the image is reported. An image whose alternative text holds another image is read as written, so `![![logo](a.png)](b.png)` passes, though a renderer reads its alternative text as logo. It skips an image whose alternative text or destination runs over a line, such as `![logo](` with the destination on the next line. It skips an HTML image with a blank line inside its tag, and it skips code, front matter and HTML comments. It skips an HTML image in a link's destination or title, or in an image's alternative text, which a renderer shows as text, as in `[guide](a.md \"<img alt='logo'>\")`. It skips one there in a raw HTML block such as `<div>` too, where a renderer shows the image. Text that renders no image can still be reported, such as image syntax in a raw HTML block like `<div>`, or in an earlier link's destination, as in `[t](<a) ![logo](a.png)>)`. So can an `<img` tag inside another tag's attribute, as in `<span title=\"<img alt='logo'>\">`. Written as `&lt;img` there, it passes.",
        ],
      },
      {
        id: "12c", demand: "A decorative image is marked as decorative.", state: "fault",
        checks: [{ rule: "image-alt", kind: "offline" }], needs: [],
        limits: [
          "It can report a Markdown image with empty alternative text. A title reading decorative marks it as decorative only in this form: `![](decoration.png \"decorative\")`, or `![][dec]` with `[dec]: decoration.png \"decorative\"` on a line of its own. In that form nothing stands between the brackets of `![]`, and one space comes before the title. In a heading a tab can stand there instead, though only Bun's renderer then shows an image. The title can be in any letter case, in double or single quotes. The destination holds no space, quote, backslash, angle bracket or parenthesis, and no Unicode space, separator, control or format character. Nor does it hold a lone surrogate, which is half of a pair of code units that encode one character. Only a string passed to the audit from code can hold one. Nothing on the image's line is a code span, a HyperText Markup Language (HTML) tag or an escape. Outside a heading, no tab stands in the text of its line. A reference image comes after no other image syntax in its paragraph. Its definition starts its line and has one space after the colon. Its label holds only American Standard Code for Information Interchange (ASCII) letters and digits, spaces, hyphens and underscores. No other text in the document is shaped like a definition, as `[x]:` is, with a label of the same ASCII letters and digits. Nor is any text shaped like one with a label holding a character beyond ASCII. Written any other way, an image with empty alternative text and that title is still reported, even where a renderer shows the title. The exceptions are the images this limit and the one on lines say are skipped. To clear such a finding, write the image in the form above. The reported spellings named next are examples, not a complete list. Images still reported include `![](decoration(1).png \"decorative\")`, `![](<decoration.png> \"decorative\")` and `![](decoration.png (decorative))`. So are `![](decoration.png  \"decorative\")` with two spaces, `![](decoration.png \"decorative\" )` and `![](my'decoration.png \"decorative\")`. So is a destination holding a no-break space, the next-line character, a zero-width space or a lone surrogate. So is a title written with a character reference, such as `![](decoration.png \"&#100;ecorative\")`, which renderers read as decorative. So is an image on a line with a code span, an HTML tag or an escape, as in `<b>bold</b> ![](decoration.png \"decorative\")`. Bun's renderer, though not the CommonMark reference, shows the title in `![](my\\ decoration.png \"decorative\")`, and in a paragraph where a tab comes before the title. Both are reported. A reference image is reported when its definition's title is on the line below, or when other image syntax comes before it, as in `![x](a.png) ![][dec]`. So is one beside another definition that could match its label, such as `[DEC]: other.png`, or text shaped like one, such as `See [dec]: here.`. So is one in a document holding `[ß]: other.png`, or `[é]:` inside a destination, as in `[dec]: a[é]:b \"decorative\"`. Text shaped like that has the same effect in a paragraph, in code, in an HTML comment, in a title or in alternative text. Neither renderer reads it as a definition there. Such text does not affect an inline image. It skips some images that render, such as `![]()`, or `![][dec]` when a tab, not a space, separates the parts of its definition. Text that renders no image can still be reported, such as `![](<decoration.png>x \"decorative\")`. Text that renders no image goes unreported when it carries such a title in a raw HTML block, or in an earlier link's destination or title. In an earlier link it looks like `[t](<a) ![][dec]>)` or `[t](a 'x) ![](decoration.png \"decorative\")')`.",
          "`<img src=\"decoration.png\" alt=\"\">` is taken as marked, but `<img src=\"decoration.png\" alt>`, which HTML also reads as empty, is reported.",
          "A decorative image described in words can pass, such as `![Blue swirl](decoration.png)`.",
          "Some images that run over a line are not reported, though they still render, such as `![](` with the destination on the next line, or `![](decoration.png` with `\"Swirl\")` on the next line.",
        ],
      },
    ],
  },
  {
    item: 13,
    line: "- [ ] **Tables heard:** Does every table carry a header row, with headers that identify each value beneath them?",
    clauses: [
      { id: "13a", demand: "Every table carries a header row.", state: "not-read", checks: [], needs: [], limits: [] },
      {
        id: "13b", demand: "Each header identifies the values beneath it.", state: "fault",
        checks: [{ rule: "table-header", kind: "offline" }], needs: [],
        limits: [
          "It can report a pipe table whose header has an empty column name, such as `| Name | |`. A cell that renders blank, such as `&#32;`, can pass, and a header cell holding a code span with an escaped pipe can be reported. A header with wording, such as `| Thing | Stuff |`, can pass whatever the wording says. It does not read an HTML table as a table, so `<th></th>` is not reported.",
          "It can take a line holding a pipe, followed by a line of dashes, as a table header, so it can report text that is not a table, such as `plain text |` above `---`, or a line of an HTML table.",
        ],
      },
    ],
  },
  {
    item: 14,
    line: "- [ ] **Reading order:** Does document order match reading order, with each sidebar and displaced callout given its own heading?",
    clauses: [
      { id: "14a", demand: "Document order matches reading order.", state: "not-read", checks: [], needs: [], limits: [] },
      { id: "14b", demand: "Each sidebar and displaced callout is given its own heading.", state: "not-read", checks: [], needs: [], limits: [] },
    ],
  },
  {
    item: 15,
    line: "- [ ] **Opening block:** Does the document open with its title, a one-line purpose naming the reader's task and scope, the primary audience, and a version or date?",
    clauses: [
      {
        id: "15a", demand: "The document opens with its title.", state: "fault",
        checks: [{ rule: "opening-title", kind: "offline" }], needs: ["markdown"],
        limits: [
          "It can report a document with no Markdown level-1 heading. A document whose title does not come first is not reported, as when `Read this first.` comes above `# Guide`. An HTML title such as `<h1>Guide</h1>` is not read, so a document titled only that way can be reported.",
          "Both audits print it before any optional Jev step.",
        ],
      },
      { id: "15b", demand: "The purpose is one line.", state: "not-read", checks: [], needs: [], limits: [] },
      {
        id: "15c", demand: "The purpose names the reader's task.", state: "fault",
        checks: [{ rule: "purpose:fail", kind: "jev" }, { rule: "purpose:diagnosis:neither", kind: "jev" }],
        needs: ["markdown", "jev-route", "send"],
        limits: [
          "A fail says the opening does not name both the task and the scope. On its own it does not say which is missing, so it does not say whether 15c or 15d failed. A diagnosis of neither says both are missing.",
          "It can fail an opening or stay unsure, and never passes one.",
        ],
      },
      {
        id: "15d", demand: "The purpose names its scope.", state: "fault",
        checks: [{ rule: "purpose:fail", kind: "jev" }, { rule: "purpose:diagnosis:neither", kind: "jev" }],
        needs: ["markdown", "jev-route", "send"],
        limits: [
          "A fail says the opening does not name both the task and the scope. On its own it does not say which is missing, so it does not say whether 15c or 15d failed. A diagnosis of neither says both are missing.",
          "It can fail an opening or stay unsure, and never passes one.",
        ],
      },
      { id: "15e", demand: "The opening names the primary audience.", state: "not-read", checks: [], needs: [], limits: [] },
      {
        id: "15f", demand: "The opening gives a version or date.", state: "fault",
        checks: [{ rule: "opening-version-date", kind: "offline" }], needs: ["markdown", "front-matter"],
        limits: [
          "It asks a question as an advisory, rather than stating a fault.",
          "It needs a Markdown level-1 title, though not every one counts, such as `> # Guide`. It does not read an HTML title such as `<h1>Guide</h1>`, but it can take a `#` line that shows as text, such as one inside an HTML block like `<div>`, as one. A file named README, CONTRIBUTING, SECURITY or PULL_REQUEST_TEMPLATE is exempt, with or without an extension, even a two-part one such as `README.fr.md`. So can one in another letter case, such as `readme.MD`, but a longer name such as `README-fr.md` is not. It is off when front matter is read as text.",
          "It recognises a version or date in set forms, such as `Version: 1.2`, `Date: 3 March 2026`, a title suffix such as `(Version 1.2)`, or a front matter field. Some forms are not recognised, such as `Version: 2`, `Version: banana` or the title suffix `(2.0)`. In front matter that begins on the first line and parses as YAML, a key named version, date, updated or last_updated, in any letter case, can silence it when its value is a finite number or text that is not blank, even `version: banana` or the quoted `'true'`. The key counts at the top level, or directly under a key named `metadata` in lower case, but not under another key such as `release`. A value YAML reads as true or false, a list or a map does not count, and a block that does not parse, such as one holding `title: [unclosed`, does not silence it.",
        ],
      },
    ],
  },
  {
    item: 16,
    line: "- [ ] **Overview contents:** Where needed, does it keep the conclusion, the required action and every essential qualification?",
    clauses: [
      { id: "16a", demand: "Where an overview is needed, it keeps the conclusion.", state: "not-read", checks: [], needs: [], limits: [] },
      { id: "16b", demand: "Where an overview is needed, it keeps the required action.", state: "not-read", checks: [], needs: [], limits: [] },
      { id: "16c", demand: "Where an overview is needed, it keeps every essential qualification.", state: "not-read", checks: [], needs: [], limits: [] },
    ],
  },
  {
    item: 17,
    line: "- [ ] **Overview label and detail:** Is the label a heading rather than bold text alone, and has the detail moved to footnotes, an appendix or a collapsible block?",
    clauses: [
      {
        id: "17a", demand: "The overview label is a heading, not bold text alone.", state: "fault",
        checks: [{ rule: "overview-label", kind: "offline" }], needs: ["markdown"],
        limits: [
          "It reads a document only when it counts 6 or more level-2 headings outside any Markdown list or quotation. It can count a `##` line that shows as text, such as one inside an HTML block like `<div>`, and a heading inside an HTML `<blockquote>`.",
          "It asks for a heading worded Overview or Summary before the first content section, and fires on a document with no overview heading at all, though it can take a `## Overview` line that shows as text, such as one inside an HTML block like `<div>`, as one. It can accept other letter cases and a leading number, such as `## 1. OVERVIEW`, but not other wording, such as Executive overview, At a glance or `## 1) OVERVIEW`, nor an HTML heading such as `<h2>Overview</h2>`, nor a heading inside a Markdown list or quotation, such as `> ## Overview`.",
        ],
      },
      { id: "17b", demand: "The detail has moved to footnotes, an appendix or a collapsible block.", state: "not-read", checks: [], needs: [], limits: [] },
    ],
  },
  {
    item: 18,
    line: "- [ ] **Levels:** Are there 3 or fewer levels of detail, and is the optional detail still reachable?",
    clauses: [
      { id: "18a", demand: "There are 3 or fewer levels of detail.", state: "not-read", checks: [], needs: [], limits: [] },
      { id: "18b", demand: "The optional detail is still reachable.", state: "not-read", checks: [], needs: [], limits: [] },
    ],
  },
  {
    item: 19,
    line: "- [ ] **Signposting:** Is the referral near the top or ending the opening section, naming its destination and when to use it, and absent where nothing else exists?",
    clauses: [
      { id: "19a", demand: "The referral is near the top or ends the opening section.", state: "not-read", checks: [], needs: [], limits: [] },
      {
        id: "19b", demand: "The referral names its destination.", state: "fault",
        checks: [{ rule: "link-text", kind: "offline" }], needs: [],
        limits: [
          "It judges link text. It can report a link whose text is empty, a bare web address, or one of a fixed list of vague labels such as `here`. It skips some links that render, such as `[here]()` or the autolink `<https://example.org>`, and it removes some marks first, so `[h_ere](x)` is reported as `here`. Other text can pass even when it names the wrong destination, such as `[installation guide](install.md)`.",
          "It cannot tell a referral from any other link. A referral written without a link, such as `read here: repair.md`, is not read, but an HTML tag that is not a link, such as `<a data-href=\"repair.md\">here</a>`, can be read as one.",
          "Some links that run over a line are not read, though they still render, such as `[here](` with the destination on the next line, `[here](repair.md` with `\"Repair\")` on the next line, or `[click` with `here][r]` on the next line. Some are read, such as `[click` with `here](repair.md)` on the next line, or `[click here](repair.md \"Repair (advanced)` with `manual\")` on the next. In `[click` with `here][here]` on the next line, the second line is read as the link `[here]`.",
        ],
      },
      { id: "19c", demand: "The referral says when to use its destination.", state: "not-read", checks: [], needs: [], limits: [] },
      {
        id: "19d", demand: "There is no referral where nothing else exists.", state: "fault",
        checks: [{ rule: "empty-signpost", kind: "offline" }], needs: ["markdown"],
        limits: [
          "It reads a heading whose whole wording names somewhere else to go, such as `See also`, `Related`, `Related documents`, `Resources`, `Further reading` or `Other languages`. It reads that wording in any letter case, after a leading number such as `7.`, and with symbols at either end set aside, so `## 7. See also:` is read. Other wording is not read, even when it holds one of those words, such as `References`, `Next steps` or `Human resources`. Nor is a bold line such as `**See also**`, an HTML heading such as `<h2>See also</h2>`, or a heading inside a list or a quotation.",
          "It reads the lines from the heading to the next heading at its level or above, or to the end of the text. It reports the heading only when each line is one of these: blank, an HTML comment standing as its own block, a link definition on one line, a thematic break alone or in a quotation, or text of only invisible characters. A deeper heading does not count unless it holds a link or an image, but what sits beneath it does. So `## See also` with only `### Guides` beneath is reported.",
          "Any other line counts as content, so some sections that show a reader nothing are not reported. Examples are an empty list item such as `- `, a thematic break in a list item such as `* ---`, and a footnote body such as `[^1]: guide.md`. So are a link definition whose destination or title is on the next line or follows a tab, a second comment on one line, and a comment ended by `--!>`.",
          "Raw HTML other than a comment always counts, so `<pre>`, `<textarea>`, `<?php ?>`, `<!DOCTYPE html>` and even an empty `<div>` clear the heading. A comment inside a paragraph counts too. So do dashes straight below a link definition, which a renderer can show as text. A character reference such as `&nbsp;` counts, and so does a line of only a byte order mark, a no-break space or a wide space.",
          "Invisible characters are white space, control and format characters other than NUL, and characters Unicode says to show as nothing, such as a zero-width space or a Hangul filler. The blank braille pattern is one too. A lone combining mark counts as content.",
          "It finds headings as the shared structural reading does, as the other layout rules do. So `## See also` straight below `<div>` is read as a heading, although CommonMark makes it part of that HTML block. Where commonmark.js and Bun disagree on whether a heading is code, as below an empty list item such as `- ` holding a fence that a fence line outside the item seems to close, it can follow either.",
          "It does not read what the content says, so `## See also` followed by `None.` passes. Front matter is not read, unless the text is read as having none, when its block can become a heading, as `---`, `related:`, `---` does.",
        ],
      },
    ],
  },
  {
    item: 20,
    line: "- [ ] **Preserved:** On a restructure, was every prose passage and content item kept, with no prose rewritten and no tone changed?",
    clauses: [
      {
        id: "20a", demand: "On a restructure, every prose passage and content item is kept.", state: "fault",
        checks: [{ rule: "restructure-dropped", kind: "offline" }], needs: ["before"],
        limits: [
          "It compares wording, not meaning. A passage reworded reads as dropped, as one removed does, unless 20b's check pairs it as rewritten or reads it with a new table, so a dropped row does not say whether 20a or 20b failed.",
          "It reads the sentences of paragraphs, list items, quotations, table cells and headings, the contents of code blocks, and the alternative text of Markdown images. It does not read front matter unless it is read as text, a raw HTML block such as `<pre>`, or the alternative text of an HTML image. A heading that is gone is counted, not reported, so wording held only in a heading can go unreported. A hard line break inside a heading underlined on the next line reads as a backslash, so that heading is counted as new and as gone.",
          "It compares the words a reader sees, so a changed link destination or image source is not reported, as when `[guide](a.md)` becomes `[guide](b.md)`. Nor is a strike through words that stay, as when `the valve` becomes `the ~~valve~~`, because struck words are still on the page.",
        ],
      },
      {
        id: "20b", demand: "On a restructure, no prose is rewritten.", state: "fault",
        checks: [{ rule: "restructure-rewritten", kind: "offline" }], needs: ["before"],
        limits: [
          "It pairs a unit of the original that has no unchanged copy with a unit of the new version left over, when the two share at least two words and at least half the words of the longer. A word counts as often as it stands, in any letter case, and a bold label such as `**Purpose:**` is set aside. It lists each pair as rewritten, for a person to confirm, and does not read whether the meaning changed. A unit reworded further reads as dropped and added, so `Close the valve.` becoming `Shut it.` is not paired.",
          "It pairs only sentences, list items, table cells and image alternatives, never a heading, a code block, a unit that is one slot, or a unit that matches the author's wording. Of the pairs that qualify, the one sharing the largest part of the longer one's words is taken first, then the one sharing more words, then the earliest in the original, then the earliest in the new version, so it does not always make the most pairs. A pair is not read for order, so a unit reworded and moved reads as rewritten and not as moved.",
          "A unit of the original left over with at least two, and at least half, of its different words among the words of a new table is read with that table. The table must keep no unit of the original, reword none, hold two or more units, and have at least half its own different words among those of the units read with it. It then prints one row, as restructured or rewritten, and its units are not listed as added. This has been checked only on Part 5's own plans example and on constructed specimens, not on a real document turned into a table.",
          "When its searches for pairs, tables and values would take more than 20,000,000 steps, as when the original holds 2,500 copies of one sentence and the new version 2,500 copies of a sentence rewording it, it pairs nothing, reads no table and lists no value, and the printed comparison says so.",
          "Wording that many documents share counts like any other, so a sentence can pair with one from an unrelated section. Under a Medicine heading, `For further information contact the doctor before treatment.` pairs with `For further information contact the bank about mortgages.` under a Banking heading, because the two share five of eight words. It does not read headings or sections when it pairs.",
        ],
      },
      { id: "20c", demand: "On a restructure, the tone is unchanged.", state: "needs-two-versions", checks: [], needs: [], limits: [] },
    ],
  },
  {
    item: 21,
    line: "- [ ] **Safe moves:** Did every moved sentence or block keep its dependencies, its order against neighbouring steps, and the claim it qualifies?",
    clauses: [
      {
        id: "21a", demand: "Every moved sentence or block keeps its dependencies.", state: "fault",
        checks: [{ rule: "restructure-moved", kind: "offline" }], needs: ["before"],
        limits: [
          "It lists each unit kept word for word that now stands outside the longest order the kept units share with the original, for a person to check. A unit of a step out of order against the other steps of its list is listed by 21b's check instead, and not also here. It does not read whether a moved unit keeps what it depends on, except that a moved sentence, list item or table cell opening with `This`, `It` or `These` gets a question about what that word refers to. The same rows are where to look for 21c, which no check reads. A row clears only when the unit is back in its original order against the units kept around it.",
          "Where two orders keep as many units, it names the unit that stood first in the original, so of two sentences that swap places, the first is listed. Otherwise it names the part with fewer kept units, so when a heading and the text beside it change places, the heading can be the unit listed. Units next to each other in both versions share one row, and only the first of them gets the question.",
          "Copies of one text pair by whole wording first, and no comparison keeps fewer units than whole wording alone, nor fewer in order when it keeps as many. When repeated wording and labels both change, a unit that another pairing would keep in place can read as moved. When a label passes between two copies of a sentence, the pairs cross, and the copy that stood first in the original is named, labelled or not. A short text that stands more than once, such as a number in a table, can pair with a copy beside another label, so a value moved to another row reads as moved, and the row cannot tell that from a move of the label. When the copies of repeated texts would need more than 1,000,000 pairings, the texts with the most copies pair in document order, so a copy added or dropped can make another read as moved.",
          "It reads only units kept word for word, of the kinds 20a's check reads, so a sentence both moved and reworded reads as rewritten, or as dropped and added, not as moved. A heading's unit with no letter, such as the number of `## 4. Remove`, is kept but not read for order, so headings renumbered when a section is added list nothing.",
        ],
      },
      {
        id: "21b", demand: "Every moved sentence or block keeps its order against neighbouring steps.", state: "fault",
        checks: [{ rule: "restructure-step-order", kind: "offline" }], needs: ["before"],
        limits: [
          "It reads a step as an item of an ordered list in the original, with everything the item holds: its paragraphs, bullets, tables, headings and code. It reports each kept unit of a step that now stands in another order against the kept units of the other steps of its list, wherever it now stands, in a list or not. Units that change places inside one step are listed as moved instead. A unit it reports is not also listed as moved. A row clears when the steps keep their original order, whatever their numbers or markers.",
          "It does not read steps written as prose, such as `First, open the box. Then lift the lid.`, or numbers typed into a paragraph, so a sequence that is an ordered list only in the new version is read as moved. Of two steps that swap places, it names the one with fewer kept units. When they have as many, it names one outside the longest order of the whole document, and otherwise the one that stood first in the original. When repeated wording and labels both change, a step that another pairing would keep in order can read as out of order. A unit is read against the 10 innermost ordered lists around it and no more.",
        ],
      },
      { id: "21c", demand: "Every moved sentence or block keeps the claim it qualifies.", state: "needs-two-versions", checks: [], needs: [], limits: [] },
    ],
  },
  {
    item: 22,
    line: "- [ ] **Never invented:** Did every promoted sentence come unchanged from the document or the author, state its field directly, stay true and complete, with mismatches reported and gaps marked?",
    clauses: [
      {
        id: "22a", demand: "Every promoted sentence comes unchanged from the document or the author.", state: "fault",
        checks: [{ rule: "restructure-added", kind: "offline" }], needs: ["before"],
        limits: [
          "It reports each unit of the new version found neither in the original nor in the wording given with `--author-text`, not only a promoted sentence. It compares wording, not meaning, so a promoted sentence that was reworded is reported, as rewritten when 20b's check pairs it with its original and as added otherwise, and a person must confirm its source. The units of a new table that 20b's check reads with units of the original are not listed one by one.",
          "A new heading is counted and not reported, and so is a bold label ending in a colon, such as `**Purpose:**`, before a sentence that is kept. A unit that is one slot such as `[Author needed: reader]` is listed as a marked gap and not reported.",
        ],
      },
      { id: "22b", demand: "Every promoted sentence states its field directly.", state: "needs-two-versions", checks: [], needs: [], limits: [] },
      { id: "22c", demand: "Every promoted sentence stays true.", state: "needs-two-versions", checks: [], needs: [], limits: [] },
      { id: "22d", demand: "Every promoted sentence stays complete.", state: "needs-two-versions", checks: [], needs: [], limits: [] },
      { id: "22e", demand: "Every mismatch is reported.", state: "needs-two-versions", checks: [], needs: [], limits: [] },
      { id: "22f", demand: "Every gap is marked.", state: "needs-two-versions", checks: [], needs: [], limits: [] },
    ],
  },
  {
    item: 23,
    line: "- [ ] **Content primacy:** Did accuracy and completeness survive every structural choice, with nothing cut or distorted to fit a layout?",
    clauses: [
      {
        id: "23a", demand: "Accuracy survives every structural choice, with nothing distorted to fit a layout.", state: "fault",
        checks: [{ rule: "restructure-value", kind: "offline" }], needs: ["before"],
        limits: [
          "It reads a value as a number written in figures, or the text of a code span, in a sentence, list item, table cell or image alternative of the original that has no unchanged copy in the new version. Outside an image alternative, a number inside a code span is read only as part of the span. In an image alternative, a code span is read as prose and a number inside it as a number, so `--send` that becomes `send` there is not listed. Other values written as text, such as names and dates in words, are not read. It lists each value not found as written in the new version, for a person to confirm, and does not read whether a value it finds kept its meaning or its place.",
          "A value counts as held where its text stands anywhere in the new file, even inside a longer word or figure, once white space is made single in both, so `pre` is held by `prefix` and `13` by `1.13.0`. The file is read as written, with its character references decoded and its backslash escapes read, as its text once its markup is taken out, as the next limit describes, and as the units the comparison reads, so front matter, HTML, link destinations and image alternatives count. A number also counts as held by the same value written in these other ways, in the file as written or in its units, and only these: its digits grouped in threes or not, as in `1,000`, `1 000` and `1000`, and a figure grouped by spaces, such as `3 500`, by each group standing as a number, as in `3 then 500`; a full stop or a comma as its decimal point, as in `2,5` and `2.5`; leading zeros or trailing decimal zeros, as in `05` and `2.50`; and English words up to the billions, such as `five`, `twenty-five` or `fifth`, wherever they stand, so any `one` holds 1. A number of two or more runs of digits, such as `10.30`, also counts as held where those runs stand in the same order in one unit or one line, with at most three marks or spaces between each and the next. So `10:30` holds `10.30` and `3, 4` holds `3,4`, even inside a longer figure, so `0.3.1` holds `0.3`, but `10 --- 30` does not hold `10.30`. A month's name that opens with a capital, in full or cut to three letters, holds the month's number, so `28 September 2026` holds the `09` of `2026-09-28`, and a sentence opening with `May` holds `5`.",
          "Markup is taken out as HTML reads it, again as CommonMark passes Markdown to a browser, and once more as HTML with each line's quotation and list markers, and a backslash that ends a line, taken off. A value any reading holds counts as held, so `npm test` that becomes `npm` and a line `- > te<b>st` is held. So a quoted attribute that holds `>` or `<` does not end its tag, a comment is not text, and nor is the content of `script`, `style`, `title`, `iframe`, `noembed`, `noframes` and `noscript` up to its end tag, which a browser that runs scripts hides. So `42` that becomes `4<span title=\">\">2</span>`, `4<!-- > -->2` or `4<script>x</script>2` is held. Text that an element, an attribute or a style hides in other ways, as `template` and `hidden` do, is read as text, so `42` that becomes `4<span hidden>x</span>2` is listed. Text a browser moves, as from inside a table to before it, is read where the file writes it, so `42` that becomes `<table><tr><td>2</td></tr>4</table>` is listed. Where markup is left open across the end of a block, a browser reads it on into whatever CommonMark writes next, which these readings do not follow, so no value of that version is listed as not found, and when a value was looked for, the printed comparison and the JSON report say so. A value read with a new table is still looked for in the table, and one not there counts as elsewhere. That is so where a tag, comment or other markup that CommonMark passes to a browser as HTML does not end in its block, as in an HTML block or after the first `>` of a processing instruction, and where an element read to its end tag, such as `script`, `style` or `textarea`, has no end tag in its block, unless it runs to the end of the file. It is so too where an HTML block or a fence opened in a list item or a quotation has a line that falls out of the container before its end. These are blocks as the comparison reads them, not as CommonMark does. A block runs to the next blank line, or, for an HTML block that can hold blank lines, such as `<pre>` or `<!--`, to the line that ends it. A line falls out of an HTML block or a fence when it is indented less than the `<` or the fence that opened it, in a list item or not. So a file can be in doubt where CommonMark leaves nothing open, as when an HTML block or a fence opens two spaces in at the top level and a later line of it is not indented. And a code span is read before HTML blocks are found, so one inside an HTML block's comment or attribute, where CommonMark reads none, can put a file in doubt too. So `42` that becomes `- <pre></pre>4<b` and a line `  c=\"x <i>2</i>` is held, though no reading shows it, and with `4<b>` it is listed. Where a reading finds a block's start or end, or the markers that open a line, other than where CommonMark finds them, a number or a code span can still be listed though a reader sees it, as with these among others: a line inside an HTML block that opens as another would, such as `<style>`, a code span inside an HTML block, where CommonMark reads none, and a quotation marker straight after a list marker, as in `- >`. So `a<b>c` that becomes `<div>`, `<style>`, a blank line, `</style>a<!--`, `--><!--x--->\\<b>c` and `</div>` is listed, and so is `42` that becomes `<div>`, `` `x` 4<!-- ``, a blank line, `<!---->2` and `</div>`. The text with references decoded, or with markup taken out, is searched only for a number as the original writes it, not for its other forms, so `2,500` that becomes `2<b>500</b>` or `2&#53;00` in an HTML block is listed, while in prose the units hold `2500` and it is not.",
          "A value written another way is listed, as when `0.5` becomes `50%` or `half`, `4.2` becomes `4 point 2`, or `1000000000000` becomes `one trillion`. A figure is read from its first digit, so `.5` is read as `5`. A code span's marks are part of its text, so `<thinking>` that becomes `thinking` is listed, but a change to its white space alone is not, as when `echo  foo` becomes `echo foo`. A number written only in words in the original, such as `five`, is not read, nor is a code span holding no letter or digit, such as `--`, nor a value in a heading or a code block. A value counts as held however many times it stood in the original, so cutting one of two copies of it lists nothing. A value not held is listed once for each unit it stood in, and figures there that read as the same value, such as `5` and `5.0`, are one value. A code span that a full stop splits across two sentences, such as `a. b`, is one value, listed with the first of its sentences not kept.",
          "When its searches for pairs, tables and values would take more than 20,000,000 steps, as when the original holds 2,500 copies of one sentence and the new version 2,500 copies of a sentence rewording it, it pairs nothing, reads no table and lists no value, and the printed comparison says so.",
          "A value whose text stands whole in the new file as written, once white space is made single, is never listed, so writing a value whole in the new version clears its row. Pieces of a value that markup separates in the new version may be listed although a reader sees the value whole. That is so where a renderer drops or moves the markup, as with an HTML tag, a quotation marker inside a fence, an inline table whose text a browser moves before it, an inline link's label, an image, or a link definition over two lines. It is so too where the comparison finds blocks other than where CommonMark finds them, as with a pipe, a backslash that ends a line in a heading, or front matter. So `npm test` that becomes `np<b>m` on a line of a quotation, with `test` in a fence below it in the same quotation, is listed, and so is `42` that becomes the list item `10. __4__[](x)2`. The row says only that the value is not found as written.",
        ],
      },
      {
        id: "23b", demand: "Completeness survives every structural choice, with nothing cut to fit a layout.", state: "fault",
        checks: [{ rule: "restructure-dropped", kind: "offline" }], needs: ["before"],
        limits: [
          "It reports each unit of the original with no unchanged copy in the new version, so it cannot tell a cut made to fit a layout from any other. A passage reworded is reported as dropped too, unless 20b's check pairs it as rewritten or reads it with a new table.",
          "It reads the sentences of paragraphs, list items, quotations, table cells and headings, the contents of code blocks, and the alternative text of Markdown images. It does not read front matter unless it is read as text, a raw HTML block such as `<pre>`, or the alternative text of an HTML image. A heading that is gone is counted, not reported, so wording held only in a heading can go unreported. A hard line break inside a heading underlined on the next line reads as a backslash, so that heading is counted as new and as gone.",
          "It compares the words a reader sees, so a changed link destination or image source is not reported, as when `[guide](a.md)` becomes `[guide](b.md)`. Nor is a strike through words that stay, as when `the valve` becomes `the ~~valve~~`, because struck words are still on the page.",
        ],
      },
    ],
  },
  {
    item: 24,
    line: "- [ ] **Evidence over aesthetics:** Does every design element serve a reader need?",
    clauses: [
      { id: "24a", demand: "Every design element serves a reader need.", state: "not-checkable", checks: [], needs: [], limits: [] },
    ],
  },
  {
    item: 25,
    line: "- [ ] **Provisional label:** Where the document cites Part 5, does it say the standard is an unpublished draft?",
    clauses: [
      {
        id: "25a", demand: "Where the document cites Part 5, it says the standard is an unpublished draft.", state: "fault",
        checks: [{ rule: "provisional-label", kind: "offline" }], needs: [],
        limits: [
          "It reads a citation as the number 24495-5 with no digit beside it, in any form, such as `ISO 24495-5`, `ISO/WD 24495-5` or the skill's name `iso-24495-5`, in a code span or not. A citation by name alone, such as `Part 5`, is not read, nor one written with another hyphen, such as a non-breaking hyphen. Nor is one split by emphasis marks, such as `ISO **24495**-5`, or one only in a link's destination, such as `[guide](iso-24495-5.md)`, though one in a link's text is read. A table row is read cell by cell, as GitHub shows it: a pipe ends a cell and any link in it, and a cell past the header's last column is not read.",
          "It passes a document when one paragraph, list item, quotation, heading or table row that cites the standard also holds the word draft, drafts, provisional or unpublished, in any letter case. It does not read what that word says, so `ISO 24495-5 is not a draft` passes, as does `iso-24495-5` followed by `(provisional)`, which labels the skill. A word in another paragraph does not count, even one beneath a heading that cites the standard. A longer word, such as `drafted`, does not count either, nor one split by emphasis marks, such as `pro**vision**al`, nor one only in a link's destination, such as `[guide](draft.md)`. It reports a document once, at its first citation.",
          "It skips fenced and indented code, front matter, HTML comments, HTML tags with their attributes and text in double quotation marks, so `Never write \"ISO 24495-5\" alone.` passes. A draft word in quotation marks does not count either, so `ISO 24495-5 is a \"draft\".` is reported. Front matter read as text is read, and so is the text of a raw HTML block such as `<pre>`. A comment or tag in a table cell is skipped as well.",
        ],
      },
    ],
  },
];

/** One item of the checklist: its number, its line word for word, and its clauses in the order the line states them. */
export interface ChecklistItem {
  readonly item: number;
  readonly line: string;
  readonly clauses: readonly Clause[];
}

/** One demand of a checklist line, and what the audit reads of it. */
export interface Clause {
  /** The item number and a letter, such as 15a, in the order of the line. */
  readonly id: string;
  /** The demand in one sentence, with any condition or exemption it carries. */
  readonly demand: string;
  readonly state: ClauseState;
  /** Empty unless the state is fault or advisory. */
  readonly checks: readonly Check[];
  /** What a run must have for the checks to run. Empty when no check needs anything, or there is no check. */
  readonly needs: readonly Need[];
  /** What the checks miss, in plain words. */
  readonly limits: readonly string[];
}

/**
 * What the audit can do with a clause today.
 *
 * - `fault`: a check can report that a document fails it.
 * - `advisory`: a check prompts a reader to review it.
 * - `not-read`: no check looks at it.
 * - `needs-two-versions`: it can be read only against the original of a restructured document, and no check reads it yet.
 * - `not-checkable`: it is a judgement the document gives no means to check.
 */
export type ClauseState = "fault" | "advisory" | "not-read" | "needs-two-versions" | "not-checkable";

/**
 * A rule or a Jev gate that can report on a clause. An offline rule is named
 * as its findings name it. The two-version comparison reports the units it
 * dropped, those it added, the kept units it moved, the kept units of steps
 * out of order, the units it paired as rewritten or read with a new table,
 * and the values it did not find, named here `restructure-dropped`,
 * `restructure-added`, `restructure-moved`, `restructure-step-order`,
 * `restructure-rewritten` and `restructure-value`. A Jev gate is named by
 * its identifier in the calibration record.
 */
export interface Check {
  readonly rule: string;
  readonly kind: "offline" | "jev";
}

/**
 * One thing a run must have for a check to run: a Markdown file, the shared
 * Jev audit route, a send to Jev, front matter read as front matter, the
 * original version, or a fact the author declared. The comment at the top of
 * this module says which commands meet the first five.
 */
export type Need = "markdown" | "jev-route" | "send" | "front-matter" | "before" | `fact:${string}`;
