# Task board (S0-11)

The full backlog from the Agile Task Plan is in [backlog.csv](backlog.csv): every task with its sprint, module, type, estimated hours and priority.

## Progress

Sprints 0 to 5 are complete. Sprint 5 (Administration) is done: its 7 backend tasks (S5-01 to S5-07) and its 6 frontend tasks (S5-08 to S5-13) are all Done in [backlog.csv](backlog.csv). Sprint 6 (Idea discovery: conversation) is done: S6-01 to S6-10 are all Done. Sprint 7 (Idea discovery: research and ranking) is next.

| Sprint | Tasks | Hours | Status |
| --- | --- | --- | --- |
| 0 | 12 | 23 | Done |
| 1 | 15 | 36 | Done |
| 2 | 14 | 40 | Done |
| 3 | 9 | 22 | Done |
| 4 | 15 | 36 | Done |
| 5 | 13 | 39 | Done |
| 6 | 10 | 31 | Done |
| 7 to 17 | 126 | 393 | Todo |

Total: 88 of 214 tasks done (227 of 620 estimated hours).

## Set up a GitHub Project

1. In the repository, open Projects, then New project, then Board.
2. Name it "AI Project Supervisor".
3. Columns: Backlog, Todo, In progress, Review, Done.
4. Add custom fields: Sprint (text), Module (text), Type (single select: OPS, BE, FE, AI, DOC, and any other values in the CSV), Hours (number), Priority (single select: Must, Should, Could).
5. Import the tasks: GitHub Projects has no direct CSV import, so create issues in bulk with the GitHub CLI:

```bash
python docs/create_issues.py
```

Review the script output first; it only prints the commands unless you pass `--run`.

## Using Trello or Jira instead

Both can import `backlog.csv` directly. Map the columns: ID and Task to the card title, Sprint to a label or sprint field, Priority to priority, Hours to estimate.

## Working rules

- Work on Must tasks first within each sprint.
- Drop Could and Should tasks first if time runs short, never the Must tasks of the core lifecycle.
- One task, one branch, one pull request.
