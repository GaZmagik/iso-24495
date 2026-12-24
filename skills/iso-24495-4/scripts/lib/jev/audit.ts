import { appendFileSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { auditProjectDocument, configHash, formatNumberingSetAside, isAuditedDocument, listTextFiles, projectAcronyms } from "../../audit-corpus.ts";
import { CHECKLIST } from "../checklist.ts";
import { checklistReading, formatChecklistReading, type RunFacts } from "../checklist-reading.ts";
import { finishDeclared, formatDeclared, readDocumentFacts, startDeclared, type DeclaredRun, type DocumentFacts } from "../document-facts.ts";
import { itemAt } from "../item-at.ts";
import { frontMatterRange, toLines } from "../parse.ts";
import { blocksInDoubt, SET_ASIDE_REASON, setAsideWarning } from "../block-doubt.ts";
import { formatLocal, type FileFinding } from "../design-checks.ts";
import type { Findings } from "../types.ts";
import { MODEL, openingCalibration, sha256, type GateEvidence, type RequestBody } from "./catalogue.ts";
import { createAsk, JevError, MAX_IN_FLIGHT, type Ask, type ClientOptions } from "./client.ts";
import { classify, planDocument, type Candidate, type Decision, type DocumentPlan } from "./engine.ts";
import { controllingTerminal, type Terminal } from "./terminal.ts";
import { safeCell, safePath, safePathCell, safePathCode, safeText, skippedEntryWarning } from "../safe-text.ts";

/**
 * The version of the disclosure a preview shows before agreement. The send
 * log records it with each send.
 */
export const DISCLOSURE_VERSION = "0.8.0-r6";
/**
 * What a Jev result does not show. Every preview and every report prints
 * it.
 */
export const LIMITATION = [
  `The calibration for ${MODEL} covers only opening purpose. The audit discards the reader answer.`,
  'The failure score is one minus the probability of "both". Only an exact zero probability of "both" triggers a failure.',
  'Within failures, "neither" must win outright with a probability of at least 0.93.',
  "Revision 12 failed. Its results informed the new cut-offs. Revision 13 confirmed them once on 2,000 fresh openings.",
  "Both decisions also passed when only unique openings counted towards correct answers and all errors counted.",
  "The sample used GitHub licence labels without a content screen. Three model families supplied labels and the owner labelled five items.",
  "Model behaviour may change. The table gives one-sided 95% lower bounds on agreement, assuming independent clusters.",
  "They give no probability of success for a document.",
].join(" ");
/**
 * One line of the local send log, written after a send. It holds the
 * disclosure version, a digest of the payloads sent, the selected paths, the
 * time and whether execution completed, and never document text. It records
 * a transmission, not an agreement.
 */
export interface AuditLog { disclosureVersion: string; digest: string; paths: string[]; timestamp: string; complete: boolean }
/**
 * What `runAuditCli` reaches outside itself. A member left out is the real
 * one: `process.env`, the controlling terminal, the TypeSafe client, the
 * clock, the file system and the send log. A test passes stand-ins.
 */
export interface AuditDependencies {
  env?: Record<string, string | undefined>;
  terminal?: Terminal;
  client?: ClientOptions;
  now?: () => Date;
  read?: (path: string, encoding: "utf8") => string;
  writeLog?: (record: AuditLog, path: string) => void;
}
// Why a document is refused for sending. The words are fixed, so they are safe to print.
const UNRECOGNISED_FRONT_MATTER = "front matter could not be recognised safely";
// What a failed send prints when the error is not a JevError, whose message could hold anything.
const UNEXPECTED_FAILURE = "The audit stopped on an unexpected error. Its message is not shown, because it may name a path or hold a value.";
/** One document of a selection, with what a send would ask about it. */
export interface SelectedDocument {
  file: string;
  path: string;
  plan: DocumentPlan;
  /** Set when nothing from the document may be sent. The plan then holds only local findings. */
  refusal?: string;
}
/**
 * What `selectDocuments` chose: each document with its plan, the mechanical
 * findings for all of them, the entries passed over, and the selected
 * paths as a preview names them.
 */
export interface Selection { documents: SelectedDocument[]; mechanical: Findings; skipped: string[]; paths: string[]; declared: DeclaredRun }
const FINDINGS_HEADER = ["| File | Line | Item | Check | Band | Score | Cut-off | Finding |", "|------|------|------|-------|------|-------|---------|---------|"];
interface Arguments { target: string; projectDir: string; send: boolean; yes: boolean; preview: boolean; json?: string; includeText: boolean; frontMatter: boolean }
interface Counts { assessed: number; fail: number; unsure: number; skipped: number }

/**
 * One purpose decision, with the document and title line it is about.
 * `excerpt` is the start of the opening text, made safe to print.
 */
export interface Judgement extends Decision { file: string; line: number; id: string; excerpt: string; stateHash: string; state?: Record<string, string | number>; detail: string }
/**
 * What a Jev audit reports. `complete` is false when any request failed,
 * and `results` is then empty: the verdicts are discarded and the
 * mechanical findings stand. `failure` then says why, in fixed words.
 */
export interface JevReport {
  model: string;
  calibrated: boolean;
  evidenceModel: string;
  complete: boolean;
  failure?: string;
  limitation: string;
  evidence: GateEvidence[];
  results: Judgement[];
  notSent?: Array<{ file: string; reason: string }>;
  coverage: Array<{ file: string; eligibleOpenings: number; checks: { purpose: Counts } }>;
}

/**
 * Audit selected text locally, and optionally preview or send openings to Jev.
 *
 * The design audit accepts Markdown and runs offline by default. Either audit
 * takes `--jev-preview` to show the opening payloads, or `--send` to send them
 * after agreement. A text audit send also requires `--jev`. At a terminal
 * agreement means typing exactly "yes". Without a terminal it requires `--yes`.
 * The `--json` report includes local findings and ends with the checklist.
 * `--include-judged-text` requires a preview or send, and a JSON output path.
 * `--project-dir` sets the base for displayed paths and the local send log,
 * and where the acronyms and declared facts files are looked for. The
 * mechanical findings honour what `.iso-24495-4/document-facts.json` there
 * declares, and when that file exists the declared facts print after them,
 * each with what it changed, as `formatDeclared` sets out. Neither the file
 * nor its effects reach the plan, the disclosure or a request.
 *
 * Exit 0 means the requested audit or preview completed. Exit 1 means a
 * local read or write failed. Exit 2 covers invalid arguments, missing
 * agreement or a changed transmission scope. Exit 3 covers a failed
 * calibration check or service request. Exit 4 means the key was missing
 * or invalid. Local findings remain available when the Jev run fails.
 */
export async function runAuditCli(mode: "text" | "design", argv: string[], stdout: (text: string) => void, stderr: (text: string) => void, dependencies: AuditDependencies = {}): Promise<number> {
  let args: Arguments;
  try {
    args = readArguments(mode, argv);
  } catch {
    stderr("Invalid audit arguments. Use --jev-preview or --jev --send for text; use --jev-preview or --send for design. Non-interactive sending also requires --yes. Full judged text requires a Jev preview or send, --include-judged-text and --json <file>.");
    return 2;
  }
  let selection: Selection;
  try {
    selection = selectDocuments(args.target, args.projectDir, mode, dependencies.read, args.frontMatter, readDocumentFacts(resolve(args.projectDir)));
  } catch {
    stderr("The selected path could not be read or is not a supported document.");
    return 1;
  }
  const setAside = new Set(selection.mechanical.setAside?.map(entry => entry.path));
  for (const path of selection.skipped) {
    stderr(setAside.has(relative(resolve(args.projectDir), path).replaceAll("\\", "/")) ? setAsideWarning(path) : skippedEntryWarning(path));
  }
  const declared = finishDeclared(selection.declared);
  const checklist = checklistReading(CHECKLIST, runFacts(mode, args, selection));
  const findings = localFindings(selection);
  stdout(formatMechanical(selection.mechanical));
  // The facts change only the offline findings, so they print with them, and nothing of them is sent.
  const declaredText = formatDeclared(declared, selection.declared);
  if (declaredText !== null) stdout(declaredText);
  stdout(formatChecklistReading(checklist, CHECKLIST));
  if (findings.length > 0) stdout(formatLocal(findings));

  const outcome: JevOutcome = args.preview || args.send
    ? await runJev(mode, args, selection, stdout, stderr, dependencies)
    : { code: 0 };
  if (args.json !== undefined) {
    try {
      writeFileSync(args.json, JSON.stringify({
        mechanical: selection.mechanical,
        localFindings: findings,
        jev: outcome.report,
        preview: args.preview || undefined,
        declared,
        checklist,
      }, null, 2));
    } catch {
      stderr(args.preview ? "The preview report could not be written." : "The audit report could not be written.");
      return 1;
    }
  }
  return outcome.code;
}

interface JevOutcome { code: number; report?: JevReport }

async function runJev(mode: "text" | "design", args: Arguments, selection: Selection, stdout: (text: string) => void, stderr: (text: string) => void, dependencies: AuditDependencies): Promise<JevOutcome> {
  for (const document of selection.documents) {
    if (document.refusal !== undefined) stderr(`warning: not sent: ${safePath(document.file)}: ${document.refusal}`);
  }

  let prepared: JevPlan;
  try {
    dependencies.client?.validate?.();
    prepared = prepareJev(selection);
  } catch {
    stderr("Calibration integrity failed. Nothing was sent.");
    return { code: 3 };
  }
  stdout(formatPlan(selection, args.includeText, args.json, prepared));
  const { items, evidence } = prepared;
  const report = emptyReport(selection, evidence);
  if (args.preview) return { code: 0, report };

  const setAsideCount = selection.mechanical.setAside?.length ?? 0;
  if (selection.documents.length === 0 && setAsideCount > 0) {
    stderr(setAsideCount === selection.skipped.length
      ? "Every selected document was set aside, so no request was sent."
      : "Every selected document was set aside or skipped, so no request was sent.");
  }
  if (items.length === 0) {
    report.complete = true;
    stdout(formatFindings(report));
    return { code: 0, report };
  }

  const terminal = dependencies.terminal ?? controllingTerminal();
  if (!terminal.inputIsTTY || !terminal.outputIsTTY) {
    if (!args.yes) {
      stderr("No terminal agreement is available. A user-supplied --yes is required with --send.");
      return { code: 2 };
    }
  } else {
    let agreement: string;
    try {
      agreement = await terminal.prompt();
    } catch {
      stderr("The controlling terminal could not read agreement. Nothing was sent.");
      return { code: 2 };
    }
    if (agreement !== "yes") {
      stderr("Agreement was not yes. Nothing was sent.");
      return { code: 2 };
    }
  }

  const digest = scopeDigest(selection);
  try {
    const rebuilt = selectDocuments(args.target, args.projectDir, mode, dependencies.read, args.frontMatter);
    if (scopeDigest(rebuilt) !== digest) {
      stderr("The selected content or scope changed. Preview it and agree again. Nothing was sent.");
      return { code: 2 };
    }
  } catch {
    stderr("The selected content could not be rechecked. Nothing was sent.");
    return { code: 1 };
  }

  let ask: ReturnType<typeof createAsk>;
  try {
    ask = createAsk((dependencies.env ?? process.env).TYPESAFE_API_KEY ?? "", dependencies.client);
  } catch (error) {
    stderr(error instanceof JevError ? error.message : "Jev could not initialise.");
    return { code: error instanceof JevError ? error.exitCode : 3 };
  }

  const sent = new Set<number>();
  const queue: Queue = { items, sent, results: [], next: 0 };
  await Promise.all(Array.from({ length: MAX_IN_FLIGHT }, () => worker(queue, ask, args.includeText)));
  report.complete = queue.failure === undefined;
  if (queue.failure === undefined) {
    report.results = queue.results;
    fillCoverage(report);
  } else {
    report.failure = queue.failure;
  }

  try {
    const record: AuditLog = {
      disclosureVersion: DISCLOSURE_VERSION,
      digest: sha256(JSON.stringify(items.filter((item, index) => sent.has(index)).map(item => item.body))),
      paths: selection.paths,
      timestamp: (dependencies.now?.() ?? new Date()).toISOString(),
      complete: report.complete,
    };
    (dependencies.writeLog ?? writeAuditLog)(record, join(args.projectDir, ".iso-24495-4", "jev-audit.jsonl"));
  } catch {
    stderr("The audit log could not be written. Execution is incomplete.");
    return { code: 1, report };
  }
  stdout(formatFindings(report));
  if (queue.failure !== undefined) {
    stderr(`Jev execution is incomplete. ${queue.failure} Jev verdicts were discarded; local findings remain available.`);
    return { code: 3, report };
  }
  return { code: 0, report };
}

/** The requests still to send, and the words of the first failure once one has failed. */
interface RequestItem { document: SelectedDocument; candidate: Candidate; body: RequestBody }
interface JevPlan { items: RequestItem[]; evidence: GateEvidence[] }
interface Queue { items: RequestItem[]; sent: Set<number>; results: Judgement[]; next: number; failure?: string }

function prepareJev(selection: Selection): JevPlan {
  const { questions, evidence } = openingCalibration();
  const items = selection.documents.flatMap(document => document.plan.candidates.map(candidate => ({
    document,
    candidate,
    body: { model: MODEL, state: candidate.state, questions },
  })));
  return { items, evidence };
}

/** Asks about one queued candidate after another, until none is left or one fails. */
async function worker(queue: Queue, ask: Ask, includeText: boolean): Promise<void> {
  while (queue.failure === undefined) {
    const index = queue.next;
    const item = queue.items[index];
    if (item === undefined) break;
    queue.next++;
    const { document, candidate, body } = item;
    queue.sent.add(index);
    try {
      const decision = classify(await ask(body));
      queue.results[index] = judgement(document.file, candidate, decision, includeText);
    } catch (error) {
      // A request already in flight can fail after the first, and must not replace its words.
      // Only a JevError's message is fixed words; any other may name a path or hold a value.
      queue.failure ??= error instanceof JevError ? error.message : UNEXPECTED_FAILURE;
    }
  }
}

/**
 * Reads the selected file or directory and plans what a Jev audit would send
 * for each document. Nothing is sent.
 *
 * @param target A file or a directory, resolved against the current
 *     directory. A directory is walked at any depth without following links.
 * @param projectDir Files are named by their path from it, with forward
 *     slashes, and its `.iso-24495-4/acronyms.json` supplies known acronyms.
 * @param mode "design", the default, takes Markdown alone. "text" also takes
 *     `.txt` files, and a `.txt` file gets a plan with no requests. Both
 *     modes run the mechanical audit on every file read.
 * @param read Replaces the file reader.
 * @param frontMatter False makes the mechanical audit read a leading "---"
 *     block as text. The Jev plan reads it as front matter either way.
 * @param facts What `readDocumentFacts` read. The mechanical audit honours
 *     each declaration for a file read, and `declared` records it with what
 *     it changed, for the caller to echo. Nothing of it reaches the plan.
 *     Left out, no declaration is honoured.
 * @returns `documents` holds a plan for each file read, and `paths` the full
 *     path of each. A Markdown document that opens with a closed "---" block
 *     which `frontMatterRange` does not accept has a `refusal` and a plan
 *     with no requests, because the plan could read metadata as prose. It stays in `documents` and `paths`, and its mechanical
 *     findings are kept. `skipped` holds every entry passed over. A target that is
 *     itself a symbolic link is skipped and not read, so `skipped` names it
 *     and every other list is empty. A directory with no supported file
 *     returns empty lists. A document that `blocksInDoubt` names, with
 *     front matter read as the plan reads it, is set aside: it joins
 *     `skipped` and `mechanical.setAside`, with no plan, no request and
 *     no finding, and is not in `paths`.
 * @throws The file system error when the target does not exist or a selected
 *     directory cannot be listed. An `Error` when a selected file has an
 *     unsupported ending or cannot be read. A file that cannot be read inside
 *     a selected directory is skipped instead. Whatever `planDocument`
 *     throws.
 */
export function selectDocuments(target: string, projectDir: string, mode: "text" | "design" = "design", read: (path: string, encoding: "utf8") => string = readFileSync, frontMatter = true, facts?: DocumentFacts): Selection {
  const selected = resolve(target);
  const project = resolve(projectDir);
  const skipped: string[] = [];
  const selection: Selection = { documents: [], mechanical: { configHash: configHash(), files: {}, totals: {} }, skipped, paths: [], declared: startDeclared(facts) };
  const stat = lstatSync(selected);
  if (stat.isSymbolicLink()) {
    skipped.push(selected);
    return selection;
  }
  const paths = stat.isDirectory() ? listTextFiles(selected, path => skipped.push(path)).filter(path => mode === "text" || /\.(?:md|markdown)$/i.test(path)) : [selected];
  if (!stat.isDirectory() && (!isAuditedDocument(selected) || (mode === "design" && !/\.(?:md|markdown)$/i.test(selected)))) throw new Error("Unsupported document.");
  const knownAcronyms = projectAcronyms(project);
  for (const path of paths) {
    let text: string;
    try {
      text = read(path, "utf8");
    } catch {
      if (!stat.isDirectory()) throw new Error("Unreadable document.");
      skipped.push(path);
      continue;
    }
    const file = relative(project, path).replaceAll("\\", "/");
    // Read with front matter, as the plan reads it, so no request is planned on a doubtful reading.
    if (blocksInDoubt(text)) {
      skipped.push(path);
      (selection.mechanical.setAside ??= []).push({ path: file, reason: SET_ASIDE_REASON });
      continue;
    }
    selection.paths.push(path);
    const markdown = /\.(?:md|markdown)$/i.test(path);
    const options = { knownAcronyms, fileName: path, frontMatter, markdown };
    const violations = auditProjectDocument(text, file, options, selection.mechanical, selection.declared);
    selection.mechanical.files[file] = { violations };
    for (const finding of violations) {
      selection.mechanical.totals[finding.rule] = (selection.mechanical.totals[finding.rule] ?? 0) + 1;
    }
    const plan = markdown ? planDocument(text) : { candidates: [], findings: [] };
    if (markdown && hasUnrecognisedFrontMatter(text)) {
      plan.candidates = [];
      selection.documents.push({ file, path, plan, refusal: UNRECOGNISED_FRONT_MATTER });
    } else {
      selection.documents.push({ file, path, plan });
    }
  }
  return selection;
}

/**
 * Whether a document opens with a closed "---" block that the calibrated guard
 * does not accept as front matter.
 *
 * `planDocument` hides front matter only where `frontMatterRange` accepts it.
 * That guard is conservative: a tab after a colon is valid YAML and fails it.
 * The plan then reads the metadata as prose, and it would be sent. The guard
 * is frozen with the calibration, so the document is refused here instead.
 *
 * The block need not be YAML. Metadata with one malformed line is still
 * metadata, and a test that asked for valid YAML would send exactly that
 * block. The cost is a document that opens with a horizontal rule and holds a
 * later line of "---" or "...": it is refused until the leading rule goes.
 */
function hasUnrecognisedFrontMatter(text: string): boolean {
  const lines = toLines(text);
  if (frontMatterRange(lines) !== null) return false;
  return /^---[ \t]*$/.test(itemAt(lines, 0)) && lines.some((line, index) => index > 0 && /^(?:---|\.\.\.)[ \t]*$/.test(line));
}

/** The full disclosure shown from the same opening requests that a send uses. */
export function formatPlan(selection: Selection, includeText = false, json?: string, prepared = prepareJev(selection)): string {
  const { items, evidence } = prepared;
  const refused = selection.documents.filter(document => document.refusal !== undefined);
  const sizes = items.map(item => ({ file: item.document.file, bytes: Buffer.byteLength(JSON.stringify(item.body)) }));
  const largest = sizes.sort((first, second) => second.bytes - first.bytes || first.file.localeCompare(second.file)).slice(0, 5);
  return [
    `Transmission preview: TypeSafe, model ${MODEL}, disclosure ${DISCLOSURE_VERSION}.`,
    "With your agreement, TypeSafe receives one request per eligible Markdown opening. Each request contains the opening text shown below, the model ID, and the full wording of the purpose and reader questions.",
    "The opening starts with the first level-1 Markdown title and stops before the next heading, or at the end of the document. The extraction omits recognised front matter, code blocks, empty quotation lines and thematic breaks.",
    "Charges may apply. TypeSafe lists $0.021 per million input tokens through 31 December 2026 UTC and $0.042 per million from 1 January 2027 UTC. Output tokens are free.",
    "Check current rates at https://docs.typesafe.ai/models. Payload sizes are bytes, not token counts. Retention has not been checked.",
    "Privacy terms: https://typesafe.ai/legal/privacy-policy and https://typesafe.ai/legal/data-processing.",
    ...selection.paths.map(path => `Selected: ${safePath(path)}`),
    ...selection.documents.map(document => document.refusal !== undefined ? `- ${safePath(document.file)}: not sent, because its ${document.refusal}.`
      : `- ${safePath(document.file)}: ${document.plan.candidates.length} opening ${document.plan.candidates.length === 1 ? "request" : "requests"}.`),
    ...items.map(({ document, candidate }) => `- ${safePathCode(document.file)}, line ${candidate.line}. Opening text (line breaks and other invisible characters escaped): ${safePathCode(candidate.state.opening, false)}`),
    ...(refused.length === 0 ? [] : [`Documents not sent: ${refused.length} of ${selection.documents.length}. A leading "---" block that is closed but lacks the shape of front matter may hold metadata, so nothing from such a document is sent. Correct the block or remove it to have the document assessed.`]),
    `Total: ${items.length} ${items.length === 1 ? "request" : "requests"}, ${items.length * 2} questions.`,
    "This preview counts requests, not attempts, and each request may be sent up to six times.",
    "A request sent again for any reason may be charged again.",
    "Purpose travels with the reader companion question. The reader answer is validated and discarded.",
    "Five largest payload totals (UTF-8 bytes, including questions):",
    ...largest.map(({ file, bytes }) => `- ${safePath(file)}: ${bytes} bytes.`),
    ...(includeText ? [`This export saves full judged opening text locally to ${safePath(json as string)}.`] : ["JSON exports contain excerpts and state hashes by default."]),
    "A local send log records the disclosure version, a digest of the payloads sent, the selected paths, the timestamp and whether execution completed. It records transmission; it does not prove agreement.",
    LIMITATION,
    ...formatEvidence(evidence),
  ].join("\n");
}

/**
 * Print the optional Jev results, purpose coverage and calibration evidence.
 *
 * In an empty report the findings and coverage tables keep their headers.
 * File names use code spans. Other cells escape pipes and control characters.
 */
export function formatFindings(report: JevReport): string {
  // A blank line after each table keeps the text below it out of that table.
  // The leading blank keeps this heading clear of whatever ends the preview
  // printed before.
  const lines = ["", "Jev opening purpose", `Execution: ${report.complete ? "complete" : "incomplete"}.`,
    ...(report.failure === undefined ? [] : [`Failure: ${safeText(report.failure)}`]),
    ...(report.notSent ?? []).map(document => `Not sent: ${safePathCode(document.file)}, because its ${safeText(document.reason)}.`), LIMITATION,
    ...formatEvidence(report.evidence),
    "",
    ...FINDINGS_HEADER];
  for (const result of report.results) {
    const diagnosis = result.diagnosisGate;
    const refinement = diagnosis === undefined ? "" : ` neither score ${diagnosis.score}, cut-off ${diagnosis.cutOff}, prerequisite ${diagnosis.prerequisite}.`;
    lines.push(`| ${safePathCell(result.file)} | ${result.line} | ${result.id} | ${result.rule} | ${result.band} | ${result.score} | ${result.cutOff} | ${safeCell(result.detail)}${refinement} Excerpt: ${safeCell(result.excerpt)} |`);
  }
  lines.push("", "| File | Check | Assessed | Fail | Unsure | Skipped |", "|------|-------|----------|------|--------|---------|");
  for (const coverage of report.coverage) {
    for (const [check, counts] of Object.entries(coverage.checks)) {
      lines.push(`| ${safePathCell(coverage.file)} | ${check} | ${counts.assessed} | ${counts.fail} | ${counts.unsure} | ${counts.skipped} |`);
    }
  }
  lines.push("", "Unsure asserts no fault. Findings are proxies, not an ISO judgement.");
  return lines.join("\n");
}

// `safeText` lives in `../safe-text.ts`, so the plain audits can use it without
// this module. It is still exported here for callers that import it from here.
export { safeText };
function formatEvidence(gates: readonly GateEvidence[]): string[] {
  return ["| Gate | Cut-off | Prerequisite | Clusters | Wrong | Lower bound |", "|------|---------|--------------|----------|-------|-------------|",
    ...gates.map(gate => `| ${gate.id} | ${gate.cutOff} | ${gate.dependencies.join(", ") || "none"} | ${gate.clusters} | ${gate.wrong} | ${gate.bound} |`)];
}
function scopeDigest(selection: Selection): string {
  return sha256(JSON.stringify({
    paths: selection.paths,
    openings: selection.documents.map(document => [document.path, document.plan.candidates, document.refusal]),
  }));
}
function writeAuditLog(record: AuditLog, path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, JSON.stringify(record) + "\n");
}

