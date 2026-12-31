# Finding guides and verification plans

First [verify each candidate](verification-first.md) and record its outcome.
For new guided reports in both self and peer review, add `reviewGuide` to each
review finding. Write for someone deciding what to say to the author. Use a
specific situation, a ready-to-send question, and an editable comment explaining
the impact and a supported fix. For a product decision, ask the owner to choose
when intent is unknown. Never imply that a product rule has been approved.

Give each alternative its own comment in the same order as `alternatives`.
Include short numbered verification steps, a visible expected result and a
status explaining what evidence exists and what remains unknown. Example fields
for a hypothetical finding with one alternative

```json
{
  "reviewGuide": {
    "question": "Can the January 10 override survive a switch to weekly dates?",
    "request": "The switch may omit the one-off date because three days already fit. Could we send the displayed deadline on every calendar switch?",
    "steps": ["Set January 10 for one occurrence.", "Switch to weekly dates, save and reopen."],
    "expected": "The occurrence is still due January 10.",
    "status": "The command was reviewed. A saved occurrence has not been checked.",
    "alternativeRequests": ["Could the server preserve the override instead? Please check both client and API conversions."]
  },
  "verificationPlan": {
    "surface": "Web and mobile",
    "setup": "Use a test task planned January 5 with a January 10 override.",
    "steps": ["Switch to weekly dates.", "Save and reopen in both clients."],
    "expected": "Both clients retain January 10.",
    "evidence": "The form code was inspected.",
    "limit": "No saved record was checked."
  }
}
```

Add an optional `reviewGuide.timeline` for two ranges sharing the same `end`.
Each row has `label`, `start`, `end`, and positive integer `span` in days
(up to 36500). Use concise date labels and accurate spans.

Add `verificationPlan` to each finding with an uncovered path and each
unverified `journey.v2.checks` entry. If a check and finding share the same
plan, set the check's `findingId` to the finding ID and put the plan on the
finding only. A simulated helper result can still leave the actual UI, save,
reload, or delivery untested. Describe the missing part and a safe, concrete
test using synthetic values in a local or sandbox environment. Separate
observations from expected results. Include relevant revision and evidence
limits. Never claim a test or approval occurred without evidence.

The workspace opens the dashboard or PR overview, then a stage, finding or My review. See [Review workspace](workspace.md).
Choosing Question, Suggested fix or Explain simply includes its editable comment immediately. Explain simply asks the receiving agent for a plain-language worked example and a decision before any changes.
Save for later and Dismiss keep it out of the review. Private notes stay local
and are excluded from copied review text. My review groups comments by PR and
file and copies the complete draft on request. For a blocked or inconclusive finding, the prompt
gives another agent the remaining steps and expected result. The agent should
report the tested revision, actual result and any blockers. Resolved findings
and their linked checks need no further prompt. Nothing is posted automatically. The full report
remains available for graph, diff and line-level work. On correction or refresh,
keep anchors current, update affected evidence, plans and blocker next steps, and
reuse unaffected checks only under [the reuse rule](verification-first.md#reuse-on-a-corrected-revision).
Do not reset unrelated stable IDs automatically. Older manifests may omit these
fields.

## Explain the situation first

For every new finding, add an optional structured `reviewGuide.context` object.
New guided reports should include it. Older guides and manifests without it remain
readable. Keep the existing top-level finding `context` text for older readers.

```json
{
  "shortTitle": "The build can block again on January 21",
  "goal": "A developer wants the build to pass its security check.",
  "usage": "Occasional use",
  "trigger": "The build runs after the temporary exception expires.",
  "evidence": "Local audit and simulated clock",
  "proof": "The local audit allowed the named version and a simulated clock checked expiry, but a future audit result is unknown.",
  "impact": "If the issue is still reported after expiry, the build could stop.",
  "exampleTitle": "The same issue before and after expiry",
  "example": [
    ["Check plist 3.1.1 on the named Expo path before expiry.", "The issue remains visible but the exception can allow it."],
    ["Check the same report at January 21, 00:00 UTC.", "The exception has expired and the issue can block the build."]
  ],
  "choices": [["Replace the dependency", "Check the replacement without the exception."]]
}
```

This object goes inside `reviewGuide.context`, alongside its question and request.

## Keep usage, evidence and impact separate

Use the exact UI labels `Normal use`, `Occasional use` or `Edge case` for
`usage`. These describe how the triggering situation arises in the workflow.
Normal use covers an ordinary task. Occasional use covers a less frequent but
expected action. An edge case needs unusual conditions, timing or recovery.
Classify the full trigger, including any extra condition, and explain it in
`trigger`. These are qualitative judgments. Without measurements, avoid
percentages or claims about how often the issue occurs. If the classification
is uncertain, say why in the trigger or proof.

Use `evidence` as a short label for the strongest relevant observation.
In `proof`, name what was inspected or run, the result, the revision if known,
and what remains unchecked. Code review establishes what the code says.
A simulation establishes what happened in the simulated inputs. A test of a
request or helper establishes that boundary only. A browser review of wording
does not establish owner approval. A passing test that repeats a notification
does not cover recovery when no second notification arrives.

Keep `impact` specific to the person or system affected. State the consequence
conditionally when the behavior is unverified. A common action can have a
low-impact consequence and an unusual recovery can have a high-impact one.
Set the finding's severity from the consequence and exposure, using evidence
limits explicitly. Avoid presenting a simulated failure as a confirmed UI,
saved-data or delivery failure. Claim a regression only when the same
conditions were checked against both revisions.

Use a short title that names the trigger and consequence. Introduce the product
model before technical identifiers. Give two to four concrete action/result
pairs in `example`. Mark hypothetical outcomes as possible. Optional `choices`
contains name/meaning pairs when comparing approaches helps.

Use a question a reviewer can send as written and a request that explains the
impact and a supported fix. Align alternative requests with the original options.
The verification steps should test the same example and name the visible result.
Separate simulated or code-only evidence from actual UI, saved records, delivery
and owner approval. Do not turn a simulated failure into a claim of a regression.
