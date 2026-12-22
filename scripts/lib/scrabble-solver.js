#!/usr/bin/env node
/*
 * Offline Stage 3 best-play solver (Node only).
 *
 * Input: board of existing seed cells, a 7-letter rack, and a dictionary
 * (from scripts/lib/dictionary.js).
 * Output: { target, bestPlays } where bestPlays are all tied highest-scoring
 * legal plays in canonical order.
 */
'use strict';

const defaultRules = require('../../assets/js/scrabble-rules.js');

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const BOARD_SIZE = 15;
const MAX_WORD_LEN = 12;

function cellKey(row, col) {
  return row + ',' + col;
}

function inBounds(row, col) {
  return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
}

function normalizeBoard(board) {
  const out = Object.create(null);
  if (!board) return out;
  Object.keys(board).forEach((key) => {
    const parts = key.split(',');
    const r = Number(parts[0]);
    const c = Number(parts[1]);
    if (!inBounds(r, c)) return;
    const letter = String(board[key] || '').toUpperCase();
    if (/^[A-Z]$/.test(letter)) out[cellKey(r, c)] = letter;
  });
  return out;
}

function placementKey(placements) {
  return placements
    .slice()
    .sort((a, b) => a.row - b.row || a.col - b.col || (a.letter < b.letter ? -1 : a.letter > b.letter ? 1 : 0))
    .map((p) => p.row + ',' + p.col + ',' + p.letter)
    .join(';');
}

function comparePlays(a, b) {
  if (a.word !== b.word) return a.word < b.word ? -1 : 1;
  const da = a.direction === 'across' ? 0 : 1;
  const db = b.direction === 'across' ? 0 : 1;
  if (da !== db) return da - db;
  if (a.row !== b.row) return a.row - b.row;
  if (a.col !== b.col) return a.col - b.col;
  const ka = placementKey(a.placements);
  const kb = placementKey(b.placements);
  if (ka !== kb) return ka < kb ? -1 : 1;
  return 0;
}