function emptyReport(selection: Selection, evidence: GateEvidence[]): JevReport {
  return {
    model: MODEL,
    calibrated: true,
    evidenceModel: MODEL,
    complete: false,
    limitation: LIMITATION,
    evidence,
    results: [],
    notSent: selection.documents.flatMap(document => document.refusal === undefined ? [] : [{ file: document.file, reason: document.refusal }]),
    coverage: selection.documents.map(document => ({
      file: document.file,
      eligibleOpenings: document.plan.candidates.length,
      checks: { purpose: { assessed: 0, fail: 0, unsure: 0, skipped: 1 } },
    })),
  };
}

function fillCoverage(report: JevReport): void {
  const results = new Map(report.results.map(result => [result.file, result]));
  for (const coverage of report.coverage) {
    const result = results.get(coverage.file);
    if (result === undefined) continue;
    const counts = coverage.checks.purpose;
    counts.assessed = 1;
    counts.skipped = 0;
    counts[result.band] = 1;
  }
}

function judgement(file: string, candidate: Candidate, decision: Decision, includeText: boolean): Judgement {
  const { state } = candidate;
  const result: Judgement = {
    ...decision,
    file,
    line: candidate.line,
    id: candidate.id,
    excerpt: Array.from(safeText(state.opening)).slice(0, 60).join(""),
    stateHash: sha256(JSON.stringify(state)),
    detail: decision.band === "unsure" ? "Jev could not decide. This asserts no fault."
      : decision.diagnosis === "neither" ? "Neither the reader's task nor the document's scope is stated. Add both explicitly in the opening."
        : "Add an explicit reader's task and document scope in the opening.",
  };
  if (includeText) result.state = state;
  return result;
}
/**
 * What a run is, for the checklist reading, from its arguments and the files
 * it read. Text mode reaches here with `--jev-preview`, or with `--jev` and
 * `--send` together, so a text run that is not a preview had `--jev`. A
 * document is refused while the files are selected, before any request. This
 * route refuses `--no-front-matter`, so front matter is always read as such.
 * No option gives the original version. A fact counts as declared when the
 * facts file declares it for a file the run read.
 */
