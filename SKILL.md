# CV8 skill: pinned prototype feedback

Use CV8 when a human has reviewed HTML prototype variants and pinned
feedback, or when you need that feedback as a work list.

## Workflow

1. Find the board file (usually `board.json`). Run
   `node src/cli.js validate <board.json>` if unsure it is well formed.
2. Read the work list: `node src/cli.js export <board.json> --open-only`,
   or the MCP `export_feedback` tool with `openOnly: true`.
3. Work blockers first, then fixes, then notes. Coordinates are relative
   to the prototype frame (x across, y down); a pin may also carry an
   element selector. Open the prototype file named in the export and
   find the element at that position before editing.
4. After fixing an item, mark it resolved — do not delete the pin:
   `node src/cli.js resolve <board.json> <pinId>` or MCP
   `set_pin_status`. The reviewer re-checks resolved pins in the studio.
5. If feedback is ambiguous, add a reply pin next to it with
   `add_pin` (severity `note`) instead of guessing.

## Rules

- Never edit pin text written by a reviewer; add your own pin instead.
- The front-runner in `stats` is pin arithmetic, not a design decision.
  Do not delete the losing prototype unless the human says so.
