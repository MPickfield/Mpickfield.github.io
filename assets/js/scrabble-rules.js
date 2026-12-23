/*
 * Scrabble Dojo — shared rules and scoring.
 *
 * UMD-style so the browser (global `ScrabbleRules`) and Node tests/scripts
 * (`require('./assets/js/scrabble-rules.js')`) use the exact same logic.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScrabbleRules = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Standard English Scrabble tile distribution (blanks excluded).
  // letter: [count, value]
  var TILE_DIST = {
    A: [9, 1], B: [2, 3], C: [2, 3], D: [4, 2], E: [12, 1],
    F: [2, 4], G: [3, 2], H: [2, 4], I: [9, 1], J: [1, 8],
    K: [1, 5], L: [4, 1], M: [2, 3], N: [6, 1], O: [8, 1],
    P: [2, 3], Q: [1, 10], R: [6, 1], S: [4, 1], T: [6, 1],
    U: [4, 1], V: [2, 4], W: [2, 4], X: [1, 8], Y: [2, 4],
    Z: [1, 10]
  };

  var LETTER_VALUES = {};
  Object.keys(TILE_DIST).forEach(function (letter) {
    LETTER_VALUES[letter] = TILE_DIST[letter][1];
  });

  var BOARD_SIZE = 15;

  // T triple word, D double word, t triple letter, d double letter,
  // * centre (double word), . normal.
  var PREMIUM_LAYOUT = [
    'T..d...T...d..T',
    '.D...t...t...D.',
    '..D...d.d...D..',
    'd..D...d...D..d',
    '....D.....D....',
    '.t...t...t...t.',
    '..d...d.d...d..',
    'T..d...*...d..T',
    '..d...d.d...d..',
    '.t...t...t...t.',
    '....D.....D....',
    'd..D...d...D..d',
    '..D...d.d...D..',
    '.D...t...t...D.',
    'T..d...T...d..T'
  ];

  var activeDictionary = null;

  function setDictionary(dict) {
    activeDictionary = dict || null;
  }

  function dictHas(dict, word) {
    var d = dict || activeDictionary;
    if (!d) return true; // structural/scoring-only use without a lexicon
    if (typeof d.has === 'function') return d.has(word);
    return !!d[word];
  }

  function letterValue(letter) {
    return LETTER_VALUES[letter] || 0;
  }

  function wordScore(word) {
    var total = 0;
    for (var i = 0; i < word.length; i++) {
      total += letterValue(word.charAt(i));
    }
    return total;
  }

  function stage1Score(fullValues, halvedValues) {
    var full = fullValues.reduce(function (a, b) { return a + b; }, 0);
    var half = halvedValues.reduce(function (a, b) { return a + b; }, 0);
    return full + Math.floor(half / 2);
  }

  function stage2Bonus(word, bestWords) {
    var bestScore = wordScore(bestWords[0]);
    if (wordScore(word) === bestScore) {
      return { type: 'best-word', points: 25 };
    }

    var bestLen = bestWords.reduce(function (m, w) {
      return Math.max(m, w.length);
    }, 0);
    if (word.length === bestLen) {
      return { type: 'best-length', points: 15 };
    }

    if (/^[^AEIOU]+$/.test(word)) {
      return { type: 'all-consonants', points: 10 };
    }
    if (/^[AEIOU]+$/.test(word)) {
      return { type: 'all-vowels', points: 5 };
    }
    return { type: 'none', points: 0 };
  }

  function roundScore(baseScore, bingo) {
    return baseScore + (bingo ? 50 : 0);
  }

  function targetScore(play) {
    return play.baseScore + (play.bingo ? 50 : 0);
  }

  function mainPlayWord(seedBoard, placements, words) {
    if (!placements.length) return '';
    var combined = {};
    Object.keys(seedBoard).forEach(function (key) {
      combined[key] = seedBoard[key];
    });
    placements.forEach(function (p) {
      combined[p.row + ',' + p.col] = p.letter;
    });

    function horizontalWord(row, col) {
      var left = col;
      while (left > 0 && combined[row + ',' + (left - 1)]) left--;
      var right = col;
      while (right < BOARD_SIZE - 1 && combined[row + ',' + (right + 1)]) right++;
      var out = '';
      for (var c = left; c <= right; c++) out += combined[row + ',' + c];
      return out;
    }

    function verticalWord(row, col) {
      var up = row;
      while (up > 0 && combined[(up - 1) + ',' + col]) up--;
      var down = row;
      while (down < BOARD_SIZE - 1 && combined[(down + 1) + ',' + col]) down++;
      var out = '';
      for (var r = up; r <= down; r++) out += combined[r + ',' + col];
      return out;
    }

    var first = placements[0];
    var sameRow = placements.every(function (p) { return p.row === first.row; });
    var sameCol = placements.every(function (p) { return p.col === first.col; });

    if (sameRow && !sameCol) return horizontalWord(first.row, first.col);
    if (sameCol && !sameRow) return verticalWord(first.row, first.col);

    var hWord = horizontalWord(first.row, first.col);
    var vWord = verticalWord(first.row, first.col);
    if (hWord.length >= 2 && vWord.length >= 2) {
      if (words.indexOf(hWord) !== -1) return hWord;
      if (words.indexOf(vWord) !== -1) return vWord;
      return hWord.length >= vWord.length ? hWord : vWord;
    }
    if (hWord.length >= 2) return hWord;
    if (vWord.length >= 2) return vWord;
    return words[0] || '';
  }

  function cellKey(row, col) {
    return row + ',' + col;
  }

  function inBounds(row, col) {
    return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
  }

  // Normalize a board map (keyed "row,col") into a fresh key -> letter map.
  function normalizeBoard(board) {
    var out = {};
    if (!board) return out;
    Object.keys(board).forEach(function (key) {
      var parts = key.split(',');
      var r = Number(parts[0]);
      var c = Number(parts[1]);
      if (!inBounds(r, c)) return;
      var letter = String(board[key] || '').toUpperCase();
      if (/^[A-Z]$/.test(letter)) out[cellKey(r, c)] = letter;
    });
    return out;
  }

  function fail(reason) {
    return { ok: false, reason: reason };
  }

  // Validate and score one Stage 3 play.
  //
  // board:      { "row,col": "A" } existing tiles (seed)
  // placements: [{ row, col, letter }]
  // rack:       array of rack letters (7 in the daily game)
  // dict:       optional Set/object with .has; defaults to setDictionary()
  function validatePlay(board, placements, rack, dict) {
    if (!Array.isArray(placements) || placements.length === 0) {
      return fail('no-placements');
    }
    if (placements.length > 7) {
      return fail('too-many-placements');
    }
    if (!Array.isArray(rack)) rack = [];

    var existing = normalizeBoard(board);
    var rackCounts = {};
    for (var ri = 0; ri < rack.length; ri++) {
      var rl = String(rack[ri] || '').toUpperCase();
      if (/^[A-Z]$/.test(rl)) {
        rackCounts[rl] = (rackCounts[rl] || 0) + 1;
      }
    }

    var newCells = {};
    var newList = [];
    for (var i = 0; i < placements.length; i++) {
      var p = placements[i] || {};
      var row = Number(p.row);
      var col = Number(p.col);
      var letter = String(p.letter || '').toUpperCase();
      if (!inBounds(row, col)) return fail('out-of-bounds');
      if (!/^[A-Z]$/.test(letter)) return fail('invalid-letter');
      var key = cellKey(row, col);
      if (existing[key]) return fail('occupied');
      if (newCells[key]) return fail('occupied');
      newCells[key] = letter;
      newList.push({ row: row, col: col, letter: letter, key: key });
    }

    // Rack availability (respect duplicate letter counts).
    var used = {};
    for (i = 0; i < newList.length; i++) {
      var ch = newList[i].letter;
      used[ch] = (used[ch] || 0) + 1;
      if (used[ch] > (rackCounts[ch] || 0)) return fail('not-in-rack');
    }

    // All placements must lie in one row or one column.
    var sameRow = true;
    var sameCol = true;
    for (i = 1; i < newList.length; i++) {
      if (newList[i].row !== newList[0].row) sameRow = false;
      if (newList[i].col !== newList[0].col) sameCol = false;
    }
    if (!sameRow && !sameCol) return fail('not-a-line');

    // Combined occupied map for connectivity and word extraction.
    var combined = {};
    Object.keys(existing).forEach(function (k) { combined[k] = existing[k]; });
    Object.keys(newCells).forEach(function (k) { combined[k] = newCells[k]; });

    // Placements must form one unbroken line, using existing tiles for any gaps.
    var lineFixed = sameRow ? newList[0].row : newList[0].col;
    var lineMin = Infinity;
    var lineMax = -Infinity;
    for (i = 0; i < newList.length; i++) {
      var linePos = sameRow ? newList[i].col : newList[i].row;
      if (linePos < lineMin) lineMin = linePos;
      if (linePos > lineMax) lineMax = linePos;
    }
    for (var lineStep = lineMin; lineStep <= lineMax; lineStep++) {
      var lineKey = sameRow
        ? cellKey(lineFixed, lineStep)
        : cellKey(lineStep, lineFixed);
      if (!combined[lineKey]) return fail('not-continuous');
    }

    // Connectivity: every new tile plus at least one existing tile must be in
    // the same orthogonally-connected mass.
    var first = newList[0];
    var queue = [first.key];
    var seen = {};
    seen[first.key] = true;
    var touchesExisting = false;
    var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    while (queue.length) {
      var cur = queue.shift();
      var cp = cur.split(',');
      var cr = Number(cp[0]);
      var cc = Number(cp[1]);
      for (var d = 0; d < dirs.length; d++) {
        var nr = cr + dirs[d][0];
        var nc = cc + dirs[d][1];
        if (!inBounds(nr, nc)) continue;
        var nk = cellKey(nr, nc);
        if (!combined[nk]) continue;
        if (existing[nk]) touchesExisting = true;
        if (!seen[nk]) {
          seen[nk] = true;
          queue.push(nk);
        }
      }
    }
    if (!touchesExisting) return fail('disconnected');
    for (i = 0; i < newList.length; i++) {
      if (!seen[newList[i].key]) return fail('disconnected');
    }

    // Collect every maximal horizontal/vertical run containing a new tile.
    var runMap = {};
    var runs = [];
    function addRun(run) {
      if (!runMap[run.id]) {
        runMap[run.id] = true;
        runs.push(run);
      }
    }
    for (i = 0; i < newList.length; i++) {
      var cell = newList[i];
      // Horizontal.
      var left = cell.col;
      while (left > 0 && combined[cellKey(cell.row, left - 1)]) left--;
      var right = cell.col;
      while (right < BOARD_SIZE - 1 && combined[cellKey(cell.row, right + 1)]) right++;
      var hCoords = [];
      var hWord = '';
      for (var c2 = left; c2 <= right; c2++) {
        var hk = cellKey(cell.row, c2);
        hWord += combined[hk];
        hCoords.push({ row: cell.row, col: c2, letter: combined[hk], key: hk });
      }
      if (hCoords.length >= 2) {
        addRun({
          id: 'H:' + cell.row + ':' + left,
          direction: 'across',
          row: cell.row,
          col: left,
          coords: hCoords,
          word: hWord
        });
      }
      // Vertical.
      var up = cell.row;
      while (up > 0 && combined[cellKey(up - 1, cell.col)]) up--;
      var down = cell.row;
      while (down < BOARD_SIZE - 1 && combined[cellKey(down + 1, cell.col)]) down++;
      var vCoords = [];
      var vWord = '';
      for (var r2 = up; r2 <= down; r2++) {
        var vk = cellKey(r2, cell.col);
        vWord += combined[vk];
        vCoords.push({ row: r2, col: cell.col, letter: combined[vk], key: vk });
      }
      if (vCoords.length >= 2) {
        addRun({
          id: 'V:' + cell.col + ':' + up,
          direction: 'down',
          row: up,
          col: cell.col,
          coords: vCoords,
          word: vWord
        });
      }
    }

    // Every newly placed tile must participate in at least one run >= 2.
    for (i = 0; i < newList.length; i++) {
      var nc = newList[i];
      var participates = false;
      for (var k = 0; k < runs.length; k++) {
        var coords = runs[k].coords;
        for (var ci = 0; ci < coords.length; ci++) {
          if (coords[ci].key === nc.key) { participates = true; break; }
        }
        if (participates) break;
      }
      if (!participates) return fail('isolated-tile');
    }

    // Validate words.
    for (i = 0; i < runs.length; i++) {
      if (!dictHas(dict, runs[i].word)) {
        return fail('invalid-word:' + runs[i].word);
      }
    }

    // Deterministic word/run order: across before down, then row/col.
    runs.sort(function (a, b) {
      var da = a.direction === 'across' ? 0 : 1;
      var db = b.direction === 'across' ? 0 : 1;
      if (da !== db) return da - db;
      if (a.row !== b.row) return a.row - b.row;
      return a.col - b.col;
    });

    var baseScore = 0;
    var words = [];
    for (i = 0; i < runs.length; i++) {
      var run = runs[i];
      words.push(run.word);
      var letterTotal = 0;
      var wordMultiplier = 1;
      for (var j = 0; j < run.coords.length; j++) {
        var coord = run.coords[j];
        if (!newCells[coord.key]) continue; // existing tiles: 0 points, no premium
        var value = letterValue(coord.letter);
        var letterMult = 1;
        var prem = PREMIUM_LAYOUT[coord.row].charAt(coord.col);
        if (prem === 'd') letterMult = 2;
        else if (prem === 't') letterMult = 3;
        else if (prem === 'D' || prem === '*') wordMultiplier *= 2;
        else if (prem === 'T') wordMultiplier *= 3;
        letterTotal += value * letterMult;
      }
      baseScore += letterTotal * wordMultiplier;
    }

    var bingo = placements.length === rack.length;
    return {
      ok: true,
      baseScore: baseScore,
      bingo: bingo,
      words: words
    };
  }

  return {
    TILE_DIST: TILE_DIST,
    LETTER_VALUES: LETTER_VALUES,
    BOARD_SIZE: BOARD_SIZE,
    PREMIUM_LAYOUT: PREMIUM_LAYOUT,
    wordScore: wordScore,
    stage1Score: stage1Score,
    stage2Bonus: stage2Bonus,
    validatePlay: validatePlay,
    roundScore: roundScore,
    targetScore: targetScore,
    mainPlayWord: mainPlayWord,
    setDictionary: setDictionary
  };
});