function runFacts(mode: "text" | "design", args: Arguments, selection: Selection): RunFacts {
  return {
    mode,
    files: selection.paths.length,
    markdownFiles: selection.paths.filter(path => /\.(?:md|markdown)$/i.test(path)).length,
    refused: args.preview || args.send ? selection.documents.filter(document => document.refusal !== undefined).length : 0,
    frontMatter: args.frontMatter,
    jevPreview: args.preview,
    jev: args.send,
    send: args.send,
    before: false,
    facts: selection.declared.effects.length > 0 ? ["headingNumbers"] : [],
  };
}
function formatMechanical(findings: Findings): string {
  return ["Mechanical findings", "| File | Line | Rule | Finding |", "|------|------|------|---------|", ...Object.entries(findings.files).flatMap(([file, result]) => result.violations.map(finding => `| ${safePathCell(file)} | ${finding.line} | ${finding.rule} | ${safeCell(finding.detail)} |`)), "", "Mechanical findings are proxies, not an ISO judgement.", ...formatNumberingSetAside(findings)].join("\n");
}

/** Every local finding of the selection, in document order, each with its file. */
function localFindings(selection: Selection): FileFinding[] {
  return selection.documents.flatMap(document => document.plan.findings.map(finding => ({ file: document.file, ...finding })));
}

