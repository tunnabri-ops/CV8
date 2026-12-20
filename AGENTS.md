# Working on CV8

- Zero dependencies; Node.js 18+. Do not add packages.
- `src/core.js` is pure board logic (validate, pin, stats, export) and
  must stay free of filesystem and network code.
- The board JSON file is the single source of truth. CLI, studio server
  and MCP server all read/write it directly; never cache board state.
- The studio binds to 127.0.0.1 only and serves prototype files only
  from inside the board's folder.
- Run `npm test` before committing; keep the README honest about limits.
