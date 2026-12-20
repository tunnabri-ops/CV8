'use strict';

// CV8 core: a board of HTML prototypes plus pinned feedback.
// A board is one plain JSON file. Pins carry relative coordinates
// (0..1 across the prototype), so feedback survives window resizing
// and can be handed to a coding agent as a precise work list.

const SEVERITIES = ['note', 'fix', 'blocker'];
const STATUSES = ['open', 'resolved'];

function slugify(text) {
  const slug = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'prototype';
}

function createBoard(name, now) {
  return {
    version: 1,
    name: String(name || 'Prototype board'),
    createdAt: now || new Date().toISOString(),
    prototypes: [],
    pins: [],
  };
}

function validateBoard(board) {
  const errors = [];
  if (!board || typeof board !== 'object') return ['board must be an object'];
  if (board.version !== 1) errors.push('board.version must be 1');
  if (!Array.isArray(board.prototypes)) errors.push('board.prototypes must be an array');
  if (!Array.isArray(board.pins)) errors.push('board.pins must be an array');
  if (errors.length) return errors;

  const protoIds = new Set();
  for (const proto of board.prototypes) {
    if (!proto.id) errors.push('prototype is missing an id');
    else if (protoIds.has(proto.id)) errors.push(`duplicate prototype id: ${proto.id}`);
    else protoIds.add(proto.id);
    if (!proto.name) errors.push(`prototype ${proto.id || '?'} is missing a name`);
    if (!proto.path && !proto.url) {
      errors.push(`prototype ${proto.id || '?'} needs a path or a url`);
    }
    for (const dim of ['width', 'height']) {
      if (proto[dim] !== undefined && !(Number.isFinite(proto[dim]) && proto[dim] > 0)) {
        errors.push(`prototype ${proto.id || '?'} ${dim} must be a positive number`);
      }
    }
  }

  const pinIds = new Set();
  for (const pin of board.pins) {
    if (!pin.id) errors.push('pin is missing an id');
    else if (pinIds.has(pin.id)) errors.push(`duplicate pin id: ${pin.id}`);
    else pinIds.add(pin.id);
    if (!protoIds.has(pin.prototypeId)) {
      errors.push(`pin ${pin.id || '?'} references unknown prototype: ${pin.prototypeId}`);
    }
    for (const axis of ['x', 'y']) {
      if (!(Number.isFinite(pin[axis]) && pin[axis] >= 0 && pin[axis] <= 1)) {
        errors.push(`pin ${pin.id || '?'} ${axis} must be between 0 and 1`);
      }
    }
    if (!pin.text || !String(pin.text).trim()) {
      errors.push(`pin ${pin.id || '?'} has empty text`);
    }
    if (pin.severity !== undefined && !SEVERITIES.includes(pin.severity)) {
      errors.push(`pin ${pin.id || '?'} severity must be one of ${SEVERITIES.join(', ')}`);
    }
    if (pin.status !== undefined && !STATUSES.includes(pin.status)) {
      errors.push(`pin ${pin.id || '?'} status must be one of ${STATUSES.join(', ')}`);
    }
  }
  return errors;
}

function assertValid(board) {
  const errors = validateBoard(board);
  if (errors.length) throw new Error(`invalid board: ${errors.join('; ')}`);
  return board;
}

