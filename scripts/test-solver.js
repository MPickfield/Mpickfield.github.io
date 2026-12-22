#!/usr/bin/env node
'use strict';

const assert = require('assert');
const { buildDictionary } = require('./lib/dictionary');
const { solveBoard } = require('./lib/scrabble-solver');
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

function makeDict(words) {
  return buildDictionary(words);
}

function assertSolverConsistent(board, rack, dictionary, result) {
  assert.strictEqual(Array.isArray(result.bestPlays), true);
  for (const play of result.bestPlays) {
    const validated = rules.validatePlay(board, play.placements, rack, dictionary.wordSet);
    assert.strictEqual(validated.ok, true, 'best play must validate: ' + JSON.stringify(validated));
    assert.strictEqual(validated.baseScore, play.baseScore);
    assert.strictEqual(validated.bingo, play.bingo);
    assert.strictEqual(rules.targetScore(validated), play.target);
    assert.strictEqual(play.target, result.target);
  }
}

check('seed extension play scores correctly and canonical tie ordering', () => {
  const board = { '4,6': 'C', '4,7': 'A', '4,8': 'T' };
  const rack = ['S', 'E', 'E', 'E', 'E', 'E', 'E'];
  const dictionary = makeDict(['CAT', 'CATS', 'SCAT']);
  const result = solveBoard(board, rack, dictionary);
  assert.strictEqual(result.target, 1);
  assert.strictEqual(result.bestPlays.length, 2);
  // Canonical order: word lexicographic (CATS before SCAT).
  assert.strictEqual(result.bestPlays[0].word, 'CATS');
  assert.deepStrictEqual(result.bestPlays[0].placements, [{ row: 4, col: 9, letter: 'S' }]);
  assert.strictEqual(result.bestPlays[0].baseScore, 1);
  assert.strictEqual(result.bestPlays[0].direction, 'across');
  assert.strictEqual(result.bestPlays[0].row, 4);
  assert.strictEqual(result.bestPlays[0].col, 6);
  assert.strictEqual(result.bestPlays[1].word, 'SCAT');
  assert.deepStrictEqual(result.bestPlays[1].placements, [{ row: 4, col: 5, letter: 'S' }]);
  assertSolverConsistent(board, rack, dictionary, result);

  const again = solveBoard(board, rack, dictionary);
  assert.deepStrictEqual(again, result);
});

check('cross-word play through a seed tile', () => {
  const board = { '5,7': 'C', '6,7': 'A', '7,7': 'T' };
  const rack = ['S', 'E', 'E', 'E', 'E', 'E', 'E'];
  const dictionary = makeDict(['CAT', 'SC']);
  const result = solveBoard(board, rack, dictionary);
  assert.strictEqual(result.target, 1);
  assert.strictEqual(result.bestPlays.length, 1);
  const play = result.bestPlays[0];
  assert.deepStrictEqual(play.placements, [{ row: 5, col: 6, letter: 'S' }]);
  assert.strictEqual(play.word, 'SC');
  assert.strictEqual(play.direction, 'across');
  assert.strictEqual(play.row, 5);
  assert.strictEqual(play.col, 6);
  assert.strictEqual(play.baseScore, 1);
  assertSolverConsistent(board, rack, dictionary, result);
});

check('premium word square applies to a new tile', () => {
  const board = { '7,8': 'C', '7,9': 'A', '7,10': 'T' };
  const rack = ['S', 'E', 'E', 'E', 'E', 'E', 'E'];
  const dictionary = makeDict(['CAT', 'SCAT']);
  const result = solveBoard(board, rack, dictionary);
  assert.strictEqual(result.target, 2);
  assert.strictEqual(result.bestPlays.length, 1);
  const play = result.bestPlays[0];
  assert.deepStrictEqual(play.placements, [{ row: 7, col: 7, letter: 'S' }]);
  assert.strictEqual(play.word, 'SCAT');
  assert.strictEqual(play.baseScore, 2); // S1 doubled by centre '*' double-word
  assertSolverConsistent(board, rack, dictionary, result);
});

