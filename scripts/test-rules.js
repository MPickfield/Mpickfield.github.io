#!/usr/bin/env node
'use strict';

const assert = require('assert');
const rules = require('../assets/js/scrabble-rules.js');

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error('FAIL: ' + name);
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  }
}

// Small test lexicon: only the words needed by the fixtures below.
const TEST_DICT = new Set([
  'CAT', 'CATS', 'SCAT', 'SCARLET', 'AR', 'SA', 'TA', 'AT', 'HA', 'ER',
  'XYLENE'
]);

check('wordScore sums face values', () => {
  assert.strictEqual(rules.wordScore('CAT'), 5);
  assert.strictEqual(rules.wordScore('QUARTZ'), 24);
});

check('stage1Score sums full values and floors halved values', () => {
  assert.strictEqual(rules.stage1Score([], []), 0);
  assert.strictEqual(rules.stage1Score([4, 5], [3, 2]), 9 + Math.floor(5 / 2));
  assert.strictEqual(rules.stage1Score([1, 2, 3], []), 6);
  assert.strictEqual(rules.stage1Score([], [5]), 2);
  assert.strictEqual(rules.stage1Score([2], [1]), 2);
  assert.strictEqual(rules.stage1Score([10], [7, 1]), 10 + Math.floor(8 / 2));
});

check('stage2 bonuses: all tiers and precedence', () => {
  assert.deepStrictEqual(rules.stage2Bonus('CAT', ['CAT', 'ACT']), { type: 'best-word', points: 25 });
  assert.deepStrictEqual(rules.stage2Bonus('JAB', ['JAB', 'QUA']), { type: 'best-word', points: 25 });
  assert.deepStrictEqual(rules.stage2Bonus('CAT', ['QUA', 'JAB']), { type: 'best-length', points: 15 });
  assert.deepStrictEqual(rules.stage2Bonus('XYZ', ['QUARTZ']), { type: 'all-consonants', points: 10 });
  assert.deepStrictEqual(rules.stage2Bonus('Y', ['QUARTZ']), { type: 'all-consonants', points: 10 });
  assert.deepStrictEqual(rules.stage2Bonus('AEIOU', ['QUARTZ']), { type: 'all-vowels', points: 5 });
  assert.deepStrictEqual(rules.stage2Bonus('CAT', ['QUARTZ']), { type: 'none', points: 0 });
  // Precedence: best-word beats all-consonants.
  assert.deepStrictEqual(rules.stage2Bonus('XYZ', ['XYZ']), { type: 'best-word', points: 25 });
  // Precedence: best-length beats all-consonants.
  assert.deepStrictEqual(rules.stage2Bonus('BCDFGH', ['QUARTZ']), { type: 'best-length', points: 15 });
});

check('roundScore and targetScore add bingo without multipliers', () => {
  assert.strictEqual(rules.roundScore(20, true), 70);
  assert.strictEqual(rules.roundScore(20, false), 20);
  assert.strictEqual(rules.targetScore({ baseScore: 20, bingo: true }), 70);
  assert.strictEqual(rules.targetScore({ baseScore: 20, bingo: false }), 20);
});

check('mainPlayWord selects the main word from placements', () => {
  assert.strictEqual(
    rules.mainPlayWord(
      { '7,4': 'A' },
      [{ row: 7, col: 3, letter: 'C' }, { row: 7, col: 5, letter: 'T' }],
      ['CAT']
    ),
    'CAT'
  );
  assert.strictEqual(
    rules.mainPlayWord(
      { '6,7': 'A' },
      [{ row: 7, col: 7, letter: 'R' }],
      ['AR']
    ),
    'AR'
  );
});

const RACK7 = ['C', 'A', 'T', 'S', 'R', 'L', 'E'];

check('validatePlay: existing tile on premium scores 0 and triggers no premium', () => {
  const res = rules.validatePlay(
    { '7,3': 'A' },
    [{ row: 7, col: 2, letter: 'C' }, { row: 7, col: 4, letter: 'T' }],
    RACK7,
    TEST_DICT
  );
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.baseScore, 4); // C(3) + T(1); existing A on 'd' is 0
  assert.strictEqual(res.bingo, false);
  assert.deepStrictEqual(res.words, ['CAT']);
});

check('validatePlay: new tile on double-letter premium', () => {
  const board = { '7,4': 'A' };
  const res = rules.validatePlay(
    board,
    [{ row: 7, col: 3, letter: 'C' }, { row: 7, col: 5, letter: 'T' }],
    RACK7,
    TEST_DICT
  );
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.baseScore, 7); // C3 on 'd' doubled to 6 + T1; existing A is 0
  assert.deepStrictEqual(res.words, ['CAT']);
});

check('validatePlay: new tile on centre double-word premium', () => {
  const res = rules.validatePlay(
    { '7,6': 'A' },
    [{ row: 7, col: 5, letter: 'C' }, { row: 7, col: 7, letter: 'T' }],
    RACK7,
    TEST_DICT
  );
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.baseScore, 8); // (C3 + T1) * 2
});