function solveBoard(boardInput, rackInput, dictionary, rulesInput) {
  const rules = rulesInput || defaultRules;
  const existing = normalizeBoard(boardInput);
  const rack = (rackInput || []).map((l) => String(l).toUpperCase());
  const rackCounts = {};
  for (let i = 0; i < rack.length; i++) {
    rackCounts[rack[i]] = (rackCounts[rack[i]] || 0) + 1;
  }
  const hasWord = (w) => (dictionary.wordSet ? dictionary.wordSet.has(w) : dictionary.has(w));

  // Per-cell perpendicular cross-word info, memoized for this solve.
  const crossCache = Object.create(null);

  function gatherExisting(r, c, dr, dc) {
    const chars = [];
    let rr = r + dr;
    let cc = c + dc;
    while (inBounds(rr, cc) && existing[cellKey(rr, cc)]) {
      chars.push(existing[cellKey(rr, cc)]);
      rr += dr;
      cc += dc;
    }
    return chars;
  }

  function getCrossMeta(playDir, r, c) {
    const key = playDir + ':' + r + ':' + c;
    if (crossCache[key]) return crossCache[key];

    let before;
    let after;
    let direction;
    let startRow;
    let startCol;
    if (playDir === 'across') {
      direction = 'down';
      const upChars = gatherExisting(r, c, -1, 0);
      const downChars = gatherExisting(r, c, 1, 0);
      before = upChars.slice().reverse().join('');
      after = downChars.join('');
      startRow = r - upChars.length;
      startCol = c;
    } else {
      direction = 'across';
      const leftChars = gatherExisting(r, c, 0, -1);
      const rightChars = gatherExisting(r, c, 0, 1);
      before = leftChars.slice().reverse().join('');
      after = rightChars.join('');
      startRow = r;
      startCol = c - leftChars.length;
    }
    const hasNeighbor = before.length + after.length > 0;
    let allowed = null;
    if (hasNeighbor) {
      allowed = new Array(26);
      for (let i = 0; i < 26; i++) {
        allowed[i] = hasWord(before + LETTERS.charAt(i) + after);
      }
    }
    const meta = {
      hasNeighbor: hasNeighbor,
      allowed: allowed,
      before: before,
      after: after,
      direction: direction,
      startRow: startRow,
      startCol: startCol,
      wordFor: function (letter) {
        return {
          word: before + letter + after,
          direction: direction,
          startRow: startRow,
          startCol: startCol
        };
      }
    };
    crossCache[key] = meta;
    return meta;
  }

  function hasPerpendicularNeighbor(playDir, r, c) {
    if (playDir === 'across') {
      return !!(existing[cellKey(r - 1, c)] || existing[cellKey(r + 1, c)]);
    }
    return !!(existing[cellKey(r, c - 1)] || existing[cellKey(r, c + 1)]);
  }

  const playsByKey = Object.create(null);
  const plays = [];

  function tryLeaf(dir, line, s, e, cells, placements, mainChars, useWordCheck, trieNode) {
    if (useWordCheck && !trieNode.word) return;
    const pkey = placementKey(placements);
    if (playsByKey[pkey]) return;

    const result = rules.validatePlay(existing, placements, rack, dictionary.wordSet);
    if (!result.ok) return;

    let word;
    let direction;
    let row;
    let col;
    if (useWordCheck) {
      word = mainChars.join('');
      direction = dir;
      if (dir === 'across') {
        row = line;
        col = s;
      } else {
        row = s;
        col = line;
      }
    } else {
      const p = placements[0];
      const meta = getCrossMeta(dir, p.row, p.col);
      const info = meta.wordFor(p.letter);
      word = info.word;
      direction = info.direction;
      row = info.startRow;
      col = info.startCol;
    }

    const play = {
      placements: placements.slice(),
      word: word,
      direction: direction,
      row: row,
      col: col,
      baseScore: result.baseScore,
      bingo: result.bingo,
      words: result.words,
      target: rules.targetScore(result)
    };
    playsByKey[pkey] = play;
    plays.push(play);
  }

  function searchRange(dir, line, s, e, cells) {
    const totalLen = e - s + 1;
    const useWordCheck = totalLen >= 2;
    if (useWordCheck && totalLen > MAX_WORD_LEN) return;

    // Count empties and require them to fit the rack.
    let empties = 0;
    for (let idx = s; idx <= e; idx++) {
      if (!cells[idx]) empties++;
    }
    if (empties < 1 || empties > rack.length) return;

    const remaining = Object.assign({}, rackCounts);
    const placements = [];
    const mainChars = [];
    const root = useWordCheck ? dictionary.trie : null;

    function dfs(idx, trieNode) {
      if (idx > e) {
        tryLeaf(dir, line, s, e, cells, placements, mainChars, useWordCheck, trieNode);
        return;
      }
      const fixed = cells[idx];
      if (fixed) {
        if (useWordCheck) {
          const next = trieNode.children[fixed];
          if (!next) return;
          mainChars.push(fixed);
          dfs(idx + 1, next);
          mainChars.pop();
        } else {
          mainChars.push(fixed);
          dfs(idx + 1, null);
          mainChars.pop();
        }
        return;
      }
      const r = dir === 'across' ? line : idx;
      const c = dir === 'across' ? idx : line;
      const meta = getCrossMeta(dir, r, c);
      const allowed = meta.allowed;
      for (let li = 0; li < 26; li++) {
        const letter = LETTERS.charAt(li);
        if ((remaining[letter] || 0) <= 0) continue;
        if (allowed && !allowed[li]) continue;
        let nextNode = trieNode;
        if (useWordCheck) {
          nextNode = trieNode.children[letter];
          if (!nextNode) continue;
        }
        remaining[letter]--;
        placements.push({ row: r, col: c, letter: letter });
        mainChars.push(letter);
        dfs(idx + 1, nextNode);
        mainChars.pop();
        placements.pop();
        remaining[letter]++;
      }
    }

    dfs(s, root);
  }

  for (let li = 0; li < 2; li++) {
    const dir = li === 0 ? 'across' : 'down';
    for (let line = 0; line < BOARD_SIZE; line++) {
      const cells = new Array(BOARD_SIZE);
      let hasExisting = false;
      for (let idx = 0; idx < BOARD_SIZE; idx++) {
        const r = dir === 'across' ? line : idx;
        const c = dir === 'across' ? idx : line;
        const ch = existing[cellKey(r, c)] || null;
        cells[idx] = ch;
        if (ch) hasExisting = true;
      }
      if (!hasExisting) {
        let anyAnchor = false;
        for (let idx = 0; idx < BOARD_SIZE; idx++) {
          if (cells[idx]) continue;
          const r = dir === 'across' ? line : idx;
          const c = dir === 'across' ? idx : line;
          if (hasPerpendicularNeighbor(dir, r, c)) { anyAnchor = true; break; }
        }
        if (!anyAnchor) continue;
      }

      for (let s = 0; s < BOARD_SIZE; s++) {
        if (s > 0 && cells[s - 1]) continue;
        let emptyCount = 0;
        let hasExistingInside = false;
        let hasAnchorInside = false;
        for (let e = s; e < BOARD_SIZE; e++) {
          if (cells[e]) {
            hasExistingInside = true;
          } else {
            emptyCount++;
            if (emptyCount > 7) break;
            const r = dir === 'across' ? line : e;
            const c = dir === 'across' ? e : line;
            if (hasPerpendicularNeighbor(dir, r, c)) hasAnchorInside = true;
          }
          if (e < BOARD_SIZE - 1 && cells[e + 1]) continue;
          if (emptyCount < 1) continue;
          if (!hasExistingInside && !hasAnchorInside) continue;
          searchRange(dir, line, s, e, cells);
        }
      }
    }
  }

  if (!plays.length) {
    return { target: 0, bestPlays: [] };
  }

  let maxTarget = 0;
  for (let i = 0; i < plays.length; i++) {
    if (plays[i].target > maxTarget) maxTarget = plays[i].target;
  }
  const bestPlays = plays.filter((p) => p.target === maxTarget).sort(comparePlays);
  return { target: maxTarget, bestPlays: bestPlays };
}

module.exports = {
  solveBoard: solveBoard,
  comparePlays: comparePlays,
  placementKey: placementKey
};
