'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const core = require('./core');

const STUDIO = path.join(__dirname, '..', 'public', 'index.html');

function send(res, status, body, type) {
  res.writeHead(status, { 'content-type': type || 'application/json; charset=utf-8' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1024 * 1024) reject(new Error('request body too large'));
      else chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        reject(new Error('request body must be JSON'));
      }
    });
    req.on('error', reject);
  });
}

// Serves the studio on 127.0.0.1 only. The board file on disk stays the
// single source of truth: every pin written in the browser is saved
// straight back to it, so the CLI, MCP server and studio never drift.
function createServer({ boardFile }) {
  const boardDir = path.dirname(path.resolve(boardFile));

  function load() {
    const board = JSON.parse(fs.readFileSync(boardFile, 'utf8'));
    return core.assertValid(board);
  }
  function save(board) {
    fs.writeFileSync(boardFile, `${JSON.stringify(board, null, 2)}\n`);
  }

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const route = url.pathname;

      if (req.method === 'GET' && route === '/') {
        return send(res, 200, fs.readFileSync(STUDIO), 'text/html; charset=utf-8');
      }
      if (req.method === 'GET' && route === '/api/board') {
        const board = load();
        return send(res, 200, { board, stats: core.boardStats(board) });
      }
      if (req.method === 'GET' && route === '/api/export.md') {
        return send(res, 200, core.exportMarkdown(load(), { openOnly: url.searchParams.has('open') }), 'text/markdown; charset=utf-8');
      }
      if (req.method === 'GET' && route.startsWith('/proto/')) {
        const board = load();
        const proto = board.prototypes.find((p) => p.id === decodeURIComponent(route.slice(7)));
        if (!proto) return send(res, 404, { error: 'unknown prototype' });
        if (proto.url) {
          res.writeHead(302, { location: proto.url });
          return res.end();
        }
        // Only files inside the board's folder tree are served.
        const file = path.resolve(boardDir, proto.path);
        if (!file.startsWith(boardDir + path.sep) && file !== boardDir) {
          return send(res, 403, { error: 'prototype path escapes the board folder' });
        }
        if (!fs.existsSync(file)) return send(res, 404, { error: `prototype file not found: ${proto.path}` });
        return send(res, 200, fs.readFileSync(file), 'text/html; charset=utf-8');
      }
      if (req.method === 'POST' && route === '/api/pins') {
        const body = await readJson(req);
        const board = load();
        const pin = core.addPin(board, body);
        save(board);
        return send(res, 201, { pin, stats: core.boardStats(board) });
      }
      const statusMatch = route.match(/^\/api\/pins\/([^/]+)\/status$/);
      if (req.method === 'POST' && statusMatch) {
        const body = await readJson(req);
        const board = load();
        const pin = core.setPinStatus(board, decodeURIComponent(statusMatch[1]), body.status);
        save(board);
        return send(res, 200, { pin, stats: core.boardStats(board) });
      }
      return send(res, 404, { error: 'not found' });
    } catch (error) {
      return send(res, 400, { error: error.message });
    }
  });
}

function startServer({ boardFile, port }) {
  const server = createServer({ boardFile });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port || 4178, '127.0.0.1', () => resolve(server));
  });
}

module.exports = { createServer, startServer };
