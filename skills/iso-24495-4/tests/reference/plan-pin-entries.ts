// What the plan pin records for each document it covers. The test in
// `../lib/jev/engine.test.ts` and the builder beside this file both call it,
// so the record and the check cannot drift apart.

import { planDocument } from "../../scripts/lib/jev/engine.ts";
import { readerProseBlocks } from "../../scripts/lib/parse.ts";
import { buildRequest, sha256 } from "../../scripts/lib/jev/catalogue.ts";
import { PLAN_SPECIMENS } from "../fixtures/plan-specimens.ts";
import { REFERENCE_SHAPES } from "../fixtures/reference-blocks.ts";

/**
 * What `planDocument` made of one document. The digest covers the whole
 * plan, every request body byte for byte; the rest shows a reader of a diff
 * which request changed.
 */
export interface PlanRecord {
  /** SHA-256 of the plan as `JSON.stringify` writes it. */
  digest: string;
  /** Each request, as its id, its kind and the state its body carries. */
  candidates: Array<{ id: string; kind: string; state: Record<string, string | number> }>;
  /** Each finding made without Jev, as its line and rule. */
  findings: string[];
}

/**
 * Every document the pin covers, by name: the specimens of
 * `plan-specimens.ts`, then the 302 documents of `reference-blocks.ts`, each
 * name prefixed with `reference: `. A reference document is its lines, each
 * ended by a line feed, as the block-structure test reads it.
 */
export function planPinDocuments(): Array<{ name: string; text: string }> {
  return [
    ...PLAN_SPECIMENS.map(specimen => ({ name: specimen.name, text: specimen.text })),
    ...REFERENCE_SHAPES.map(shape => ({ name: `reference: ${shape.name}`, text: shape.lines.map(line => `${line}\n`).join("") })),
  ];
}

/**
 * Rebuild the historical plan for the pin. The retired block requests are
 * reconstructed here for comparison and have no route to the sender.
 */
export function historicalPlan(text: string) {
  const plan = planDocument(text);
  const candidates = plan.candidates.map(({ id, line, kind, state }) => ({
    id, line, kind: kind as "opening" | "block", body: buildRequest(kind, state),
  }));
  for (const block of readerProseBlocks(text)) {
    const paragraph = block.lines.join(" ").replace(/\s+/g, " ").trim();
    if (paragraph === "") continue;
    candidates.push({ id: `${block.line}:block`, line: block.line, kind: "block", body: buildRequest("block", { paragraph }) });
  }
  return { candidates, findings: plan.findings.filter(finding => finding.rule === "opening-title") };
}

/** The record of what `historicalPlan` makes of each covered document, by name, in the order `planPinDocuments` gives. */
export function planPinEntries(): Record<string, PlanRecord> {
  const entries: Record<string, PlanRecord> = {};
  for (const document of planPinDocuments()) {
    const plan = historicalPlan(document.text);
    entries[document.name] = {
      digest: sha256(JSON.stringify(plan)),
      candidates: plan.candidates.map(candidate => ({ id: candidate.id, kind: candidate.kind, state: candidate.body.state })),
      findings: plan.findings.map(finding => `${finding.line} ${finding.rule}`),
    };
  }
  return entries;
}
