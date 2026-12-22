#!/usr/bin/env node
/*
 * Deterministically precomputes the daily Scrabble Dojo schedule.
 *
 * Usage:
 *   node scripts/build-daily-puzzles.js [--start=YYYY-MM-DD] [--years=3] [--out=path]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const rules = require('../assets/js/scrabble-rules.js');
const { loadDictionary, anagramKey, formableWords } = require('./lib/dictionary');
const { makeSeededRng, shuffle } = require('./lib/rng');
const { solveBoard } = require('./lib/scrabble-solver');

const OUT_PATH = path.join(__dirname, '..', 'assets', 'data', 'daily-puzzles.json');

// Tunable generator configuration.
const BINGO_DAY_RATE = 0.70;          // probability we try to force a 7-letter word
const MIN_TWO_LETTER_WORDS = 3;       // Stage 1 must have a playable target
const MIN_STAGE3_TILES = 3;           // quality filter: optimal play uses >=3 rack tiles
const MIN_STAGE3_TARGET = 25;         // quality filter: includes bingo if earned
const BINGO_SHARE_MIN = 0.60;
const BINGO_SHARE_MAX = 0.80;
const DEFAULT_YEARS = 3;

let BASE_BAG = null;
function getBaseBag() {
  if (BASE_BAG) return BASE_BAG;
  BASE_BAG = [];
  Object.keys(rules.TILE_DIST).forEach((letter) => {
    const count = rules.TILE_DIST[letter][0];
    for (let i = 0; i < count; i++) BASE_BAG.push(letter);
  });
  return BASE_BAG;
}

function parseDate(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (!m) throw new Error('Invalid date (expected YYYY-MM-DD): ' + str);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d
  ) {
    throw new Error('Invalid calendar date: ' + str);
  }
  return ms;
}

function formatDate(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function localToday() {
  const d = new Date();
  const m = ('0' + (d.getMonth() + 1)).slice(-2);
  const day = ('0' + d.getDate()).slice(-2);
  return d.getFullYear() + '-' + m + '-' + day;
}

function addDays(dateStr, days) {
  return formatDate(parseDate(dateStr) + days * 86400000);
}

function endDateFor(startDate, years) {
  const startMs = parseDate(startDate);
  const start = new Date(startMs);
  const endExclusiveMs = Date.UTC(
    start.getUTCFullYear() + years,
    start.getUTCMonth(),
    start.getUTCDate()
  );
  return formatDate(endExclusiveMs - 86400000);
}

function dateList(startDate, endDate) {
  const dates = [];
  let cur = parseDate(startDate);
  const end = parseDate(endDate);
  while (cur <= end) {
    dates.push(formatDate(cur));
    cur += 86400000;
  }
  return dates;
}

function seedBoardMap(seed) {
  const board = {};
  for (let i = 0; i < seed.word.length; i++) {
    const r = seed.dir === 'across' ? seed.row : seed.row + i;
    const c = seed.dir === 'across' ? seed.col + i : seed.col;
    board[r + ',' + c] = seed.word.charAt(i);
  }
  return board;
}

function seedCells(seed) {
  const set = new Set();
  for (let i = 0; i < seed.word.length; i++) {
    const r = seed.dir === 'across' ? seed.row : seed.row + i;
    const c = seed.dir === 'across' ? seed.col + i : seed.col;
    set.add(r + ',' + c);
  }
  return set;
}

function extractHints(seed, placements) {
  const cells = seedCells(seed);
  const touching = placements.filter((p) => {
    const neighbors = [
      [p.row - 1, p.col],
      [p.row + 1, p.col],
      [p.row, p.col - 1],
      [p.row, p.col + 1]
    ];
    return neighbors.some((n) => cells.has(n[0] + ',' + n[1]));
  });
  touching.sort((a, b) => a.row - b.row || a.col - b.col);
  return touching.slice(0, 2).map((p) => ({ row: p.row, col: p.col, letter: p.letter }));
}

// If a tray cannot produce a quality Stage 3 seed after this many tries, it
// is replaced with the next deterministic tray (a low-value tray such as
// EOATOEE can make MIN_STAGE3_TARGET unreachable).
const MAX_STAGE3_ATTEMPTS_PER_TRAY = 50;

function getValidBingoWords(dictionary) {
  if (dictionary._validBingoWords) return dictionary._validBingoWords;
  dictionary._validBingoWords = dictionary.byLength[7].filter((word) => {
    const counts = {};
    for (let i = 0; i < word.length; i++) {
      const ch = word.charAt(i);
      counts[ch] = (counts[ch] || 0) + 1;
      if (counts[ch] > rules.TILE_DIST[ch][0]) return false;
    }
    return true;
  });
  return dictionary._validBingoWords;
}

function trayAttempt(date, dictionary, attempt) {
  const rng = makeSeededRng(date + ':tray:' + attempt);
  const wantBingo = rng() < BINGO_DAY_RATE;
  let letters;
  if (wantBingo) {
    const words = getValidBingoWords(dictionary);
    const pick = words[Math.floor(rng() * words.length)];
    letters = shuffle(pick.split(''), rng);
  } else {
    const bag = shuffle(getBaseBag(), rng);
    letters = bag.slice(0, 7);
  }
  const tray = letters.join('');
  const twoLetterWords = formableWords(dictionary, tray, 2, 2);
  if (twoLetterWords.length < MIN_TWO_LETTER_WORDS) return null;
  return {
    tray: tray,
    twoLetterCount: twoLetterWords.length
  };
}

function generateTray(date, dictionary) {
  for (let attempt = 0; attempt < 10001; attempt++) {
    const result = trayAttempt(date, dictionary, attempt);
    if (result) return { ...result, attempts: attempt + 1 };
  }
  throw new Error('Tray generation failed for ' + date);
}

function stage3Attempt(date, tray, dictionary, attempt) {
  const rng = makeSeededRng(date + ':stage3:' + attempt);
  const len = rng() < 0.5 ? 4 : 5;
  const bucket = dictionary.byLength[len];
  const word = bucket[Math.floor(rng() * bucket.length)];
  const dir = rng() < 0.5 ? 'across' : 'down';
  let row;
  let col;
  if (dir === 'across') {
    row = Math.floor(rng() * 15);
    col = Math.floor(rng() * (15 - len + 1));
  } else {
    row = Math.floor(rng() * (15 - len + 1));
    col = Math.floor(rng() * 15);
  }
  const seed = { word: word, row: row, col: col, dir: dir };
  const board = seedBoardMap(seed);
  const result = solveBoard(board, tray.split(''), dictionary);
  if (!result.bestPlays.length) return null;
  const best = result.bestPlays[0];
  if (best.placements.length < MIN_STAGE3_TILES) return null;
  if (result.target < MIN_STAGE3_TARGET) return null;
  const hints = extractHints(seed, best.placements);
  const bestWords = Array.from(new Set(result.bestPlays.map((play) => play.word))).sort();
  return {
    stage3: {
      seed: seed,
      target: result.target,
      hints: hints,
      bestWords: bestWords
    },
    tiles: best.placements.length
  };
}

function generateStage3(date, tray, dictionary) {
  for (let attempt = 0; attempt < 10001; attempt++) {
    const result = stage3Attempt(date, tray, dictionary, attempt);
    if (result) return { ...result, attempts: attempt + 1 };
  }
  throw new Error('Stage 3 generation failed for ' + date);
}

function generateDay(date, dictionary) {
  let trayAttemptIndex = 0;
  let stage3AttemptIndex = 0;
  let trayAttempts = 0;
  let stage3Attempts = 0;
  let trayInfo = null;
  for (let discard = 0; discard < 1000; discard++) {
    while (!trayInfo) {
      const r = trayAttempt(date, dictionary, trayAttemptIndex);
      trayAttemptIndex++;
      trayAttempts++;
      if (r) trayInfo = r;
    }
    for (let i = 0; i < MAX_STAGE3_ATTEMPTS_PER_TRAY; i++) {
      const s3 = stage3Attempt(date, trayInfo.tray, dictionary, stage3AttemptIndex);
      stage3AttemptIndex++;
      stage3Attempts++;
      if (s3) {
        return {
          trayInfo: trayInfo,
          s3: s3,
          trayAttempts: trayAttempts,
          stage3Attempts: stage3Attempts
        };
      }
    }
    trayInfo = null;
  }
  throw new Error('Daily puzzle generation failed for ' + date);
}

function generatePuzzles(opts) {
  const startDate = opts.start || localToday();
  const years = opts.years === undefined ? DEFAULT_YEARS : opts.years;
  const endDate = opts.endDate || endDateFor(startDate, years);
  const dictionary = opts.dictionary || loadDictionary();
  const dates = dateList(startDate, endDate);
  const days = {};

  const stats = {
    trayAttempts: [],
    stage3Attempts: [],
    twoLetterCounts: [],
    bingoDays: 0,
    stage3Targets: [],
    stage3Tiles: {}
  };

  for (let i = 0; i < dates.length; i++) {
    const date = dates[i];
    const day = generateDay(date, dictionary);
    stats.trayAttempts.push(day.trayAttempts);
    stats.stage3Attempts.push(day.stage3Attempts);
    stats.twoLetterCounts.push(day.trayInfo.twoLetterCount);
    if (dictionary.hasAnagram(day.trayInfo.tray)) stats.bingoDays++;
    stats.stage3Targets.push(day.s3.stage3.target);
    stats.stage3Tiles[day.s3.tiles] = (stats.stage3Tiles[day.s3.tiles] || 0) + 1;

    days[date] = {
      tray: day.trayInfo.tray,
      stage3: day.s3.stage3
    };
  }

  const payload = {
    version: 1,
    startDate: startDate,
    endDate: endDate,
    days: days
  };

  return { payload: payload, stats: summarizeStats(stats, dates.length) };
}

function round(n, digits) {
  const f = Math.pow(10, digits);
  return Math.round(n * f) / f;
}

function summarizeStats(stats, dayCount) {
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  const min = (arr) => arr.reduce((m, v) => Math.min(m, v), Infinity);
  const max = (arr) => arr.reduce((m, v) => Math.max(m, v), -Infinity);
  const targetHistogram = {};
  stats.stage3Targets.forEach((t) => {
    targetHistogram[t] = (targetHistogram[t] || 0) + 1;
  });
  return {
    days: dayCount,
    bingoDays: stats.bingoDays,
    bingoShare: dayCount ? stats.bingoDays / dayCount : 0,
    twoLetterCount: {
      min: min(stats.twoLetterCounts),
      avg: round(sum(stats.twoLetterCounts) / dayCount, 2),
      max: max(stats.twoLetterCounts)
    },
    trayRetries: {
      total: sum(stats.trayAttempts) - dayCount,
      maxAttempts: max(stats.trayAttempts)
    },
    stage3Attempts: {
      total: sum(stats.stage3Attempts) - dayCount,
      maxAttempts: max(stats.stage3Attempts)
    },
    stage3Target: {
      min: min(stats.stage3Targets),
      avg: round(sum(stats.stage3Targets) / dayCount, 2),
      max: max(stats.stage3Targets),
      histogram: targetHistogram
    },
    stage3Tiles: stats.stage3Tiles
  };
}

function logStats(stats) {
  console.log('days:', stats.days);
  console.log('bingo days:', stats.bingoDays, '(' + round(stats.bingoShare * 100, 1) + '%)');
  console.log(
    'stage 1 two-letter words: min=' +
      stats.twoLetterCount.min +
      ' avg=' +
      stats.twoLetterCount.avg +
      ' max=' +
      stats.twoLetterCount.max
  );
  console.log(
    'tray retries: total=' +
      stats.trayRetries.total +
      ' max attempts=' +
      stats.trayRetries.maxAttempts
  );
  console.log(
    'stage 3 retries: total=' +
      stats.stage3Attempts.total +
      ' max attempts=' +
      stats.stage3Attempts.maxAttempts
  );
  console.log(
    'stage 3 target: min=' +
      stats.stage3Target.min +
      ' avg=' +
      stats.stage3Target.avg +
      ' max=' +
      stats.stage3Target.max
  );
  const histKeys = Object.keys(stats.stage3Target.histogram)
    .map(Number)
    .sort((a, b) => a - b);
  console.log(
    'stage 3 target histogram: ' +
      histKeys.map((k) => k + ':' + stats.stage3Target.histogram[k]).join(' ')
  );
  const tileKeys = Object.keys(stats.stage3Tiles)
    .map(Number)
    .sort((a, b) => a - b);
  console.log(
    'stage 3 tiles used: ' +
      tileKeys.map((k) => k + ':' + stats.stage3Tiles[k]).join(' ')
  );
}

function parseArgs(argv) {
  const opts = { start: null, years: DEFAULT_YEARS, out: OUT_PATH };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--start' || arg.startsWith('--start=')) {
      opts.start = arg === '--start' ? argv[++i] : arg.split('=')[1];
      if (!opts.start) throw new Error('--start requires YYYY-MM-DD');
      parseDate(opts.start);
    } else if (arg === '--years' || arg.startsWith('--years=')) {
      const val = arg === '--years' ? argv[++i] : arg.split('=')[1];
      opts.years = Number(val);
      if (!Number.isInteger(opts.years) || opts.years < 1) {
        throw new Error('--years must be a positive integer');
      }
    } else if (arg === '--out' || arg.startsWith('--out=')) {
      opts.out = arg === '--out' ? argv[++i] : arg.split('=')[1];
      if (!opts.out) throw new Error('--out requires a path');
    } else {
      throw new Error('Unknown argument: ' + arg);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Usage: node scripts/build-daily-puzzles.js [--start=YYYY-MM-DD] [--years=3] [--out=path]');
    return;
  }
  const startDate = opts.start || localToday();
  const endDate = endDateFor(startDate, opts.years);
  console.log('Generating daily puzzles: ' + startDate + ' .. ' + endDate);
  const t0 = Date.now();
  const { payload, stats } = generatePuzzles({
    start: startDate,
    years: opts.years
  });
  if (stats.days >= 30) {
    if (stats.bingoShare < BINGO_SHARE_MIN || stats.bingoShare > BINGO_SHARE_MAX) {
      throw new Error(
        'Bingo-day share ' +
          round(stats.bingoShare * 100, 1) +
          '% is outside ' +
          BINGO_SHARE_MIN * 100 +
          '%–' +
          BINGO_SHARE_MAX * 100 +
          '%; adjust BINGO_DAY_RATE and regenerate.'
      );
    }
  }
  fs.writeFileSync(opts.out, JSON.stringify(payload, null, 2) + '\n');
  logStats(stats);
  console.log('wrote ' + opts.out + ' in ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
}

if (require.main === module) {
  try {
    main().catch((err) => {
      console.error(err && err.message ? err.message : err);
      process.exit(1);
    });
  } catch (err) {
    console.error(err && err.message ? err.message : err);
    process.exit(1);
  }
}

module.exports = {
  generatePuzzles: generatePuzzles,
  generateTray: generateTray,
  generateStage3: generateStage3,
  summarizeStats: summarizeStats,
  parseDate: parseDate,
  formatDate: formatDate,
  endDateFor: endDateFor,
  dateList: dateList,
  seedBoardMap: seedBoardMap,
  extractHints: extractHints,
  BINGO_DAY_RATE: BINGO_DAY_RATE,
  BINGO_SHARE_MIN: BINGO_SHARE_MIN,
  BINGO_SHARE_MAX: BINGO_SHARE_MAX,
  MIN_TWO_LETTER_WORDS: MIN_TWO_LETTER_WORDS,
  MIN_STAGE3_TILES: MIN_STAGE3_TILES,
  MIN_STAGE3_TARGET: MIN_STAGE3_TARGET
};
