#!/usr/bin/env node
'use strict';

// Minimal MCP stdio server (JSON-RPC 2.0, newline-delimited) so a coding
// agent can read pinned prototype feedback and mark pins resolved.
// Every tool takes the board file path; nothing is cached between calls.

const fs = require('node:fs');
const readline = require('node:readline');
const core = require('./core');

const TOOLS = [
  {
    name: 'board_stats',
    description: 'Counts of prototypes and open/resolved pins, per-prototype breakdown, and the front-runner by open feedback.',
    inputSchema: {
      type: 'object',
      properties: { board: { type: 'string', description: 'Path to the board JSON file' } },
      required: ['board'],
    },
  },
  {
    name: 'list_pins',
    description: 'List pins, optionally only open ones or only for one prototype.',
    inputSchema: {
      type: 'object',
      properties: {
        board: { type: 'string' },
        openOnly: { type: 'boolean' },
        prototypeId: { type: 'string' },
      },
      required: ['board'],
    },
  },
  {
    name: 'export_feedback',
    description: 'Export the pinned feedback as a Markdown work list grouped by prototype, blockers first.',
    inputSchema: {
      type: 'object',
      properties: { board: { type: 'string' }, openOnly: { type: 'boolean' } },
      required: ['board'],
    },
  },
  {
    name: 'add_pin',
    description: 'Add a pin at relative coordinates (x, y between 0 and 1) on a prototype.',
    inputSchema: {
      type: 'object',
      properties: {
        board: { type: 'string' },
        prototypeId: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
        text: { type: 'string' },
        severity: { type: 'string', enum: core.SEVERITIES },
        selector: { type: 'string' },
      },
      required: ['board', 'prototypeId', 'x', 'y', 'text'],
    },
  },
  {
    name: 'set_pin_status',
    description: 'Mark a pin open or resolved after acting on its feedback.',
    inputSchema: {
      type: 'object',
      properties: {
        board: { type: 'string' },
        pinId: { type: 'string' },
        status: { type: 'string', enum: core.STATUSES },
      },
      required: ['board', 'pinId', 'status'],
    },
  },
];

function loadBoard(file) {
  if (!file) throw new Error('board path is required');
  return core.assertValid(JSON.parse(fs.readFileSync(file, 'utf8')));
}

function saveBoard(file, board) {
  fs.writeFileSync(file, `${JSON.stringify(board, null, 2)}\n`);
}

function callTool(name, args) {
  const input = args || {};
  switch (name) {
    case 'board_stats':
      return JSON.stringify(core.boardStats(loadBoard(input.board)), null, 2);
    case 'list_pins': {
      const board = loadBoard(input.board);
      const pins = board.pins
        .filter((p) => !input.openOnly || p.status !== 'resolved')
        .filter((p) => !input.prototypeId || p.prototypeId === input.prototypeId);
      return JSON.stringify(pins, null, 2);
    }
    case 'export_feedback':
      return core.exportMarkdown(loadBoard(input.board), { openOnly: input.openOnly });
    case 'add_pin': {
      const board = loadBoard(input.board);
      const pin = core.addPin(board, input);
      saveBoard(input.board, board);
      return JSON.stringify(pin, null, 2);
    }
    case 'set_pin_status': {
      const board = loadBoard(input.board);
      const pin = core.setPinStatus(board, input.pinId, input.status);
      saveBoard(input.board, board);
      return JSON.stringify(pin, null, 2);
    }
    default:
      throw new Error(`unknown tool: ${name}`);
  }
}

function handle(message) {
  const { id, method, params } = message;
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: (params && params.protocolVersion) || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'cv8', version: '1.0.0' },
      },
    };
  }
  if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  if (method === 'tools/call') {
    try {
      const text = callTool(params.name, params.arguments);
      return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } };
    } catch (error) {
      return {
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true },
      };
    }
  }
  if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
  if (id === undefined) return null; // notification
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } };
}

if (require.main === module) {
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const response = handle(message);
    if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
  });
}

module.exports = { TOOLS, callTool, handle };
