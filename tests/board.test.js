'use strict';

const assert = require('assert').strict;
const { JSDOM } = require('jsdom');
const rules = require('../assets/js/scrabble-rules.js');
const state = require('../assets/js/scrabble-dojo-state.js');
const boardModule = require('../assets/js/scrabble-dojo-board.js');
const day = require('../assets/data/daily-puzzles.json').days['2026-12-21'];

const puzzle = state.normalizePuzzle(day, rules);

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

function makeBoard(overrides = {}) {
  const app = {
    puzzle: puzzle,
    game: {
      status: 'active',
      stage: 3,
      stages: {
        '3': {
          round: 1,
          rack: ['E', 'W', 'E', 'R', 'H', 'E', 'L'],
          placements: [],
          rounds: [],
          endedBy: null
        }
      }
    },
    derived: {
      stage3SeedBoard: { '7,3': 'V', '8,3': 'A', '9,3': 'I', '10,3': 'R' }
    },
    els: {},
    boardView: {
      initialized: false,
      zoom: 1,
      x: 0,
      y: 0,
      naturalWidth: 0,
      naturalHeight: 0,
      viewportWidth: 0,
      viewportHeight: 0,
      cellSize: 0,
      cellPitch: 0,
      contentLeft: 0,
      contentTop: 0,
      minZoom: 0.5,
      maxZoom: 3,
      initialZoom: 1
    },
    drag: null,
    dragPending: null,
    boardPointers: {},
    boardPan: null,
    pinch: null,
    suppressClickUntil: 0,
    selectedRackIndex: null,
    ...overrides
  };
  const board = boardModule.create({
    app: app,
    rules: rules,
    commit: overrides.commit || function () {},
    isStagePlayable: overrides.isStagePlayable || function () { return true; },
    isStage3Playable: overrides.isStage3Playable || function () { return true; }
  });
  return { app: app, board: board };
}

test('clampNumber and focus bounds', () => {
  const { board } = makeBoard();
  assert.equal(board.clampNumber(5, 0, 3), 3);
  assert.equal(board.clampNumber(-1, 0, 3), 0);
  assert.deepStrictEqual(board.stage3FocusBounds(), {
    minRow: 7, maxRow: 10, minCol: 2, maxCol: 3
  });
});

test('computeInsertionIndex finds gaps in a tile row', () => {
  const dom = new JSDOM('<!doctype html><div id="rack"></div>');
  const container = dom.window.document.getElementById('rack');
  const tiles = [0, 1, 2].map((i) => {
    const el = dom.window.document.createElement('div');
    el.setAttribute('data-drag-zone', 'rack');
    el.getBoundingClientRect = () => ({
      left: i * 60, right: i * 60 + 48, top: 0, bottom: 48, width: 48, height: 48
    });
    container.appendChild(el);
    return el;
  });
  const { board } = makeBoard();
  assert.equal(board.computeInsertionIndex(container, 24, 24, tiles[0]), 0);
  assert.equal(board.computeInsertionIndex(container, 84, 24, tiles[0]), 0);
  assert.equal(board.computeInsertionIndex(container, 174, 24, tiles[0]), 2);
  assert.equal(board.computeInsertionIndex(container, 300, 24, tiles[0]), 2);
});

test('applyDragDrop reorders rack and moves tiles between rack and board', () => {
  const { app, board } = makeBoard();
  assert.equal(board.applyDragDrop({
    meta: { zone: 'rack', index: 0 },
    target: { kind: 'list', zone: 'rack', index: 2 }
  }), true);
  assert.deepStrictEqual(app.game.stages['3'].rack, ['W', 'E', 'E', 'R', 'H', 'E', 'L']);

  assert.equal(board.applyDragDrop({
    meta: { zone: 'rack', index: 4 },
    target: { kind: 'board', row: 9, col: 2, valid: true }
  }), true);
  assert.deepStrictEqual(app.game.stages['3'].placements, [{ row: 9, col: 2, letter: 'H' }]);
  assert.deepStrictEqual(app.game.stages['3'].rack, ['W', 'E', 'E', 'R', 'E', 'L']);

  assert.equal(board.applyDragDrop({
    meta: { zone: 'board', row: 9, col: 2 },
    target: { kind: 'board', row: 8, col: 2, valid: true }
  }), true);
  assert.deepStrictEqual(app.game.stages['3'].placements, [{ row: 8, col: 2, letter: 'H' }]);

  assert.equal(board.applyDragDrop({
    meta: { zone: 'board', row: 8, col: 2 },
    target: { kind: 'list', zone: 'rack', index: 1 }
  }), true);
  assert.deepStrictEqual(app.game.stages['3'].placements, []);
  assert.deepStrictEqual(app.game.stages['3'].rack, ['W', 'H', 'E', 'E', 'R', 'E', 'L']);
});

