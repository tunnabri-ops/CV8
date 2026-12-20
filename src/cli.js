#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const core = require('./core');
const { startServer } = require('./server');

function usage() {
  return [
    'CV8 — compare HTML prototypes side by side, pin feedback, hand it to your coding agent.',
    '',
    'Usage:',
    '  cv8 init <board.json> [--name "Checkout variants"]',
    '  cv8 add <board.json> <file.html|https://…> [--name A] [--width 390] [--height 844] [--notes "…"]',
    '  cv8 pin <board.json> <prototypeId> <x%> <y%> "text" [--severity note|fix|blocker] [--selector ".cta"]',
    '  cv8 resolve <board.json> <pinId>     cv8 reopen <board.json> <pinId>',
    '  cv8 list <board.json>                cv8 stats <board.json>',
    '  cv8 export <board.json> [--format md|json] [--open-only] [--out feedback.md]',
    '  cv8 validate <board.json>',
    '  cv8 serve <board.json> [--port 4178]',
    '',
    'Coordinates for `pin` are percentages across and down the prototype frame.',
  ].join('\n');
}

function parseFlags(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = args[i + 1];
      if (next === undefined || next.startsWith('--')) flags[key] = true;
      else {
        flags[key] = next;
        i += 1;
      }
    } else positional.push(arg);
  }
  return { positional, flags };
}

function loadBoard(file) {
  const board = JSON.parse(fs.readFileSync(file, 'utf8'));
  core.assertValid(board);
  return board;
}

function saveBoard(file, board) {
  fs.writeFileSync(file, `${JSON.stringify(board, null, 2)}\n`);
}

function percentArg(value, label) {
  const number = Number(String(value).replace(/%$/, ''));
  if (!Number.isFinite(number) || number < 0 || number > 100) {
    throw new Error(`${label} must be a percentage between 0 and 100`);
  }
  return number / 100;
}

async function main(argv) {
  const [command, ...rest] = argv;
  const { positional, flags } = parseFlags(rest);

  switch (command) {
    case 'init': {
      const [file] = positional;
      if (!file) throw new Error('init needs a board file path');
      if (fs.existsSync(file) && !flags.force) {
        throw new Error(`${file} already exists (use --force to overwrite)`);
      }
      const board = core.createBoard(flags.name || 'Prototype board');
      saveBoard(file, board);
      console.log(`Created ${file}`);
      return;
    }
    case 'add': {
      const [file, source] = positional;
      if (!file || !source) throw new Error('add needs a board file and a prototype path or URL');
      const board = loadBoard(file);
      const isUrl = /^https?:\/\//.test(source);
      if (!isUrl && !fs.existsSync(path.resolve(path.dirname(file), source)) && !fs.existsSync(source)) {
        throw new Error(`prototype file not found: ${source}`);
      }
      const proto = core.addPrototype(board, {
        name: flags.name || path.basename(source).replace(/\.html?$/i, ''),
        path: isUrl ? undefined : source,
        url: isUrl ? source : undefined,
        width: flags.width ? Number(flags.width) : undefined,
        height: flags.height ? Number(flags.height) : undefined,
        notes: flags.notes,
      });
      saveBoard(file, board);
      console.log(`Added prototype ${proto.id} (${proto.name})`);
      return;
    }
    case 'pin': {
      const [file, prototypeId, x, y, ...textParts] = positional;
      if (!file || !prototypeId || x === undefined || y === undefined || !textParts.length) {
        throw new Error('pin needs: <board.json> <prototypeId> <x%> <y%> "text"');
      }
      const board = loadBoard(file);
      const pin = core.addPin(board, {
        prototypeId,
        x: percentArg(x, 'x'),
        y: percentArg(y, 'y'),
        text: textParts.join(' '),
        severity: flags.severity,
        selector: flags.selector,
        author: flags.author,
      });
      saveBoard(file, board);
      console.log(`Pinned ${pin.id} on ${pin.prototypeId} [${pin.severity}] ${pin.text}`);
      return;
    }
    case 'resolve':
    case 'reopen': {
      const [file, pinId] = positional;
      if (!file || !pinId) throw new Error(`${command} needs a board file and a pin id`);
      const board = loadBoard(file);
      const pin = core.setPinStatus(board, pinId, command === 'resolve' ? 'resolved' : 'open');
      saveBoard(file, board);
      console.log(`${pin.id} is now ${pin.status}`);
      return;
    }
    case 'list': {
      const [file] = positional;
      const board = loadBoard(file);
      for (const proto of board.prototypes) {
        console.log(`${proto.id}  ${proto.name}  (${proto.path || proto.url})`);
        for (const pin of board.pins.filter((p) => p.prototypeId === proto.id)) {
          console.log(
            `  ${pin.id} [${pin.status}/${pin.severity || 'note'}] ${Math.round(pin.x * 100)}%,${Math.round(pin.y * 100)}% ${pin.text}`,
          );
        }
      }
      if (!board.prototypes.length) console.log('No prototypes yet. Add one with: cv8 add <board.json> <file.html>');
      return;
    }
    case 'stats': {
      const [file] = positional;
      console.log(JSON.stringify(core.boardStats(loadBoard(file)), null, 2));
      return;
    }
    case 'export': {
      const [file] = positional;
      const board = loadBoard(file);
      const format = flags.format || 'md';
      const output =
        format === 'json'
          ? `${JSON.stringify(core.exportJson(board, { openOnly: flags['open-only'] }), null, 2)}\n`
          : core.exportMarkdown(board, { openOnly: flags['open-only'] });
      if (flags.out) {
        fs.writeFileSync(flags.out, output);
        console.log(`Wrote ${flags.out}`);
      } else process.stdout.write(output);
      return;
    }
    case 'validate': {
      const [file] = positional;
      const board = JSON.parse(fs.readFileSync(file, 'utf8'));
      const errors = core.validateBoard(board);
      if (errors.length) {
        console.error(errors.map((e) => `- ${e}`).join('\n'));
        process.exitCode = 1;
      } else console.log(`${file} is a valid CV8 board (${board.prototypes.length} prototypes, ${board.pins.length} pins)`);
      return;
    }
    case 'serve': {
      const [file] = positional;
      if (!file) throw new Error('serve needs a board file');
      const port = flags.port ? Number(flags.port) : 4178;
      const server = await startServer({ boardFile: path.resolve(file), port });
      console.log(`CV8 studio: http://127.0.0.1:${server.address().port}/  (board: ${file})`);
      console.log('Press Ctrl+C to stop.');
      return;
    }
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      console.log(usage());
      return;
    default:
      console.error(`Unknown command: ${command}\n\n${usage()}`);
      process.exitCode = 1;
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { main, parseFlags, percentArg };
