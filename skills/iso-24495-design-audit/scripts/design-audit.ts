import { runAuditCli, type AuditDependencies } from "../../iso-24495-4/scripts/lib/jev/audit.ts";

export { planDocument } from "../../iso-24495-4/scripts/lib/jev/engine.ts";
export { selectDocuments, formatPlan, formatFindings } from "../../iso-24495-4/scripts/lib/jev/audit.ts";

/**
 * Audit Markdown offline. Add `--jev-preview` to inspect an optional purpose
 * request or `--send` to send it after agreement. See `runAuditCli` for details.
 */
export function runCli(argv: string[], stdout: (text: string) => void, stderr: (text: string) => void, dependencies: AuditDependencies = {}): Promise<number> {
  return runAuditCli("design", argv, stdout, stderr, dependencies);
}
