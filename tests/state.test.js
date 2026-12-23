'use strict';

const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const rules = require('../assets/js/scrabble-rules.js');
const state = require('../assets/js/scrabble-dojo-state.js');

const ROOT = path.resolve(__dirname, '..');
const puzzles = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/daily-puzzles.json'), 'utf8'));
const words = fs.readFileSync(path.join(ROOT, 'assets/data/dictionary.txt'), 'utf8')
  .split(/\r?\n/)
  .map((word) => word.trim().toUpperCase())
  .filter(Boolean);
const twoLetterWords = words.filter((word) => word.length === 2);
const day = puzzles.days['2026-12-21'];
const puzzle = state.normalizePuzzle(day, rules);
const derived = state.computeDerived(puzzle, words, twoLetterWords, rules);

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('normalizePuzzle validates and deduplicates fixture data', () => {
  assert.equal(puzzle.tray, 'EWERHEL');
  assert.deepStrictEqual(puzzle.stage3.hints, [
    { row: 9, col: 2, letter: 'H' },
    { row: 10, col: 2, letter: 'E' }
  ]);
  assert.deepStrictEqual(puzzle.stage3.bestWords, ['HEWER']);
  assert.equal(state.normalizePuzzle({ tray: 'ABC' }, rules), null);
  assert.equal(state.normalizePuzzle({ tray: 'ABCDEFG', stage3: { hints: [] } }, rules).tray, 'ABCDEFG');
});

test('computeDerived produces Stage 1/2/3 fixtures', () => {
  assert.deepStrictEqual(derived.stage1Target, ['EH', 'EL', 'ER', 'EW', 'HE', 'RE', 'WE']);
  assert.equal(derived.stage1MaxScore, 26);
  assert.deepStrictEqual(derived.stage2BestWords, ['WHEELER']);
  assert.equal(derived.stage2BestScore, 13);
  assert.equal(derived.stage2BestLength, 7);
  assert.equal(derived.stage3SeedBoard['7,3'], 'V');
  assert.equal(derived.stage3SeedBoard['10,3'], 'R');
});

test('createNewGame creates independent Stage state', () => {
  const game = state.createNewGame('2026-12-21', derived);
  assert.equal(game.version, 2);
  assert.equal(game.stage, 1);
  assert.deepStrictEqual(game.scores, { '1': 0, '2': 0, '3': 0 });
  assert.deepStrictEqual(game.stages['1'].hand, ['E', 'W', 'E', 'R', 'H', 'E', 'L']);
  assert.deepStrictEqual(game.stages['2'].hand, game.stages['1'].hand);
  assert.deepStrictEqual(game.stages['3'].rack, game.stages['1'].hand);
  assert.equal(game.stages['3'].hintsShown, 0);
  assert.notStrictEqual(game.stages['1'].hand, game.stages['2'].hand);
});

test('stage1Breakdown floors halved values and ignores halved words not found', () => {
  const bd = state.stage1Breakdown({
    found: ['EH', 'ER', 'WE'],
    halvedWords: ['ER', 'ZZ']
  }, rules);
  assert.equal(bd.score, 5 + 5 + Math.floor(2 / 2));
  assert.equal(bd.fullCount, 2);
  assert.equal(bd.halvedCount, 1);
});

test('Stage 3 best round picks highest score and later round on ties', () => {
  const best = state.stage3BestRound({
    rounds: [
      { round: 1, score: 10 },
      { round: 2, score: 20 },
      { round: 3, score: 20 }
    ]
  });
  assert.equal(best.round, 3);
  assert.equal(state.stage3CurrentScore({ rounds: [{ round: 1, score: 8 }] }), 8);
  assert.equal(state.stage3CurrentScore({ rounds: [] }), 0);
  assert.equal(
    state.stage3BestRound({ rounds: [{ round: 1, score: 0, forfeited: true }] }),
    null
  );
});

test('bestPossibleScore combines Stage 1, Stage 2 bonus, and Stage 3 target', () => {
  assert.equal(state.bestPossibleScore(puzzle, derived, rules), 91);
});

test('stage3RecordIsBest includes bingo and compares to target', () => {
  assert.equal(state.stage3RecordIsBest({ baseScore: 27, bingo: false }, puzzle), true);
  assert.equal(state.stage3RecordIsBest({ baseScore: 20, bingo: false }, puzzle), false);
  assert.equal(state.stage3RecordIsBest({ baseScore: 0, bingo: true }, { stage3: { target: 50 } }), true);
});

test('summaryDetails reports best words only when the player missed them', () => {
  const game = state.createNewGame('2026-12-21', derived);
  game.stages['2'].locked = {
    word: 'HEELER',
    bestWords: ['WHEELER'],
    bonus: 0,
    base: 9,
    score: 9
  };
  game.stages['3'].rounds = [{
    round: 1,
    word: 'HI',
    words: ['HI'],
    score: 4
  }];
  const details = state.summaryDetails(game, puzzle, rules);
  assert.equal(details['2'], 'Best was WHEELER (38 pts)');
  assert.deepStrictEqual(details['3'], [
    'HI for 4 pts',
    'Best was HEWER (27 pts)'
  ]);

  game.stages['2'].locked.word = 'WHEELER';
  game.stages['3'].rounds[0].score = 27;
  const bestDetails = state.summaryDetails(game, puzzle, rules);
  assert.equal(bestDetails['2'], '');
  assert.deepStrictEqual(bestDetails['3'], ['HI for 27 pts']);
});

test('normalizeSavedGame repairs Stage 3 rack and rounds', () => {
  const saved = {
    stage: 3,
    status: 'active',
    stages: {
      '1': { hand: ['X'], found: ['EH', 'EH', 'ZZ'], halvedWords: ['EH', 'ZZ'] },
      '2': { hand: ['X'], staged: { word: 'WHEELER' }, locked: { word: 'WHEELER' } },
      '3': {
        round: 2,
        rack: ['X'],
        placements: [
          { row: 9, col: 2, letter: 'H' },
          { row: 9, col: 2, letter: 'E' },
          { row: 7, col: 3, letter: 'A' },
          { row: 0, col: 0, letter: 'E' }
        ],
        rounds: [
          { round: 1, word: 'HI', words: ['HI'], baseScore: 4, bingo: false, placements: [] },
          { round: 3, word: 'HEWER', words: ['HEWER'], baseScore: 27, bingo: false, placements: [] }
        ],
        endedBy: 'locked'
      }
    }
  };
  const game = state.normalizeSavedGame(saved, {
    date: '2026-12-21',
    derived,
    dict: new Set(words),
    rules
  });
  assert.deepStrictEqual(game.stages['1'].found, ['EH']);
  assert.deepStrictEqual(game.stages['1'].halvedWords, ['EH']);
  assert.deepStrictEqual(game.stages['3'].placements, [
    { row: 9, col: 2, letter: 'H' },
    { row: 0, col: 0, letter: 'E' }
  ]);
  assert.deepStrictEqual(game.stages['3'].rack, ['W', 'E', 'R', 'E', 'L']);
  assert.equal(game.stages['3'].rounds.length, 1);
  assert.equal(game.stages['3'].rounds[0].score, 4);
  assert.equal(game.stages['3'].endedBy, null);
  assert.equal(game.stage, 3);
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
  if (!process.exitCode) console.log('state: ' + passed + ' tests passed.');
})();
