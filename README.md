# CV8

**Compare HTML prototypes side by side, pin feedback to exact spots, and
hand it to your coding agent as a work list.**

You have two or three variants of a screen as plain HTML files. CV8 puts
them on one local canvas. You click the exact spot that is wrong, write
what should change, and mark it a note, a fix or a blocker. One click
copies the whole review as Markdown — grouped by prototype, blockers
first, with coordinates — ready to paste to a coding agent. The agent
works through it and marks each pin resolved, in the studio, the CLI or
over MCP.

No account, no server to deploy, no API key. Zero dependencies,
Node.js 18 or newer. A board is one plain JSON file you can commit,
diff and share.

Inspired by [tt-a1i/html-canvas](https://github.com/tt-a1i/html-canvas).

## Quick start

```sh
git clone https://github.com/tunnabri-ops/CV8.git
cd CV8

# Try the bundled example: two checkout variants with pins
npm start
# open http://127.0.0.1:4178/
```

In the studio, **pin mode** lets you click a prototype to drop a pin;
**interact mode** lets you use the prototype itself (buttons, scroll).
**Copy feedback for agent** puts the open pins on your clipboard as
Markdown.

## Your own board

```sh
node src/cli.js init board.json --name "Checkout variants"
node src/cli.js add board.json variant-a.html --name "Variant A"
node src/cli.js add board.json variant-b.html --name "Variant B" --width 1280 --height 800
node src/cli.js serve board.json
```

Prototypes can also be URLs (`add board.json https://…`). Local files are
served from the board's folder; paths that escape that folder are refused.

## CLI

```sh
node src/cli.js pin board.json variant-a 50% 42% "Pay button must show the total" --severity fix
node src/cli.js list board.json
node src/cli.js stats board.json
node src/cli.js export board.json --open-only --out feedback.md
node src/cli.js resolve board.json p1
node src/cli.js validate board.json
```

Pin coordinates are percentages across and down the prototype frame, so
feedback stays correct whatever size the frame is displayed at. An
optional `--selector ".cta"` records which element the pin refers to.

`stats` also names a front-runner when one prototype has strictly fewer
open blockers, fixes and pins than the rest — and says "tied" instead of
guessing when they match.

## For coding agents (MCP)

```sh
node src/mcp.js   # stdio MCP server
```

Tools: `board_stats`, `list_pins`, `export_feedback`, `add_pin`,
`set_pin_status`. Each takes the board file path; nothing is cached, so
the agent always sees the pins a reviewer just dropped. See
[SKILL.md](SKILL.md) for the review workflow.

## Board format

```json
{
  "version": 1,
  "name": "Checkout variants",
  "prototypes": [
    { "id": "checkout-a", "name": "Checkout A", "path": "checkout-a.html",
      "width": 390, "height": 844 }
  ],
  "pins": [
    { "id": "p1", "prototypeId": "checkout-a", "x": 0.5, "y": 0.42,
      "text": "The pay button does not say the amount.",
      "severity": "fix", "status": "open" }
  ]
}
```

## Honest limits

- Pins point at a position in the frame, not at a DOM element. If the
  prototype layout changes a lot, re-check pin positions; the optional
  selector hint helps an agent find the element again.
- Prototypes run in iframes. A site that sends `X-Frame-Options: DENY`
  or a strict `frame-ancestors` policy will not render from a URL —
  save it as a local HTML file instead.
- One board file, last write wins. There is no live multi-user sync;
  share the board through git like any other file.
- The front-runner is simple arithmetic on open pins, not a design
  judgement. It only says which variant currently has less open feedback.

## Tests

```sh
npm test   # 21 tests: core, export, MCP tools, local server
```

## License

MIT
