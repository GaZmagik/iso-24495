import { readDocument } from "../parse.ts";
import { designFindings, openingSection, type LocalFinding } from "../design-checks.ts";
import { compare, decimalText, ONE, parseDecimal, subtract, ZERO, type Decimal } from "./decimal.ts";

/**
 * One request a Jev audit would send, and the line of the document it is
 * about.
 */
export interface Candidate {
  id: string;
  line: number;
  kind: "opening";
  state: { opening: string };
}
/**
 * What a Jev audit would do with one document: the requests it would send,
 * and the findings it made without sending anything.
 */
export interface DocumentPlan { candidates: Candidate[]; findings: LocalFinding[] }
/**
 * A purpose verdict on one request. `score` and `cutOff` are decimal
 * text with their exact digits. A band of "unsure" asserts no fault.
 */
export interface Decision {
  rule: "opening-purpose";
  band: "fail" | "unsure";
  score: string;
  cutOff: string;
  diagnosis?: "neither";
  diagnosisGate?: { id: "purpose:diagnosis:neither"; score: string; cutOff: "0.93"; prerequisite: "purpose:fail" };
}
/**
 * Jev's answers by question, each number read exactly from the digits Jev
 * sent.
 */
export type ExactAnswers = Record<string, Decimal | Record<string, Decimal>>;

/**
 * Read the opening that a Jev audit could send and run the local design checks.
 *
 * The opening state preserves the calibrated extraction. It includes the
 * first Markdown level-1 title and the text up to the next heading.
 * A leading front matter block and code are left out by the calibrated reader.
 * Creating this plan reads no catalogue or request template.
 */
export function planDocument(text: string): DocumentPlan {
  const section = openingSection(text);
  const findings = designFindings(text, {}, section);
  if (section === undefined) return { candidates: [], findings };

  const document = readDocument(text);
  const { title } = section;
  const from = section.firstBodyLine - 1;
  const to = section.nextHeadingLine - 1;
  const body = document.lines.slice(from, to).filter((line, offset) => !document.hidden(from + offset)
    && !/^\s*>[\s>]*$/.test(line) && !/^[\s>]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(line)).join("\n").trim();
  const opening = `# ${title.text}\n\n${body}`.trim();
  return { candidates: [{ id: `${title.line}:opening`, line: title.line, kind: "opening", state: { opening } }], findings };
}

/**
 * Revision 13 fails only when the probability of "both" is exactly zero.
 * Report the score as one minus that probability, as in the calibration.
 * A failed opening carries the diagnosis "neither" when that option
 * outscores "task_only" and "scope_only" and is at least 0.93.
 *
 * @param answers The four purpose probabilities returned by the client.
 * @throws A TypeError when the purpose answer or an option is absent.
 */
export function classify(answers: ExactAnswers): Decision {
  const probabilities = answers.purpose as Record<string, Decimal>;
  const both = probabilityOf(probabilities, "both");
  const score = subtract(ONE, both);
  const decision: Decision = { rule: "opening-purpose", band: compare(both, ZERO) === 0 ? "fail" : "unsure", score: decimalText(score), cutOff: "1.00" };
  let best = "task_only";
  for (const option of ["task_only", "scope_only", "neither"]) {
    if (compare(probabilityOf(probabilities, option), probabilityOf(probabilities, best)) > 0) best = option;
  }
  const neither = probabilityOf(probabilities, "neither");
  if (decision.band === "fail" && best === "neither" && compare(neither, parseDecimal("0.93")) >= 0) {
    decision.diagnosis = "neither";
    decision.diagnosisGate = { id: "purpose:diagnosis:neither", score: decimalText(neither), cutOff: "0.93", prerequisite: "purpose:fail" };
  }
  return decision;
}

/**
 * The exact probability the purpose answer gives one of its options.
 *
 * @throws A `TypeError` when the answer holds no probability for the option.
 */
function probabilityOf(probabilities: Record<string, Decimal>, option: string): Decimal {
  const probability = probabilities[option];
  if (probability === undefined) throw new TypeError(`The purpose answer holds no probability for ${option}.`);
  return probability;
}