check('validatePlay: cross-word scoring through existing tiles', () => {
  const res = rules.validatePlay(
    { '5,7': 'C', '6,7': 'A', '7,7': 'T' },
    [{ row: 4, col: 7, letter: 'S' }, { row: 4, col: 8, letter: 'A' }],
    RACK7,
    TEST_DICT
  );
  assert.strictEqual(res.ok, true);
  assert.deepStrictEqual(res.words, ['SA', 'SCAT']);
  // Main SA = S1 + A1 = 2; cross SCAT = new S1 only = 1.
  assert.strictEqual(res.baseScore, 3);
});

check('validatePlay: invalid cross-word is rejected', () => {
  const res = rules.validatePlay(
    { '5,7': 'C', '6,7': 'A', '7,7': 'T' },
    [{ row: 4, col: 7, letter: 'Z' }],
    ['Z', 'C', 'A', 'T', 'R', 'L', 'E'],
    TEST_DICT
  );
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.reason, 'invalid-word:ZCAT');
});

check('validatePlay: 7-tile bingo and +50 target (not multiplied)', () => {
  const rack = ['S', 'C', 'A', 'R', 'L', 'E', 'T'];
  const placements = [
    { row: 7, col: 4, letter: 'S' },
    { row: 7, col: 5, letter: 'C' },
    { row: 7, col: 6, letter: 'A' },
    { row: 7, col: 7, letter: 'R' },
    { row: 7, col: 8, letter: 'L' },
    { row: 7, col: 9, letter: 'E' },
    { row: 7, col: 10, letter: 'T' }
  ];
  const res = rules.validatePlay({ '6,7': 'A' }, placements, rack, TEST_DICT);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.bingo, true);
  // SCARLET = 9 * 2 (centre) = 18; cross AR = R1 * 2 = 2.
  assert.strictEqual(res.baseScore, 20);
  assert.deepStrictEqual(res.words, ['SCARLET', 'AR']);
  assert.strictEqual(rules.targetScore(res), 70);
  assert.strictEqual(rules.roundScore(res.baseScore, res.bingo), 70);
});

check('validatePlay: rejects not-a-line', () => {
  const res = rules.validatePlay(
    { '7,7': 'A' },
    [{ row: 7, col: 6, letter: 'C' }, { row: 8, col: 8, letter: 'T' }],
    RACK7,
    TEST_DICT
  );
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.reason, 'not-a-line');
});

check('validatePlay: rejects disjoint placements with a gap', () => {
  const res = rules.validatePlay(
    { '8,3': 'A', '10,3': 'R' },
    [{ row: 8, col: 2, letter: 'H' }, { row: 10, col: 2, letter: 'E' }],
    ['H', 'E', 'C', 'A', 'T', 'S', 'R'],
    TEST_DICT
  );
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.reason, 'not-continuous');
});

check('validatePlay: rejects disconnected play', () => {
  const res = rules.validatePlay(
    { '7,7': 'A' },
    [{ row: 7, col: 4, letter: 'C' }, { row: 7, col: 5, letter: 'T' }],
    RACK7,
    TEST_DICT
  );
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.reason, 'disconnected');
});

check('validatePlay: rejects rack shortages', () => {
  const res = rules.validatePlay(
    { '7,7': 'A' },
    [{ row: 7, col: 6, letter: 'C' }, { row: 7, col: 8, letter: 'T' }],
    ['C', 'A', 'A', 'E', 'I', 'O', 'U'],
    TEST_DICT
  );
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.reason, 'not-in-rack');
});

check('validatePlay: rejects out-of-bounds, occupied and empty plays', () => {
  assert.strictEqual(
    rules.validatePlay({ '7,7': 'A' }, [{ row: -1, col: 0, letter: 'C' }], RACK7, TEST_DICT).reason,
    'out-of-bounds'
  );
  assert.strictEqual(
    rules.validatePlay({ '7,7': 'A' }, [{ row: 7, col: 7, letter: 'C' }], RACK7, TEST_DICT).reason,
    'occupied'
  );
  assert.strictEqual(
    rules.validatePlay({ '7,7': 'A' }, [], RACK7, TEST_DICT).reason,
    'no-placements'
  );
});

check('validatePlay: setDictionary configures the lexicon for 3-arg calls', () => {
  rules.setDictionary(TEST_DICT);
  const res = rules.validatePlay(
    { '7,3': 'A' },
    [{ row: 7, col: 2, letter: 'C' }, { row: 7, col: 4, letter: 'T' }],
    RACK7
  );
  rules.setDictionary(null);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.baseScore, 4);
});

if (process.exitCode) {
  console.error('Some rules tests failed.');
} else {
  console.log('test-rules: ' + passed + ' checks passed.');
}