test('touch drag moves a placed board tile to another square', () => {
  const dom = new JSDOM(
    '<!doctype html><div id="wrap"><button class="board-cell is-occupied" ' +
    'data-drag-zone="board" data-drag-row="9" data-drag-col="2"></button>' +
    '<button class="board-cell is-empty" data-row="8" data-col="2"></button></div>'
  );
  const document = dom.window.document;
  const wrap = document.getElementById('wrap');
  const source = wrap.children[0];
  const target = wrap.children[1];
  source.getBoundingClientRect = () => ({
    left: 0, top: 0, right: 28, bottom: 28, width: 28, height: 28
  });
  document.elementFromPoint = () => target;
  const previousWindow = global.window;
  const previousDocument = global.document;
  global.window = dom.window;
  global.document = document;
  try {
    const { app, board } = makeBoard();
    app.els = { boardWrap: wrap, board: wrap, stage3: { hidden: false } };
    app.boardView.initialized = true;
    app.game.stages['3'].placements = [{ row: 9, col: 2, letter: 'H' }];
    board.onBoardPointerDown({
      button: 0,
      pointerId: 1,
      pointerType: 'touch',
      clientX: 10,
      clientY: 10,
      target: source
    });
    board.onPointerMove({
      pointerId: 1,
      clientX: 30,
      clientY: 30,
      preventDefault() {}
    });
    assert.ok(app.drag);
    board.onPointerUp({ pointerId: 1 });
    assert.deepStrictEqual(app.game.stages['3'].placements, [
      { row: 8, col: 2, letter: 'H' }
    ]);
  } finally {
    global.window = previousWindow;
    global.document = previousDocument;
    dom.window.close();
  }
});

test('applyDragDrop rejects invalid or no-op drops', () => {
  const { app, board } = makeBoard();
  assert.equal(board.applyDragDrop({
    meta: { zone: 'rack', index: 0 },
    target: { kind: 'board', row: 7, col: 3, valid: false }
  }), false);
  assert.equal(board.applyDragDrop({
    meta: { zone: 'rack', index: 0 },
    target: { kind: 'list', zone: 'rack', index: 0 }
  }), false);
  assert.equal(board.applyDragDrop({
    meta: { zone: 'board', row: 1, col: 1 },
    target: { kind: 'list', zone: 'rack', index: 0 }
  }), false);
  assert.deepStrictEqual(app.game.stages['3'].rack, ['E', 'W', 'E', 'R', 'H', 'E', 'L']);
});

test('board viewport layouts and zooms within its limits', () => {
  const dom = new JSDOM('<!doctype html><div id="wrap"><div id="board"></div></div>');
  const window = dom.window;
  const document = window.document;
  const wrap = document.getElementById('wrap');
  const boardEl = document.getElementById('board');
  const cell = document.createElement('div');
  cell.className = 'board-cell';
  Object.defineProperty(cell, 'offsetWidth', { value: 28, configurable: true });
  boardEl.appendChild(cell);
  Object.defineProperty(boardEl, 'offsetWidth', { value: 458, configurable: true });
  Object.defineProperty(boardEl, 'offsetHeight', { value: 458, configurable: true });
  Object.defineProperty(wrap, 'clientWidth', { value: 620, configurable: true });
  Object.defineProperty(wrap.parentElement, 'clientWidth', { value: 420, configurable: true });
  wrap.getBoundingClientRect = () => ({ left: 0, top: 0, width: 420, height: 420 });
  window.getComputedStyle = (el) => {
    if (el === boardEl) {
      return {
        columnGap: '2px', gap: '2px', borderLeftWidth: '0px', borderTopWidth: '0px',
        paddingLeft: '4px', paddingTop: '4px',
        getPropertyValue(name) { return name === '--cell' ? '28px' : ''; }
      };
    }
    return {
      paddingLeft: '0px', paddingRight: '0px', columnGap: '', gap: '',
      getPropertyValue() { return ''; }
    };
  };
  const previousWindow = global.window;
  const previousDocument = global.document;
  global.window = window;
  global.document = document;
  try {
    const { app, board } = makeBoard({
      els: {
        stage3: { hidden: false },
        boardWrap: wrap,
        board: boardEl
      }
    });
    board.layoutBoardView(true);
    assert.ok(app.boardView.initialized);
    assert.ok(app.boardView.zoom > 1 && app.boardView.zoom <= 3);
    const initialZoom = app.boardView.zoom;
    board.zoomBoardCenter(1.25);
    assert.ok(app.boardView.zoom > initialZoom);
    board.panBoardBy(-10000, -10000);
    assert.ok(app.boardView.x <= 0 && app.boardView.y <= 0);
    board.layoutBoardView(true);
    assert.equal(app.boardView.zoom, initialZoom);
  } finally {
    global.window = previousWindow;
    global.document = previousDocument;
    dom.window.close();
  }
});

(async () => {
  let passed = 0;
  for (const t of tests) {
    try {
      t.fn();
      passed++;
      console.log('PASS ' + t.name);
    } catch (err) {
      console.error('FAIL ' + t.name);
      console.error(err && err.stack ? err.stack : err);
      process.exitCode = 1;
    }
  }
  if (!process.exitCode) console.log('board: ' + passed + ' tests passed.');
})();
