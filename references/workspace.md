# Review workspace

Start with the intended outcome of each PR and explain any evidenced relationship
across repositories. A shared theme alone does not establish a dependency.
The workspace separates personal code review from readiness for merge,
deployment and rollout. Completing a personal review never approves a merge,
deployment or sale. Use the actual release gates and evidence for each finding.

## Author the overview

For each new review row, retain the canonical `kind`, `type`, `when`,
`reviewGuide`, source anchor and verification history. Optionally add a
`workspace` object alongside `reviewGuide` to make the navigation clearer.
Every field is optional. Text values must be nonempty plain text.

~~~json
{
  "workspace": {
    "stageLabel": "Before the first sale",
    "topic": "Payments and renewals",
    "question": "Who helps a customer correct a saved delivery address?",
    "title": "A saved delivery address blocks checkout",
    "consequence": "A returning customer may retry without knowing what to change.",
    "choices": [
      {"label": "Let the customer update it", "comment": "Please provide a way to update the address before checkout."},
      {"label": "Route to support", "comment": "Please show how support can correct the address before checkout."}
    ]
  }
}
~~~

This example is illustrative. Use the actual finding and product options.
`stageLabel` names a real gate within `when`, and should be consistent for
that stage within the PR. `topic` groups related technical work. `title`
briefly states the trigger and `consequence` says who is affected and how.
`question` asks the owner to make a concrete decision. Provide `choices` only
for Decision findings with supported, distinct actionable outcomes. Each
`comment` becomes an editable review comment. Avoid inventing choices or
implying a decision has been made. Omit fields when evidence is missing.
Older reports work with the existing finding titles, types and timing.

## Reading and review

The workspace starts with the next decision and matters before merge. Later
stages remain available in their own views. A single item opens directly.
Decisions are phrased as questions, technical work is grouped by topic, and
all details remain reachable. Check the concrete example, evidence limits,
verification plan and recommendation before choosing an action.

Question, Suggested fix, Explain simply and a supported decision choice each
replace the finding's current draft. Edit or remove it in My review. Save for
later keeps a private reminder. Dismiss removes the finding from the active
queue and can be reversed in history. Private notes stay out of copied review
text. Personal completion and reminders are stored locally with the snapshot.
Older snapshots sharing an identified PR remain accessible through History
in the local library. A new snapshot keeps its own decisions and evidence.
Portable HTML does not include private drafts or library history.
