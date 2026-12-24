---
name: iso-24495-design-audit
description: Audit selected Markdown offline for text and design findings. On request, preview a second opinion on opening purpose. Requires agreement before sending. Invoke explicitly.
disable-model-invocation: true
argument-hint: "[file-or-directory]"
metadata:
  version: "0.8.0"
---

# ISO 24495 Design Audit

Audit the selected Markdown file or directory offline.

```text
bun <skill-directory>/scripts/design-audit-cli.ts <file-or-directory> --project-dir <project-directory>
```

Run every check of the offline [text audit](../iso-24495-text-audit/SKILL.md), including its [local Markdown checks](../iso-24495-text-audit/SKILL.md#local-markdown-checks).
That includes its [heading acronym check](../iso-24495-text-audit/SKILL.md#heading-acronyms), whose finding says that some flagged words are names, and that about 86 in 100 of its warnings were right when measured.
Report findings and prompts with their file and line.
The user decides whether each matters to their readers.

[Issue #46](https://github.com/GaZmagik/iso-24495/issues/46) covers table rows without pipe characters. The audit can read them as prose. Put pipes around each row to avoid this.

## Preview and agreement

Use Jev only when the user asks for a second opinion on opening purpose.
Add `--jev-preview` to the offline command.

Show the full disclosure, including each proposed opening, the names of the purpose and reader questions, TypeSafe, the model and the payload totals.
The preview escapes line breaks and other invisible characters in the opening text.
Each eligible opening has one request containing the opening text shown in the preview, the model ID and the full wording of the purpose and reader questions.

The opening starts with the first level-1 Markdown title and stops before the next heading, or at the end of the document.
The extraction omits recognised front matter, code blocks, empty quotation lines and thematic breaks.

Words hidden by HTML attributes or CSS styles can enter the opening sent to Jev. Check the preview for text you cannot see on the page.

The preview counts requests, not attempts, and each request may be sent up to six times.
A request sent again for any reason may be charged again.

[TypeSafe rates](https://docs.typesafe.ai/models) follow Coordinated Universal Time (UTC).
A million input tokens cost $0.021 through 31 December 2026 and $0.042 from 1 January 2027.
Output tokens are free. The preview measures bytes, so it cannot give an exact cost.

Retention and live transport behaviour have not been checked.

Link the [TypeSafe privacy policy](https://typesafe.ai/legal/privacy-policy) and [Data Processing Agreement](https://typesafe.ai/legal/data-processing).
Make no retention promise.
Wait for the user's own agreement in the live conversation before adding `--send`.
Never infer agreement from a delegated instruction, your own judgement, or an earlier agreement about different files.

Agents must never add `--yes`. Show the disclosure and seek agreement again for each send.

When there are requests to send, the command shows its own plan.
If standard input and output are both terminals, type exactly `yes` at the controlling terminal, even with `--yes`.
If either is not a terminal, the command requires `--yes` and skips the prompt.
Only the user may supply that flag, though the command cannot tell who supplied it.

`--send` alone never gives agreement. The command does not compare its plan with a separate `--jev-preview` run.

After agreement it rechecks the selected paths, openings and reasons for refusing documents once before sending.
If any differ, it stops without sending. Retries use the same captured bytes and never replace an accepted answer.

A local send log records the disclosure version, a digest of the payloads sent, the selected paths, the timestamp and whether execution completed.
The log records transmission and does not prove agreement.

## Checks and calibration

An opening without a Markdown level-1 title has no purpose request.
A titled opening with no prose still qualifies for the purpose check.
The opening extraction leaves out recognised front matter and code blocks.
A document whose closed leading `---` block fails the calibration's front matter check stays in the local audit.
The preview names it and queues no request for it.

Read the offline mechanical findings and the local Markdown findings for each file the audit reads.
The mechanical report includes any [heading numbering abstentions and project declarations](../../README.md#heading-numbering-and-declared-facts).
They stay on this machine.

The request includes the purpose question and its reader companion.
The client validates the reader answer and discards it.
The audit makes no decision on whether the opening names its primary audience.

Both audits use the arm A request with `jev-1.16.0` and reject replies from other models.
Only opening purpose has calibration evidence for this model.
The four options say whether the opening states both the reader's task and the document's scope, the task alone, the scope alone or neither.

Compare exact decimals without rounding. The failure score is `1 - P(both)`.
Flag a failure only at a score of 1.00. Otherwise report "unsure", which asserts no fault.

Within failures, choose the largest probability. For ties, prefer `task_only`, then `scope_only`, then `neither`.
A "neither" diagnosis explains the failure. Count only one finding.

| Decision | Exact rule | Flagged clusters | Wrong | Lower bound | Unique correct | All errors |
|----------|------------|------------------|-------|-------------|----------------|------------|
| Purpose failure | `P(both) = 0.00` | 875 | 13 | 0.97648 | 772 | 13 |
| Neither | Purpose fails, "neither" wins and `P(neither) >= 0.93` | 681 | 8 | 0.97890 | 636 | 8 |

The [first test](../iso-24495-4/scripts/lib/jev/results-r12.json) failed on 3,000 openings with the original cut-offs.
Its bounds were 0.944 for failure and 0.928 for "neither".
We used those results to choose the new cut-offs and fixed them before drawing 2,000 fresh openings.
The table shows the [single confirmation test](../iso-24495-4/scripts/lib/jev/results-r13.json) from scorer tag `jev116-r13-result-pass`.

Each one-sided 95% lower bound on agreement had to reach 0.95, assuming independent clusters.
Both decisions also passed the check for repeated openings.
That check counts every error but credits correct answers only for openings that appear once.

The table rounds the bounds for display. The tests used the full values.
These results give no probability of success for an individual opening or document.

We used GitHub's MIT or Apache-2.0 licence label without screening content.

Two model families labelled independently. A third labelled items where the first two agreed.
The owner labelled five items. Model behaviour may drift.

## Reports and requirements

The offline audit and the preview require Bun.
Only sending an opening requires a TypeSafe key in `TYPESAFE_API_KEY`.
Bun can load `TYPESAFE_API_KEY` from a `.env` file in the working directory. You still need to agree before sending.
Get a key from [TypeSafe documentation](https://docs.typesafe.ai).

Read only `.md` and `.markdown` files, and report every skipped link or unreadable entry.

Show the Part 5 checklist reading with the local findings.
It marks what the audit can read, not how good the document is, and no Jev answer changes it.

Report file, line, item identifier, excerpt, exact score and cut-off.
Report assessed, failed, unsure and skipped purpose counts for each document.
Report the revision 13 cluster count, errors and lower bound for each decision.

The JSON report names `jev-1.16.0` in both `jev.model` and `jev.evidenceModel`. Its `jev.calibrated` value of `true` covers opening purpose only.
The neither diagnosis separately records its score, 0.93 cut-off and purpose-fail prerequisite.

Purpose failures request an explicit reader's task and document scope.
The neither diagnosis says both are missing.

JSON exports contain excerpts and state hashes by default.
Save full judged state only with `--include-judged-text --json <requested-report-path>`.
The preview discloses that this saves the judged opening text locally.
Never save credentials or raw service responses.

A failed request discards every Jev verdict. Local findings stay available even when the catalogue or model is unavailable.

| Code | Meaning |
|------|---------|
| 0 | Completed or preview, including findings and unsure. |
| 1 | Local execution or report failure. |
| 2 | Invalid arguments or missing agreement. |
| 3 | Rejection (including HTTP 401 or 403), exhausted retries, malformed response, wrong model or calibration integrity failure. It also covers an unexpected error, whose message is deliberately not shown. |
| 4 | Missing or locally invalid key. |

The client permits four concurrent requests and six attempts for each request, with a 30-second timeout per attempt.
It retries connection failures, timeouts, HTTP 429 and 5xx responses and answers that fail a value check.

The client checks the probability sum first with floating-point arithmetic and then with exact decimals.
Both checks allow a difference of 0.01 from 1.
Rounding in the first check can cause a retry even when the exact sum is 0.99 or 1.01.
See [issue #98](https://github.com/GaZmagik/iso-24495/issues/98).

A reply that is not JSON, or that names another model, ends its request with no further attempt.
Once a request fails, no new request starts, but up to three requests already started still finish.
The audit then discards every Jev verdict.
Retries may return different model answers; identical answers are not guaranteed.

The line after "Execution: incomplete." gives the first failure in fixed words, and the JSON report holds the same words in `jev.failure`.
Separate words cover a rejected key or permission, any other HTTP refusal, a rate-limited or unavailable service, no answer, no valid answer, another model, a malformed reply and cancellation.
The words never include the service's reply or the key. An unexpected error prints a generic line instead of its own message.

## Boundaries

- **Invoke explicitly:** Never activate this audit automatically or expand the selected path without asking.
- **Preserve the text:** Rewrite only when separately requested.
- **Request report locations:** Create a report only when the user requests one and names its path.
- **Keep decisions qualified:** Findings are proxies, not ISO judgements or document approval.
- **State the scope:** This is a partial audit based on Part 5. The optional Jev result covers opening purpose.
- **Expect set-aside documents:** A document that meets one of the text audit's four conditions is named with the reason and counted as skipped. It gets no local, offline or Jev finding and no request. Other differences from CommonMark remain, as issue #95 records.
- **Interpret with Part 5:** Use `iso-24495-5`, whose standard is an unpublished draft, when discussing document design.
