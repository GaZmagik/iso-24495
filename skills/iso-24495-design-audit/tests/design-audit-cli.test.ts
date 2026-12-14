import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ENTRY = join(import.meta.dir, "..", "scripts", "design-audit-cli.ts");
// Each case pays for a cold Bun start, which can take seconds on a busy machine.
const ENTRY_TIMEOUT_MS = 20_000;

async function run(args: string[]): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const proc = Bun.spawn(["bun", ENTRY, ...args], { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  return { stdout, stderr, exitCode: await proc.exited };
}

describe("design-audit-cli", () => {
  test("passes the exit code through for usage, the offline default and an explicit preview", async () => {
    const project = mkdtempSync(join(tmpdir(), "iso-design-entry-"));
    try {
      const file = join(project, "doc.md");
      writeFileSync(file, "# Title\n\nFirst sentence here. Second sentence here.\n");

      const [usage, offline, plan] = await Promise.all([
        run([]),
        run([file, "--project-dir", project]),
        run([file, "--jev-preview", "--project-dir", project]),
      ]);

      expect(usage.exitCode).toBe(2);
      expect(plan.exitCode).toBe(0);
      expect(offline.exitCode).toBe(0);
      expect(offline.stdout).toContain("Mechanical findings");
      expect(offline.stdout).not.toContain("Transmission preview");
      expect(plan.stdout).toContain("Total: 1 request, 2 questions.");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  }, ENTRY_TIMEOUT_MS);
});
