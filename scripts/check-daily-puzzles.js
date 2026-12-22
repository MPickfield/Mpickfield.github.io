#!/usr/bin/env node
/*
 * Validates assets/data/daily-puzzles.json.
 *
 * Usage:
 *   node scripts/check-daily-puzzles.js [--file=path] [--sample=N] [--skip-solve]
 *
 * By default every day is re-solved and checked against the precomputed
 * target/hints. Use --sample=N to re-solve an evenly spread sample.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const rules = require('../assets/js/scrabble-rules.js');
const { loadDictionary, formableWords } = require('./lib/dictionary');
const { solveBoard } = require('./lib/scrabble-solver');
const gen = require('./build-daily-puzzles');

const DEFAULT_FILE = path.join(__dirname, '..', 'assets', 'data', 'daily-puzzles.json');

function parseArgs(argv) {
  const opts = { file: DEFAULT_FILE, sample: null, skipSolve: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--file' || arg.startsWith('--file=')) {
      opts.file = arg === '--file' ? argv[++i] : arg.split('=')[1];
      if (!opts.file) throw new Error('--file requires a path');
    } else if (arg === '--sample' || arg.startsWith('--sample=')) {
      const val = arg === '--sample' ? argv[++i] : arg.split('=')[1];
      opts.sample = Number(val);
      if (!Number.isInteger(opts.sample) || opts.sample < 1) {
        throw new Error('--sample must be a positive integer');
      }
    } else if (arg === '--skip-solve') {
      opts.skipSolve = true;
    } else {
      throw new Error('Unknown argument: ' + arg);
    }
  }
  return opts;
}

function localToday() {
  const d = new Date();
  const m = ('0' + (d.getMonth() + 1)).slice(-2);
  const day = ('0' + d.getDate()).slice(-2);
  return d.getFullYear() + '-' + m + '-' + day;
}

function isInt(v) {
  return typeof v === 'number' && Number.isInteger(v);
}

function cellKey(r, c) {
  return r + ',' + c;
}

function checkSeedCells(seed) {
  const cells = [];
  for (let i = 0; i < seed.word.length; i++) {
    const r = seed.dir === 'across' ? seed.row : seed.row + i;
    const c = seed.dir === 'across' ? seed.col + i : seed.col;
    cells.push({ row: r, col: c, key: cellKey(r, c) });
  }
  return cells;
}

function touchesSeed(row, col, seedCellSet) {
  return (
    seedCellSet.has(cellKey(row - 1, col)) ||
    seedCellSet.has(cellKey(row + 1, col)) ||
    seedCellSet.has(cellKey(row, col - 1)) ||
    seedCellSet.has(cellKey(row, col + 1))
  );
}

function sampleIndices(total, sampleSize) {
  const count = Math.min(total, sampleSize);
  const set = new Set();
  if (count === 0) return set;
  if (count === total) {
    for (let i = 0; i < total; i++) set.add(i);
    return set;
  }
  if (count === 1) {
    set.add(0);
    return set;
  }
  for (let i = 0; i < count; i++) {
    set.add(Math.floor((i * (total - 1)) / (count - 1)));
  }
  return set;
}

function validate(opts) {
  const dictionary = loadDictionary();
  const payload = JSON.parse(fs.readFileSync(opts.file, 'utf8'));
  const errors = [];
  function err(msg) { errors.push(msg); }

  if (!payload || typeof payload !== 'object') {
    throw new Error('Root JSON value must be an object');
  }
  if (payload.version !== 1) err('version must be 1');
  let startOk = false;
  let endOk = false;
  try {
    gen.parseDate(payload.startDate);
    startOk = true;
  } catch (e) {
    err('invalid startDate: ' + payload.startDate);
  }
  try {
    gen.parseDate(payload.endDate);
    endOk = true;
  } catch (e) {
    err('invalid endDate: ' + payload.endDate);
  }
  if (!payload.days || typeof payload.days !== 'object' || Array.isArray(payload.days)) {
    err('days must be an object');
    return { errors: errors, checked: 0, solved: 0, remaining: null };
  }

  let dates = [];
  if (startOk && endOk) {
    const startMs = gen.parseDate(payload.startDate);
    const endMs = gen.parseDate(payload.endDate);
    if (startMs > endMs) {
      err('startDate must not be after endDate');
    } else {
      dates = gen.dateList(payload.startDate, payload.endDate);
    }
  }

  const dayKeys = Object.keys(payload.days);
  if (dates.length) {
    const expected = new Set(dates);
    dates.forEach((date) => {
      if (!Object.prototype.hasOwnProperty.call(payload.days, date)) {
        err('missing day: ' + date);
      }
    });
    dayKeys.forEach((date) => {
      if (!expected.has(date)) err('unexpected day not in range: ' + date);
    });
  }

  const toSolve = opts.skipSolve
    ? new Set()
    : sampleIndices(dayKeys.length, opts.sample === null ? dayKeys.length : opts.sample);

  let bingoDays = 0;
  let solved = 0;
  let validDays = 0;

  dayKeys.forEach((date, dayIndex) => {
    const prefix = date + ': ';
    const day = payload.days[date];
    if (!day || typeof day !== 'object' || Array.isArray(day)) {
      err(prefix + 'entry must be an object');
      return;
    }
    let dayValid = true;
    const dayKeysAllowed = new Set(['tray', 'stage3']);
    Object.keys(day).forEach((k) => {
      if (!dayKeysAllowed.has(k)) {
        err(prefix + 'unexpected field "' + k + '"');
        dayValid = false;
      }
    });

    const tray = day.tray;
    let trayOk = false;
    if (typeof tray !== 'string' || !/^[A-Z]{7}$/.test(tray)) {
      err(prefix + 'tray must be 7 uppercase letters');
      dayValid = false;
    } else {
      trayOk = true;
      const counts = {};
      for (let i = 0; i < tray.length; i++) {
        const ch = tray.charAt(i);
        counts[ch] = (counts[ch] || 0) + 1;
        const info = rules.TILE_DIST[ch];
        if (!info) {
          err(prefix + 'tray contains invalid letter ' + ch);
          dayValid = false;
        } else if (counts[ch] > info[0]) {
          err(prefix + 'tray uses too many ' + ch + ' tiles');
          dayValid = false;
        }
      }
      const twoLetter = formableWords(dictionary, tray, 2, 2);
      if (twoLetter.length < gen.MIN_TWO_LETTER_WORDS) {
        err(prefix + 'tray has only ' + twoLetter.length + ' formable two-letter words');
        dayValid = false;
      }
      if (dictionary.hasAnagram(tray)) bingoDays++;
    }

    const s3 = day.stage3;
    if (!s3 || typeof s3 !== 'object' || Array.isArray(s3)) {
      err(prefix + 'stage3 must be an object');
      err(prefix + 'invalid entry');
      return;
    }
    const s3Allowed = new Set(['seed', 'target', 'hints', 'bestWords']);
    Object.keys(s3).forEach((k) => {
      if (!s3Allowed.has(k)) {
        err(prefix + 'unexpected stage3 field "' + k + '" (possible leaked play)');
        dayValid = false;
      }
    });

    const seed = s3.seed;
    let seedOk = false;
    let seedCellSet = new Set();
    if (!seed || typeof seed !== 'object' || Array.isArray(seed)) {
      err(prefix + 'seed must be an object');
      dayValid = false;
    } else {
      const seedAllowed = new Set(['word', 'row', 'col', 'dir']);
      Object.keys(seed).forEach((k) => {
        if (!seedAllowed.has(k)) {
          err(prefix + 'unexpected seed field "' + k + '"');
          dayValid = false;
        }
      });
      if (typeof seed.word !== 'string' || !/^[A-Z]{4,5}$/.test(seed.word)) {
        err(prefix + 'seed.word must be a 4-5 letter uppercase word');
        dayValid = false;
      } else if (!dictionary.has(seed.word)) {
        err(prefix + 'seed.word not in dictionary: ' + seed.word);
        dayValid = false;
      }
      if (seed.dir !== 'across' && seed.dir !== 'down') {
        err(prefix + 'seed.dir must be "across" or "down"');
        dayValid = false;
      }
      if (!isInt(seed.row) || !isInt(seed.col)) {
        err(prefix + 'seed row/col must be integers');
        dayValid = false;
      }
      if (
        typeof seed.word === 'string' &&
        isInt(seed.row) &&
        isInt(seed.col) &&
        (seed.dir === 'across' || seed.dir === 'down')
      ) {
        const len = seed.word.length;
        const endRow = seed.dir === 'across' ? seed.row : seed.row + len - 1;
        const endCol = seed.dir === 'across' ? seed.col + len - 1 : seed.col;
        if (
          seed.row < 0 || seed.col < 0 || seed.row >= rules.BOARD_SIZE ||
          seed.col >= rules.BOARD_SIZE || endRow < 0 || endCol < 0 ||
          endRow >= rules.BOARD_SIZE || endCol >= rules.BOARD_SIZE
        ) {
          err(prefix + 'seed placement out of bounds');
          dayValid = false;
        } else {
          seedOk = true;
          const cells = checkSeedCells(seed);
          cells.forEach((c) => seedCellSet.add(c.key));
        }
      }
    }

    const target = s3.target;
    if (!isInt(target) || target < 0) {
      err(prefix + 'stage3.target must be a non-negative integer');
      dayValid = false;
    } else if (target < gen.MIN_STAGE3_TARGET) {
      err(prefix + 'stage3.target ' + target + ' is below MIN_STAGE3_TARGET');
      dayValid = false;
    }

    const bestWords = s3.bestWords;
    if (!Array.isArray(bestWords) || !bestWords.length) {
      err(prefix + 'stage3.bestWords must be a non-empty array');
      dayValid = false;
    } else {
      const seenBestWords = new Set();
      bestWords.forEach((word, bi) => {
        if (typeof word !== 'string' || !/^[A-Z]{2,12}$/.test(word)) {
          err(prefix + 'bestWords[' + bi + '] must be an uppercase word');
          dayValid = false;
        } else if (seenBestWords.has(word)) {
          err(prefix + 'duplicate bestWords entry: ' + word);
          dayValid = false;
        } else if (!dictionary.has(word)) {
          err(prefix + 'bestWords entry not in dictionary: ' + word);
          dayValid = false;
        }
        seenBestWords.add(word);
      });
    }

    const hints = s3.hints;
    if (!Array.isArray(hints)) {
      err(prefix + 'stage3.hints must be an array');
      dayValid = false;
    } else {
      if (hints.length > 2) {
        err(prefix + 'stage3.hints must have 0-2 entries');
        dayValid = false;
      }
      const hintPositions = new Set();
      const hintCounts = {};
      hints.forEach((hint, hi) => {
        const hp = prefix + 'hint[' + hi + ']: ';
        if (!hint || typeof hint !== 'object' || Array.isArray(hint)) {
          err(hp + 'must be an object');
          dayValid = false;
          return;
        }
        const hintAllowed = new Set(['row', 'col', 'letter']);
        Object.keys(hint).forEach((k) => {
          if (!hintAllowed.has(k)) {
            err(hp + 'unexpected field "' + k + '"');
            dayValid = false;
          }
        });
        if (!isInt(hint.row) || !isInt(hint.col) ||
            hint.row < 0 || hint.row >= rules.BOARD_SIZE ||
            hint.col < 0 || hint.col >= rules.BOARD_SIZE) {
          err(hp + 'row/col out of bounds');
          dayValid = false;
          return;
        }
        if (typeof hint.letter !== 'string' || !/^[A-Z]$/.test(hint.letter)) {
          err(hp + 'letter must be A-Z');
          dayValid = false;
          return;
        }
        const key = cellKey(hint.row, hint.col);
        if (hintPositions.has(key)) {
          err(hp + 'duplicate hint position ' + key);
          dayValid = false;
        }
        hintPositions.add(key);
        if (seedCellSet.has(key)) {
          err(hp + 'hint overlaps seed cell');
          dayValid = false;
        }
        if (seedOk && !touchesSeed(hint.row, hint.col, seedCellSet)) {
          err(hp + 'hint does not touch the seed word');
          dayValid = false;
        }
        hintCounts[hint.letter] = (hintCounts[hint.letter] || 0) + 1;
        if (trayOk) {
          const trayCount = tray.split('').filter((ch) => ch === hint.letter).length;
          if (hintCounts[hint.letter] > trayCount) {
            err(hp + 'hint letter ' + hint.letter + ' is not available in the tray');
            dayValid = false;
          }
        }
      });
    }

    if (toSolve.has(dayIndex)) {
      if (!seedOk || !trayOk || !isInt(target)) {
        err(prefix + 'cannot re-solve invalid entry');
        dayValid = false;
      } else {
        const board = gen.seedBoardMap(seed);
        const result = solveBoard(board, tray.split(''), dictionary);
        solved++;
        if (!result.bestPlays.length) {
          err(prefix + 're-solve found no legal play');
          dayValid = false;
        } else {
          const best = result.bestPlays[0];
          if (result.target !== target) {
            err(prefix + 'target mismatch: file=' + target + ' solved=' + result.target);
            dayValid = false;
          }
          if (best.placements.length < gen.MIN_STAGE3_TILES) {
            err(prefix + 'solved play uses fewer than MIN_STAGE3_TILES tiles');
            dayValid = false;
          }
          if (Array.isArray(hints)) {
            const expectedHints = gen.extractHints(seed, best.placements);
            if (JSON.stringify(expectedHints) !== JSON.stringify(hints)) {
              err(
                prefix +
                  'hints mismatch: file=' +
                  JSON.stringify(hints) +
                  ' expected=' +
                  JSON.stringify(expectedHints)
              );
              dayValid = false;
            }
          }
          const expectedBestWords = Array.from(
            new Set(result.bestPlays.map((play) => play.word))
          ).sort();
          if (JSON.stringify(expectedBestWords) !== JSON.stringify(bestWords)) {
            err(
              prefix +
                'bestWords mismatch: file=' +
                JSON.stringify(bestWords) +
                ' expected=' +
                JSON.stringify(expectedBestWords)
            );
            dayValid = false;
          }
        }
      }
    }

    if (dayValid) validDays++;
  });

  if (dates.length >= 30) {
    const share = bingoDays / dates.length;
    if (share < gen.BINGO_SHARE_MIN || share > gen.BINGO_SHARE_MAX) {
      err(
        'bingo-day share ' +
          Math.round(share * 1000) / 10 +
          '% is outside ' +
          gen.BINGO_SHARE_MIN * 100 +
          '%–' +
          gen.BINGO_SHARE_MAX * 100 +
          '%'
      );
    }
  }

  let remaining = null;
  if (endOk) {
    const today = localToday();
    remaining = Math.round((gen.parseDate(payload.endDate) - gen.parseDate(today)) / 86400000);
  }

  return {
    errors: errors,
    checked: dayKeys.length,
    validDays: validDays,
    solved: solved,
    remaining: remaining
  };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Usage: node scripts/check-daily-puzzles.js [--file=path] [--sample=N] [--skip-solve]');
    return;
  }
  const res = validate(opts);
  if (res.remaining !== null && res.remaining < 90) {
    if (res.remaining < 0) {
      console.warn(
        'WARNING: daily puzzle schedule expired ' +
          Math.abs(res.remaining) +
          ' day(s) ago on ' +
          JSON.parse(fs.readFileSync(opts.file, 'utf8')).endDate
      );
    } else {
      console.warn(
        'WARNING: daily puzzle schedule expires in ' +
          res.remaining +
          ' day(s); regenerate the schedule soon.'
      );
    }
  }
  if (res.errors.length) {
    const shown = res.errors.slice(0, 50);
    shown.forEach((e) => console.error('ERROR: ' + e));
    if (res.errors.length > shown.length) {
      console.error('... and ' + (res.errors.length - shown.length) + ' more errors');
    }
    console.error('check-daily-puzzles: FAILED (' + res.errors.length + ' errors)');
    process.exitCode = 1;
    return;
  }
  console.log(
    'check-daily-puzzles: OK (' +
      res.checked +
      ' days, ' +
      res.solved +
      ' re-solved' +
      (res.remaining !== null ? ', ' + res.remaining + ' days remaining' : '') +
      ')'
  );
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error('check-daily-puzzles: ' + (err && err.message ? err.message : err));
    process.exit(1);
  }
}

module.exports = { validate: validate, sampleIndices: sampleIndices };