check('premium letter square applies to a new tile', () => {
  const board = { '7,4': 'C', '7,5': 'A', '7,6': 'T' };
  const rack = ['S', 'E', 'E', 'E', 'E', 'E', 'E'];
  const dictionary = makeDict(['CAT', 'SCAT']);
  const result = solveBoard(board, rack, dictionary);
  assert.strictEqual(result.target, 2);
  assert.strictEqual(result.bestPlays.length, 1);
  const play = result.bestPlays[0];
  assert.deepStrictEqual(play.placements, [{ row: 7, col: 3, letter: 'S' }]);
  assert.strictEqual(play.word, 'SCAT');
  assert.strictEqual(play.baseScore, 2); // S1 doubled by 'd' double-letter
  assertSolverConsistent(board, rack, dictionary, result);
});

check('existing seed tile on a premium square does not trigger it', () => {
  const board = { '7,5': 'C', '7,6': 'A', '7,7': 'T' };
  const rack = ['S', 'E', 'E', 'E', 'E', 'E', 'E'];
  const dictionary = makeDict(['CAT', 'CATS']);
  const result = solveBoard(board, rack, dictionary);
  assert.strictEqual(result.target, 1);
  assert.strictEqual(result.bestPlays.length, 1);
  const play = result.bestPlays[0];
  assert.deepStrictEqual(play.placements, [{ row: 7, col: 8, letter: 'S' }]);
  assert.strictEqual(play.word, 'CATS');
  assert.strictEqual(play.baseScore, 1); // existing T on centre '*' is 0 and no x2
  assertSolverConsistent(board, rack, dictionary, result);
});

check('7-tile bingo target includes +50', () => {
  const board = { '6,7': 'A' };
  const rack = ['S', 'C', 'A', 'R', 'L', 'E', 'T'];
  const dictionary = makeDict(['SCARLET', 'AR']);
  const result = solveBoard(board, rack, dictionary);
  assert.strictEqual(result.target, 70); // base 20 + bingo 50
  assert.strictEqual(result.bestPlays.length, 1);
  const play = result.bestPlays[0];
  assert.strictEqual(play.word, 'SCARLET');
  assert.strictEqual(play.baseScore, 20);
  assert.strictEqual(play.bingo, true);
  assert.strictEqual(play.placements.length, 7);
  assert.strictEqual(play.direction, 'across');
  assert.deepStrictEqual(play.placements.map((p) => p.letter).join(''), 'SCARLET');
  assertSolverConsistent(board, rack, dictionary, result);
});

check('invalid perpendicular word is rejected by the solver', () => {
  const board = { '5,7': 'C', '6,7': 'O', '7,7': 'T' };
  const rack = ['X', 'A', 'Z', 'Z', 'Z', 'Z', 'Z'];
  const dictionary = makeDict(['COT', 'XA']);
  const result = solveBoard(board, rack, dictionary);
  // XA across would be valid horizontally, but X would make XCOT vertically.
  assert.strictEqual(result.target, 0);
  assert.strictEqual(result.bestPlays.length, 0);
});

check('canonical ordering: across before down on a tie', () => {
  const board = { '7,7': 'A' };
  const rack = ['T', 'E', 'E', 'E', 'E', 'E', 'E'];
  const dictionary = makeDict(['TA']);
  const result = solveBoard(board, rack, dictionary);
  assert.strictEqual(result.target, 1);
  assert.strictEqual(result.bestPlays.length, 2);
  assert.strictEqual(result.bestPlays[0].word, 'TA');
  assert.strictEqual(result.bestPlays[0].direction, 'across');
  assert.deepStrictEqual(result.bestPlays[0].placements, [{ row: 7, col: 6, letter: 'T' }]);
  assert.strictEqual(result.bestPlays[1].direction, 'down');
  assert.deepStrictEqual(result.bestPlays[1].placements, [{ row: 6, col: 7, letter: 'T' }]);
  assertSolverConsistent(board, rack, dictionary, result);
  assert.deepStrictEqual(solveBoard(board, rack, dictionary), result);
});

if (process.exitCode) {
  console.error('Some solver tests failed.');
} else {
  console.log('test-solver: ' + passed + ' checks passed.');
}
