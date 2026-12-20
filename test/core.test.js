'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, before, after } = require('node:test');
const core = require('../src/core');
const { startServer } = require('../src/server');
const mcp = require('../src/mcp');
const { percentArg } = require('../src/cli');

function sampleBoard() {
  const board = core.createBoard('Checkout variants', '2026-12-20T00:00:00.000Z');
  core.addPrototype(board, { name: 'Checkout A', path: 'a.html' });
  core.addPrototype(board, { name: 'Checkout B', path: 'b.html' });
  return board;
}

test('slugify makes stable ids', () => {
  assert.equal(core.slugify('Checkout A!'), 'checkout-a');
  assert.equal(core.slugify('  '), 'prototype');
});

test('createBoard starts empty and valid', () => {
  const board = core.createBoard('Board');
  assert.deepEqual(core.validateBoard(board), []);
  assert.equal(board.version, 1);
});

test('addPrototype assigns unique ids and default frame', () => {
  const board = sampleBoard();
  const third = core.addPrototype(board, { name: 'Checkout A', path: 'c.html' });
  assert.equal(third.id, 'checkout-a-2');
  assert.equal(third.width, 390);
  assert.equal(third.height, 844);
});

test('addPrototype requires a path or url', () => {
  const board = core.createBoard('B');
  assert.throws(() => core.addPrototype(board, { name: 'X' }), /path or a url/);
  const proto = core.addPrototype(board, { name: 'Live', url: 'https://example.com' });
  assert.equal(proto.url, 'https://example.com');
});

test('addPin stores relative coordinates and defaults', () => {
  const board = sampleBoard();
  const pin = core.addPin(board, { prototypeId: 'checkout-a', x: 0.5, y: 0.25, text: 'Bigger tap target' });
  assert.equal(pin.id, 'p1');
  assert.equal(pin.severity, 'note');
  assert.equal(pin.status, 'open');
});

test('addPin rejects bad coordinates, text, severity and prototype', () => {
  const board = sampleBoard();
  assert.throws(() => core.addPin(board, { prototypeId: 'checkout-a', x: 1.2, y: 0, text: 'x' }), /between 0 and 1/);
  assert.throws(() => core.addPin(board, { prototypeId: 'checkout-a', x: 0, y: 0, text: '  ' }), /empty/);
  assert.throws(
    () => core.addPin(board, { prototypeId: 'checkout-a', x: 0, y: 0, text: 'x', severity: 'urgent' }),
    /severity/,
  );
  assert.throws(() => core.addPin(board, { prototypeId: 'nope', x: 0, y: 0, text: 'x' }), /unknown prototype/);
});

test('pin ids keep increasing after removal', () => {
  const board = sampleBoard();
  core.addPin(board, { prototypeId: 'checkout-a', x: 0, y: 0, text: 'one' });
  core.addPin(board, { prototypeId: 'checkout-a', x: 0, y: 0, text: 'two' });
  core.removePin(board, 'p1');
  const pin = core.addPin(board, { prototypeId: 'checkout-a', x: 0, y: 0, text: 'three' });
  assert.equal(pin.id, 'p3');
});

test('setPinStatus resolves and reopens, rejects unknown pins', () => {
  const board = sampleBoard();
  const pin = core.addPin(board, { prototypeId: 'checkout-a', x: 0, y: 0, text: 'x' });
  assert.equal(core.setPinStatus(board, pin.id, 'resolved').status, 'resolved');
  assert.equal(core.setPinStatus(board, pin.id, 'open').status, 'open');
  assert.throws(() => core.setPinStatus(board, 'p99', 'open'), /unknown pin/);
  assert.throws(() => core.setPinStatus(board, pin.id, 'done'), /status must be/);
});

test('validateBoard catches duplicates and dangling pins', () => {
  const board = sampleBoard();
  board.prototypes.push({ id: 'checkout-a', name: 'Again', path: 'x.html' });
  board.pins.push({ id: 'p1', prototypeId: 'ghost', x: 2, y: 0, text: '' });
  const errors = core.validateBoard(board).join('\n');
  assert.match(errors, /duplicate prototype id/);
  assert.match(errors, /unknown prototype/);
  assert.match(errors, /between 0 and 1/);
  assert.match(errors, /empty text/);
});

test('boardStats counts per prototype and recommends a front-runner', () => {
  const board = sampleBoard();
  core.addPin(board, { prototypeId: 'checkout-a', x: 0, y: 0, text: 'broken', severity: 'blocker' });
  core.addPin(board, { prototypeId: 'checkout-b', x: 0, y: 0, text: 'nice', severity: 'note' });
  const stats = core.boardStats(board);
  assert.equal(stats.open, 2);
  assert.equal(stats.perPrototype[0].blockers, 1);
  assert.equal(stats.recommendation.id, 'checkout-b');
});

