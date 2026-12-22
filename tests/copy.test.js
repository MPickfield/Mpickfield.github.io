'use strict';

const assert = require('assert').strict;
const copy = require('../assets/js/scrabble-dojo-copy.js');
const rules = require('../assets/js/scrabble-rules.js');
const state = require('../assets/js/scrabble-dojo-state.js');
const subtitles = require('../assets/data/stage1-subtitles.json');
const day = require('../assets/data/daily-puzzles.json').days['2026-12-21'];

const puzzle = state.normalizePuzzle(day, rules);
const derived = state.computeDerived(puzzle, [], ['EH', 'EL', 'ER', 'EW', 'HE', 'RE', 'WE'], rules);
const context = {
  date: '2026-12-21',
  subtitles,
  derived
};

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('perfect Stage 1 pools only use rating-5 phrases', () => {
  const s1 = {
    endedBy: 'foundAll',
    found: ['EH', 'EL', 'ER', 'EW', 'HE', 'RE', 'WE'],
    mistakes: []
  };
  const pool = copy.stage1PhrasePool(s1, true, 5, subtitles, derived);
  assert.ok(pool.length > 0);
  assert.ok(pool.every((candidate) => candidate.rating === 5));
});

test('non-perfect Stage 1 pools never use rating-5 phrases', () => {
  const s1 = {
    endedBy: 'conceded',
    found: ['EH'],
    mistakes: []
  };
  for (const rating of [1, 2, 3, 4]) {
    const pool = copy.stage1PhrasePool(s1, false, rating, subtitles, derived);
    assert.ok(pool.length > 0, 'pool for rating ' + rating);
    assert.ok(pool.every((candidate) => candidate.rating !== 5));
  }
});

test('stage1ResultTitle is deterministic for the same game state', () => {
  const s1 = {
    endedBy: 'conceded',
    found: ['EH'],
    halvedWords: [],
    mistakes: ['ZZ']
  };
  const bd = state.stage1Breakdown(s1, rules);
  const first = copy.stage1ResultTitle(s1, bd, context);
  const second = copy.stage1ResultTitle(s1, bd, context);
  assert.equal(first, second);
  assert.equal(typeof first, 'string');
  assert.ok(first.length > 0);
});

test('fallback title follows score bands when no phrase data exists', () => {
  const empty = { words: {} };
  const s1 = { endedBy: 'conceded', found: [], halvedWords: [], mistakes: [] };
  const bd = state.stage1Breakdown(s1, rules);
  assert.equal(
    copy.stage1ResultTitle(s1, bd, { date: '2026-12-21', subtitles: empty, derived }),
    'Maybe next time'
  );
  assert.equal(copy.formatHalfPoints(5), '2.5 pts');
  assert.equal(copy.formatHalfPoints(6), '3 pts');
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
  if (!process.exitCode) console.log('copy: ' + passed + ' tests passed.');
})();