function uniqueId(base, taken) {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

function addPrototype(board, input) {
  assertValid(board);
  if (!input || (!input.path && !input.url)) {
    throw new Error('a prototype needs a path or a url');
  }
  const name = String(input.name || input.path || input.url);
  const taken = new Set(board.prototypes.map((p) => p.id));
  const proto = {
    id: uniqueId(slugify(input.id || name), taken),
    name,
    width: input.width || 390,
    height: input.height || 844,
  };
  if (input.path) proto.path = String(input.path);
  if (input.url) proto.url = String(input.url);
  if (input.notes) proto.notes = String(input.notes);
  board.prototypes.push(proto);
  return proto;
}

function nextPinId(board) {
  const taken = new Set(board.pins.map((p) => p.id));
  let n = board.pins.length + 1;
  while (taken.has(`p${n}`)) n += 1;
  return `p${n}`;
}

function addPin(board, input, now) {
  assertValid(board);
  const proto = board.prototypes.find((p) => p.id === input.prototypeId);
  if (!proto) throw new Error(`unknown prototype: ${input.prototypeId}`);
  const x = Number(input.x);
  const y = Number(input.y);
  if (!(x >= 0 && x <= 1) || !(y >= 0 && y <= 1)) {
    throw new Error('pin x and y must be between 0 and 1');
  }
  const text = String(input.text || '').trim();
  if (!text) throw new Error('pin text must not be empty');
  const severity = input.severity || 'note';
  if (!SEVERITIES.includes(severity)) {
    throw new Error(`severity must be one of ${SEVERITIES.join(', ')}`);
  }
  const pin = {
    id: nextPinId(board),
    prototypeId: proto.id,
    x: Math.round(x * 10000) / 10000,
    y: Math.round(y * 10000) / 10000,
    text,
    severity,
    status: 'open',
    author: String(input.author || 'reviewer'),
    createdAt: now || new Date().toISOString(),
  };
  if (input.selector) pin.selector = String(input.selector);
  board.pins.push(pin);
  return pin;
}

function setPinStatus(board, pinId, status) {
  assertValid(board);
  if (!STATUSES.includes(status)) {
    throw new Error(`status must be one of ${STATUSES.join(', ')}`);
  }
  const pin = board.pins.find((p) => p.id === pinId);
  if (!pin) throw new Error(`unknown pin: ${pinId}`);
  pin.status = status;
  return pin;
}

function removePin(board, pinId) {
  assertValid(board);
  const index = board.pins.findIndex((p) => p.id === pinId);
  if (index === -1) throw new Error(`unknown pin: ${pinId}`);
  return board.pins.splice(index, 1)[0];
}

function boardStats(board) {
  assertValid(board);
  const perPrototype = board.prototypes.map((proto) => {
    const pins = board.pins.filter((p) => p.prototypeId === proto.id);
    const open = pins.filter((p) => p.status !== 'resolved');
    return {
      id: proto.id,
      name: proto.name,
      pins: pins.length,
      open: open.length,
      resolved: pins.length - open.length,
      blockers: open.filter((p) => p.severity === 'blocker').length,
      fixes: open.filter((p) => p.severity === 'fix').length,
      notes: open.filter((p) => (p.severity || 'note') === 'note').length,
    };
  });
  // Deterministic recommendation: fewest open blockers, then fixes,
  // then open pins. Only meaningful with at least two prototypes.
  let recommendation = null;
  if (perPrototype.length >= 2) {
    const ranked = [...perPrototype].sort(
      (a, b) => a.blockers - b.blockers || a.fixes - b.fixes || a.open - b.open,
    );
    const [best, second] = ranked;
    const tied =
      best.blockers === second.blockers &&
      best.fixes === second.fixes &&
      best.open === second.open;
    recommendation = tied
      ? { id: null, reason: 'tied on open blockers, fixes and pins' }
      : {
          id: best.id,
          reason: `fewest open blockers (${best.blockers}), fixes (${best.fixes}) and pins (${best.open})`,
        };
  }
  return {
    name: board.name,
    prototypes: board.prototypes.length,
    pins: board.pins.length,
    open: board.pins.filter((p) => p.status !== 'resolved').length,
    resolved: board.pins.filter((p) => p.status === 'resolved').length,
    perPrototype,
    recommendation,
  };
}

function percent(value) {
  return `${Math.round(value * 100)}%`;
}

function exportMarkdown(board, options) {
  assertValid(board);
  const openOnly = Boolean(options && options.openOnly);
  const stats = boardStats(board);
  const lines = [
    `# Feedback: ${board.name}`,
    '',
    'Pinned review feedback for the HTML prototypes below. Coordinates are',
    'relative to each prototype frame (x across, y down). Work through the',
    'open blockers first, then fixes, then notes. When an item is done,',
    'mark its pin resolved instead of deleting it.',
    '',
    `${stats.prototypes} prototype(s), ${stats.open} open pin(s), ${stats.resolved} resolved.`,
  ];
  if (stats.recommendation && stats.recommendation.id) {
    lines.push(
      `Current front-runner by open feedback: **${stats.recommendation.id}** (${stats.recommendation.reason}).`,
    );
  }
  const severityOrder = { blocker: 0, fix: 1, note: 2 };
  for (const proto of board.prototypes) {
    const pins = board.pins
      .filter((p) => p.prototypeId === proto.id)
      .filter((p) => !openOnly || p.status !== 'resolved')
      .sort(
        (a, b) =>
          (a.status === 'resolved') - (b.status === 'resolved') ||
          severityOrder[a.severity || 'note'] - severityOrder[b.severity || 'note'] ||
          a.y - b.y ||
          a.x - b.x,
      );
    lines.push('', `## ${proto.name} (\`${proto.id}\`)`);
    lines.push(`Source: ${proto.path || proto.url} · frame ${proto.width || 390}×${proto.height || 844}`);
    if (proto.notes) lines.push(`Notes: ${proto.notes}`);
    if (!pins.length) {
      lines.push('', '_No pins._');
      continue;
    }
    lines.push('');
    for (const pin of pins) {
      const box = pin.status === 'resolved' ? 'x' : ' ';
      const selector = pin.selector ? ` · element \`${pin.selector}\`` : '';
      lines.push(
        `- [${box}] **${pin.severity || 'note'}** (${pin.id}, at ${percent(pin.x)} across, ${percent(pin.y)} down${selector}) — ${pin.text}`,
      );
    }
  }
  lines.push('');
  return lines.join('\n');
}

function exportJson(board, options) {
  assertValid(board);
  const openOnly = Boolean(options && options.openOnly);
  return {
    name: board.name,
    exportedFrom: 'CV8',
    stats: boardStats(board),
    prototypes: board.prototypes,
    pins: board.pins.filter((p) => !openOnly || p.status !== 'resolved'),
  };
}

module.exports = {
  SEVERITIES,
  STATUSES,
  slugify,
  createBoard,
  validateBoard,
  assertValid,
  addPrototype,
  addPin,
  setPinStatus,
  removePin,
  boardStats,
  exportMarkdown,
  exportJson,
};