test('boardStats reports a tie instead of guessing', () => {
  const board = sampleBoard();
  assert.equal(core.boardStats(board).recommendation.id, null);
});

test('exportMarkdown groups pins, blockers first, with coordinates', () => {
  const board = sampleBoard();
  core.addPin(board, { prototypeId: 'checkout-a', x: 0.5, y: 0.8, text: 'small note', severity: 'note' });
  core.addPin(board, { prototypeId: 'checkout-a', x: 0.5, y: 0.2, text: 'pay button dead', severity: 'blocker', selector: '.pay' });
  const md = core.exportMarkdown(board);
  assert.match(md, /# Feedback: Checkout variants/);
  assert.ok(md.indexOf('pay button dead') < md.indexOf('small note'));
  assert.match(md, /50% across, 20% down/);
  assert.match(md, /element `\.pay`/);
  assert.match(md, /## Checkout B/);
});

test('exportMarkdown openOnly hides resolved pins', () => {
  const board = sampleBoard();
  const pin = core.addPin(board, { prototypeId: 'checkout-a', x: 0, y: 0, text: 'done thing' });
  core.setPinStatus(board, pin.id, 'resolved');
  assert.match(core.exportMarkdown(board), /done thing/);
  assert.doesNotMatch(core.exportMarkdown(board, { openOnly: true }), /done thing/);
  assert.match(core.exportMarkdown(board), /- \[x\]/);
});

test('exportJson carries stats and pins', () => {
  const board = sampleBoard();
  core.addPin(board, { prototypeId: 'checkout-b', x: 0.1, y: 0.1, text: 'hi' });
  const json = core.exportJson(board);
  assert.equal(json.stats.pins, 1);
  assert.equal(json.pins[0].prototypeId, 'checkout-b');
});

test('percentArg parses CLI percentages', () => {
  assert.equal(percentArg('50%', 'x'), 0.5);
  assert.equal(percentArg('25', 'y'), 0.25);
  assert.throws(() => percentArg('101', 'x'), /between 0 and 100/);
});

test('example board in the repo is valid', () => {
  const file = path.join(__dirname, '..', 'examples', 'board.json');
  const board = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(core.validateBoard(board), []);
  assert.equal(core.boardStats(board).prototypes, 2);
});

test('mcp tools list, export and resolve through a board file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv8-'));
  const file = path.join(dir, 'board.json');
  const board = sampleBoard();
  core.addPin(board, { prototypeId: 'checkout-a', x: 0.5, y: 0.5, text: 'fix me', severity: 'fix' });
  fs.writeFileSync(file, JSON.stringify(board));
  assert.equal(mcp.TOOLS.length, 5);
  assert.match(mcp.callTool('export_feedback', { board: file }), /fix me/);
  const resolved = JSON.parse(mcp.callTool('set_pin_status', { board: file, pinId: 'p1', status: 'resolved' }));
  assert.equal(resolved.status, 'resolved');
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).pins[0].status, 'resolved');
  const init = mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(init.result.serverInfo.name, 'cv8');
});

let server;
let base;
let boardFile;

before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cv8-serve-'));
  fs.writeFileSync(path.join(dir, 'a.html'), '<h1>A</h1>');
  const board = core.createBoard('Served');
  core.addPrototype(board, { name: 'A', path: 'a.html' });
  boardFile = path.join(dir, 'board.json');
  fs.writeFileSync(boardFile, JSON.stringify(board));
  server = await startServer({ boardFile, port: 0 });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test('server serves the studio and board API', async () => {
  const studio = await (await fetch(`${base}/`)).text();
  assert.match(studio, /Pin mode/);
  const data = await (await fetch(`${base}/api/board`)).json();
  assert.equal(data.board.name, 'Served');
  assert.equal(data.stats.prototypes, 1);
});

test('server serves prototype files inside the board folder', async () => {
  const html = await (await fetch(`${base}/proto/a`)).text();
  assert.match(html, /<h1>A<\/h1>/);
  const missing = await fetch(`${base}/proto/nope`);
  assert.equal(missing.status, 404);
});

test('server writes pins back to the board file', async () => {
  const res = await fetch(`${base}/api/pins`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prototypeId: 'a', x: 0.5, y: 0.5, text: 'from the studio', severity: 'fix' }),
  });
  assert.equal(res.status, 201);
  const saved = JSON.parse(fs.readFileSync(boardFile, 'utf8'));
  assert.equal(saved.pins.length, 1);
  assert.equal(saved.pins[0].text, 'from the studio');
  const md = await (await fetch(`${base}/api/export.md?open=1`)).text();
  assert.match(md, /from the studio/);
});

test('server rejects invalid pins with a clear error', async () => {
  const res = await fetch(`${base}/api/pins`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prototypeId: 'a', x: 5, y: 0, text: 'bad' }),
  });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /between 0 and 1/);
});
