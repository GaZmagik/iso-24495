import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The two request shapes preserved in the calibration record.
 */
export type RequestKind = "opening" | "block";
/**
 * One question of a request, worded as the calibration fixed it. `type`
 * decides the form its answer takes.
 */
export interface Question { type: "choice" | "noul"; instructions: string | string[]; criteria: Record<string, string> }
/**
 * One request, as `buildRequest` makes it. The calibration fixed its
 * wording, so a body is sent as built.
 */
export interface RequestBody { model: string; state: Record<string, string | number>; questions: Record<string, Question> }
/**
 * The recorded evidence for one calibrated gate: its cut-off, and the lower
 * bound on agreement measured over `clusters` clusters with `wrong`
 * disagreements. The figures are decimal text, which keeps their exact
 * digits.
 */
export interface GateEvidence { id: string; cutOff: string; dependencies: string[]; clusters: number; wrong: number; bound: string }
/**
 * Every new request and reply must name this model. The r11 templates
 * supply only the questions. Their original model stays in the record.
 */
export const MODEL = "jev-1.16.0";
/** The model that produced the bounds in results-r11.json. */
export const EVIDENCE_MODEL = "jev-1.13.0";
/**
 * The SHA-256 digest of the reviewed calibration catalogue.
 * `validateCalibration` refuses a catalogue that does not match it.
 */
export const CATALOGUE_DIGEST = "264f2270f881d99751ef13085f70da7f8a8917caa63abb859b38a7582674d538";
const TEMPLATE_DIGESTS = { opening: "ecf372a1dafdb7a00c97ddb823e4f5e4a6ed06ddd8ba7cea51542f7c984b0399", block: "c25950fd65014487a54c35050da0e60d6fc0b3307d3f6664b44207e74b3872bf" };

/**
 * The request body for one opening or one block: the pinned model, a copy of
 * `state`, and the questions of the arm A template for that kind.
 *
 * The template is read from disk on every call and its digest is not checked
 * here. Run `validateCalibration` first where the bytes must be the reviewed
 * ones.
 *
 * @param state The text the questions read: `opening` for an opening and
 *     `paragraph` for a block. It is copied, and its fields are not checked.
 * @throws The file system error when the template is missing, and a
 *     `SyntaxError` when it is not JSON.
 */
export function buildRequest(kind: RequestKind, state: Record<string, string | number>): RequestBody {
  const template = JSON.parse(readFileSync(join(import.meta.dir, "templates", `${kind}-A.json`), "utf8")) as RequestBody;
  return { model: MODEL, state: { ...state }, questions: template.questions };
}

/**
 * Return the recorded gate evidence from the integrity-checked catalogue.
 *
 * @returns One entry for each gate in `results-r11.json`, read from disk on
 *     every call.
 * @throws An error when the reviewed files cannot be read or their digests differ.
 */
export function calibrationEvidence(): GateEvidence[] {
  return JSON.parse(readReviewedCalibration(readFileSync).catalogue.toString("utf8")).gates;
}

/**
 * The verified opening questions and purpose evidence used by an opt-in audit.
 *
 * @throws An error when a reviewed file cannot be read or its digest differs.
 */
export function openingCalibration(): { questions: RequestBody["questions"]; evidence: GateEvidence[] } {
  const { catalogue, opening } = readReviewedCalibration(readFileSync);
  const { questions } = JSON.parse(opening.toString("utf8")) as RequestBody;
  const { gates } = JSON.parse(catalogue.toString("utf8")) as { gates: GateEvidence[] };
  return { questions, evidence: gates.filter(gate => gate.id.startsWith("purpose:")) };
}

/**
 * Checks that the catalogue and both arm A templates still hold the bytes
 * that were reviewed, and returns nothing when they do.
 *
 * The catalogue and templates are closed, reviewed inputs rather than user configuration.
 *
 * @param read Replaces the file reader. It is given the full path of each of
 *     the three files beside this module.
 * @throws An `Error` saying whether the catalogue or a template changed. The
 *     error from `read` when a file is missing.
 */
export function validateCalibration(read: (path: string) => Buffer = readFileSync): void {
  readReviewedCalibration(read);
}

function readReviewedCalibration(read: (path: string) => Buffer): { catalogue: Buffer; opening: Buffer } {
  const catalogue = read(join(import.meta.dir, "results-r11.json"));
  if (sha256(catalogue) !== CATALOGUE_DIGEST) throw new Error("Calibration integrity failed: catalogue bytes changed.");
  const opening = readTemplate("opening", read);
  readTemplate("block", read);
  return { catalogue, opening };
}

function readTemplate(kind: RequestKind, read: (path: string) => Buffer): Buffer {
  const template = read(join(import.meta.dir, "templates", `${kind}-A.json`));
  if (sha256(template) !== TEMPLATE_DIGESTS[kind]) throw new Error("Calibration integrity failed: template bytes changed.");
  return template;
}

/**
 * The SHA-256 digest of the bytes, as 64 lower-case hexadecimal characters.
 * Text is hashed as UTF-8. Empty input has a digest like any other.
 */
export function sha256(bytes: Buffer | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}