function readArguments(mode: "text" | "design", argv: string[]): Arguments {
  if (!argv[2] || argv[2].startsWith("--")) throw new Error();
  const args: Arguments = { target: argv[2], projectDir: process.cwd(), send: false, yes: false, preview: false, includeText: false, frontMatter: true };
  const seen = new Set<string>();
  for (let index = 3; index < argv.length; index++) {
    const option = argv[index];
    // A list with a hole holds no argument here, and is refused as any unknown option is.
    if (option === undefined) throw new Error();
    if (seen.has(option)) throw new Error();
    seen.add(option);
    if (option === "--send") args.send = true;
    else if (option === "--yes") args.yes = true;
    else if (option === "--include-judged-text") args.includeText = true;
    else if (option === "--no-front-matter") args.frontMatter = false;
    else if (option === "--jev-preview") args.preview = true;
    else if (option === "--jev" && mode === "text") continue;
    else if (option === "--json" || option === "--project-dir") {
      const value = argv[++index];
      if (!value || value.startsWith("--")) throw new Error();
      if (option === "--json") {
        args.json = value;
      } else {
        args.projectDir = value;
      }
    } else {
      throw new Error();
    }
  }
  if (!args.frontMatter || (args.yes && !args.send) || (args.preview && (args.send || seen.has("--jev")))
    || (args.includeText && (args.json === undefined || (!args.preview && !args.send)))
    || (mode === "text" && (!args.preview && (!args.send || !seen.has("--jev"))))) throw new Error();
  return args;
}
