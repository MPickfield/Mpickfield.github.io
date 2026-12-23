/*
 * Scrabble Dojo — Stage 3 rendering and actions.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScrabbleDojoStage3 = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STAGE3_PREMIUMS = {
    T: { cls: 'cell-tw', label: 'TW', name: 'triple word' },
    D: { cls: 'cell-dw', label: 'DW', name: 'double word' },
    t: { cls: 'cell-tl', label: 'TL', name: 'triple letter' },
    d: { cls: 'cell-dl', label: 'DL', name: 'double letter' },
    '*': { cls: 'cell-center', label: '\u2605', name: 'center double word' },
    '.': { cls: '', label: '', name: 'normal' }
  };

  function roundLocked(s3) {
    if (!s3 || s3.endedBy) return false;
    if (!s3.rounds || !s3.rounds.length) return false;
    var last = s3.rounds[s3.rounds.length - 1];
    return !!(last && last.round === s3.round);
  }

  function placementsFormContinuousLine(seedBoard, placements) {
    if (!placements || !placements.length) return false;
    var first = placements[0];
    var sameRow = placements.every(function (p) { return p.row === first.row; });
    var sameCol = placements.every(function (p) { return p.col === first.col; });
    if (!sameRow && !sameCol) return false;
    var combined = {};
    Object.keys(seedBoard || {}).forEach(function (key) {
      combined[key] = seedBoard[key];
    });
    placements.forEach(function (p) {
      combined[p.row + ',' + p.col] = p.letter;
    });
    var min;
    var max;
    if (sameRow) {
      min = first.col;
      max = first.col;
      placements.forEach(function (p) {
        if (p.col < min) min = p.col;
        if (p.col > max) max = p.col;
      });
      for (var c = min; c <= max; c++) {
        if (!combined[first.row + ',' + c]) return false;
      }
    } else {
      min = first.row;
      max = first.row;
      placements.forEach(function (p) {
        if (p.row < min) min = p.row;
        if (p.row > max) max = p.row;
      });
      for (var r = min; r <= max; r++) {
        if (!combined[r + ',' + first.col]) return false;
      }
    }
    return true;
  }

  function completedWordCells(seedBoard, placements, dict, boardSize) {
    var marked = {};
    if (!dict || typeof dict.has !== 'function') return marked;
    if (!placements || !placements.length) return marked;
    if (!placementsFormContinuousLine(seedBoard, placements)) return marked;
    var combined = {};
    Object.keys(seedBoard).forEach(function (key) {
      combined[key] = seedBoard[key];
    });
    placements.forEach(function (p) {
      combined[p.row + ',' + p.col] = p.letter;
    });
    var seen = {};
    function markRun(id, coords) {
      if (seen[id]) return;
      seen[id] = true;
      if (coords.length < 2) return;
      var word = '';
      var i;
      for (i = 0; i < coords.length; i++) word += combined[coords[i]];
      if (!dict.has(word)) return;
      for (i = 0; i < coords.length; i++) marked[coords[i]] = true;
    }
    placements.forEach(function (p) {
      var row = p.row;
      var col = p.col;
      var left = col;
      while (left > 0 && combined[row + ',' + (left - 1)]) left--;
      var right = col;
      while (right < boardSize - 1 && combined[row + ',' + (right + 1)]) right++;
      var hCoords = [];
      for (var c = left; c <= right; c++) hCoords.push(row + ',' + c);
      markRun('H:' + row + ':' + left, hCoords);

      var up = row;
      while (up > 0 && combined[(up - 1) + ',' + col]) up--;
      var down = row;
      while (down < boardSize - 1 && combined[(down + 1) + ',' + col]) down++;
      var vCoords = [];
      for (var r = up; r <= down; r++) vCoords.push(r + ',' + col);
      markRun('V:' + col + ':' + up, vCoords);
    });
    return marked;
  }

  function simplifyOutlineLoop(points) {
    var pts = points.slice();
    var changed = true;
    while (changed && pts.length > 3) {
      changed = false;
      var out = [];
      for (var i = 0; i < pts.length; i++) {
        var prev = pts[(i - 1 + pts.length) % pts.length];
        var cur = pts[i];
        var next = pts[(i + 1) % pts.length];
        if (
          (prev.x === cur.x && cur.x === next.x) ||
          (prev.y === cur.y && cur.y === next.y)
        ) {
          changed = true;
          continue;
        }
        out.push(cur);
      }
      if (out.length < 3) return pts;
      pts = out;
    }
    return pts;
  }

  function traceWordOutlineLoops(wordCells) {
    var cells = {};
    Object.keys(wordCells).forEach(function (key) {
      cells[key] = true;
    });
    var edgesByStart = {};
    var edgeList = [];
    function addEdge(x1, y1, x2, y2) {
      var edge = { x1: x1, y1: y1, x2: x2, y2: y2, used: false };
      var startKey = x1 + ',' + y1;
      if (!edgesByStart[startKey]) edgesByStart[startKey] = [];
      edgesByStart[startKey].push(edge);
      edgeList.push(edge);
    }
    Object.keys(cells).forEach(function (key) {
      var parts = key.split(',');
      var r = Number(parts[0]);
      var c = Number(parts[1]);
      if (!cells[(r - 1) + ',' + c]) addEdge(c, r, c + 1, r);
      if (!cells[r + ',' + (c + 1)]) addEdge(c + 1, r, c + 1, r + 1);
      if (!cells[(r + 1) + ',' + c]) addEdge(c + 1, r + 1, c, r + 1);
      if (!cells[r + ',' + (c - 1)]) addEdge(c, r + 1, c, r);
    });
    var dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    function dirIndex(dx, dy) {
      for (var i = 0; i < dirs.length; i++) {
        if (dirs[i][0] === dx && dirs[i][1] === dy) return i;
      }
      return 0;
    }
    var loops = [];
    edgeList.forEach(function (first) {
      if (first.used) return;
      var loop = [];
      var cur = first;
      while (cur && !cur.used) {
        cur.used = true;
        loop.push({ x: cur.x1, y: cur.y1 });
        var candidates = edgesByStart[cur.x2 + ',' + cur.y2] || [];
        var inIdx = dirIndex(cur.x2 - cur.x1, cur.y2 - cur.y1);
        var next = null;
        var bestRank = 99;
        for (var i = 0; i < candidates.length; i++) {
          var cand = candidates[i];
          if (cand.used) continue;
          var outIdx = dirIndex(cand.x2 - cand.x1, cand.y2 - cand.y1);
          var turn = (outIdx - inIdx + 4) % 4;
          var rank = turn === 1 ? 0 : turn === 0 ? 1 : turn === 3 ? 2 : 3;
          if (rank < bestRank) {
            bestRank = rank;
            next = cand;
          }
        }
        cur = next;
      }
      if (loop.length >= 3) loops.push(simplifyOutlineLoop(loop));
    });
    return loops;
  }

  function wordOutlineImage(wordCells, boardSize) {
    var loops = traceWordOutlineLoops(wordCells);
    if (!loops.length) return '';
    var pitch = 30;
    var cell = 28;
    var gap = pitch - cell;
    var origin = 4 - 1;
    var radius = 4;
    var total = boardSize * cell + (boardSize - 1) * gap + 8;
    var pathParts = [];
    loops.forEach(function (loop) {
      var pts = loop.map(function (p) {
        return { x: origin + p.x * pitch, y: origin + p.y * pitch };
      });
      var n = pts.length;
      var corners = [];
      for (var i = 0; i < n; i++) {
        var cur = pts[i];
        var prev = pts[(i - 1 + n) % n];
        var next = pts[(i + 1) % n];
        var inDx = prev.x - cur.x;
        var inDy = prev.y - cur.y;
        var inLen = Math.hypot(inDx, inDy) || 1;
        var outDx = next.x - cur.x;
        var outDy = next.y - cur.y;
        var outLen = Math.hypot(outDx, outDy) || 1;
        corners.push({
          cx: cur.x,
          cy: cur.y,
          sx: cur.x + (inDx / inLen) * radius,
          sy: cur.y + (inDy / inLen) * radius,
          ex: cur.x + (outDx / outLen) * radius,
          ey: cur.y + (outDy / outLen) * radius
        });
      }
      var first = corners[0];
      pathParts.push('M ' + first.sx.toFixed(2) + ' ' + first.sy.toFixed(2));
      for (var j = 0; j < n; j++) {
        var corner = corners[j];
        pathParts.push(
          'Q ' + corner.cx.toFixed(2) + ' ' + corner.cy.toFixed(2) +
          ' ' + corner.ex.toFixed(2) + ' ' + corner.ey.toFixed(2)
        );
        if (j < n - 1) {
          var nextCorner = corners[j + 1];
          pathParts.push('L ' + nextCorner.sx.toFixed(2) + ' ' + nextCorner.sy.toFixed(2));
        }
      }
      pathParts.push('Z');
    });
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '">' +
      '<path d="' + pathParts.join(' ') +
      '" fill="none" stroke="#4ade80" stroke-width="2" ' +
      'stroke-linejoin="round" stroke-linecap="round"/></svg>';
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
  }

  function makeBoardTile(ctx, letter, extraClass) {
    var tile = document.createElement('span');
    tile.className = 'board-tile' + (extraClass ? ' ' + extraClass : '');
    tile.setAttribute('aria-hidden', 'true');
    tile.appendChild(document.createTextNode(letter));
    var value = document.createElement('span');
    value.className = 'value';
    value.textContent = ctx.R.LETTER_VALUES[letter] || 0;
    tile.appendChild(value);
    return tile;
  }

  function makeGhostTile(letter) {
    var ghost = document.createElement('span');
    ghost.className = 'board-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.textContent = letter;
    return ghost;
  }

  function renderBoard(ctx, s3, disabled, play) {
    var app = ctx.app;
    var boardEl = app.els.board;
    boardEl.innerHTML = '';
    var seedBoard = app.derived.stage3SeedBoard;
    var placedByKey = {};
    s3.placements.forEach(function (p) {
      placedByKey[p.row + ',' + p.col] = p;
    });
    var wordCells = play
      ? completedWordCells(seedBoard, s3.placements, app.dict, ctx.R.BOARD_SIZE)
      : {};
    var orbRow = -1;
    var orbCol = -1;
    Object.keys(wordCells).forEach(function (key) {
      var parts = key.split(',');
      var r = Number(parts[0]);
      var c = Number(parts[1]);
      if (r > orbRow || (r === orbRow && c > orbCol)) {
        orbRow = r;
        orbCol = c;
      }
    });
    var wordOutline = wordOutlineImage(wordCells, ctx.R.BOARD_SIZE);
    if (wordOutline) {
      boardEl.style.setProperty('--word-outline', wordOutline);
    } else {
      boardEl.style.removeProperty('--word-outline');
    }
    var ghostByKey = {};
    if (!s3.endedBy && (s3.hintsShown || 0) >= 2) {
      var hints = app.puzzle.stage3.hints || [];
      hints.forEach(function (h) {
        ghostByKey[h.row + ',' + h.col] = h.letter;
      });
    }
    for (var row = 0; row < ctx.R.BOARD_SIZE; row++) {
      for (var col = 0; col < ctx.R.BOARD_SIZE; col++) {
        var key = row + ',' + col;
        var premCh = ctx.R.PREMIUM_LAYOUT[row].charAt(col);
        var prem = STAGE3_PREMIUMS[premCh] || STAGE3_PREMIUMS['.'];
        var cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'board-cell' + (prem.cls ? ' ' + prem.cls : '');
        if (wordCells[key]) {
          cell.classList.add('is-valid-word');
          if (wordCells[(row - 1) + ',' + col]) cell.classList.add('word-join-top');
          if (wordCells[(row + 1) + ',' + col]) cell.classList.add('word-join-bottom');
          if (wordCells[row + ',' + (col - 1)]) cell.classList.add('word-join-left');
          if (wordCells[row + ',' + (col + 1)]) cell.classList.add('word-join-right');
        }
        cell.dataset.row = String(row);
        cell.dataset.col = String(col);
        if (prem.label) cell.textContent = prem.label;

        var baseLabel =
          'Row ' + (row + 1) + ', column ' + (col + 1) +
          (prem.name !== 'normal' ? ', ' + prem.name : '');
        var seedLetter = seedBoard[key];
        var placed = placedByKey[key];
        var ghost = !seedLetter && !placed ? ghostByKey[key] : null;

        if (seedLetter) {
          cell.classList.add('is-seed');
          cell.disabled = true;
          cell.setAttribute('aria-label', baseLabel + ', seed tile ' + seedLetter);
          cell.appendChild(makeBoardTile(ctx, seedLetter, 'is-seed'));
        } else if (placed) {
          cell.classList.add('is-occupied');
          cell.setAttribute(
            'aria-label',
            baseLabel + ', placed tile ' + placed.letter +
              (disabled ? '' : ', tap to return to rack, drag to move')
          );
          cell.appendChild(makeBoardTile(ctx, placed.letter, 'is-placed'));
          if (disabled) {
            cell.disabled = true;
          } else {
            ctx.ui.tagDragSource(cell, 'board', null, row, col);
            cell.addEventListener('click', (function (r, c) {
              return function () { removePlacementAt(ctx, r, c); };
            })(row, col));
          }
        } else if (disabled) {
          cell.disabled = true;
          cell.setAttribute('aria-label', baseLabel + ', empty');
        } else {
          cell.classList.add('is-empty');
          var label = baseLabel + ', empty';
          if (ghost) {
            label += ', hint ' + ghost;
            cell.appendChild(makeGhostTile(ghost));
          }
          cell.setAttribute('aria-label', label);
          cell.addEventListener('click', (function (r, c) {
            return function () { onBoardCellClick(ctx, r, c); };
          })(row, col));
        }
        if (play && row === orbRow && col === orbCol) {
          var orb = document.createElement('span');
          orb.className = 'play-value-orb';
          orb.setAttribute('aria-hidden', 'true');
          orb.textContent = String(play.score);
          cell.appendChild(orb);
        }
        boardEl.appendChild(cell);
      }
    }
  }

  function renderRack(ctx, s3) {
    var app = ctx.app;
    var rackEl = app.els.rack3;
    rackEl.innerHTML = '';
    if (app.selectedRackIndex !== null && app.selectedRackIndex >= s3.rack.length) {
      app.selectedRackIndex = null;
    }
    var playable = isPlayable(ctx);
    s3.rack.forEach(function (letter, idx) {
      var selected = idx === app.selectedRackIndex;
      var tile = ctx.ui.makePlayableTile(
        letter,
        selected ? 'is-selected' : '',
        function () { selectRackTile(ctx, idx); },
        letter + ', ' + (ctx.R.LETTER_VALUES[letter] || 0) + ' points — ' +
          (selected ? 'selected' : 'tap to select, drag to reorder')
      );
      tile.setAttribute('aria-pressed', selected ? 'true' : 'false');
      if (playable) ctx.ui.tagDragSource(tile, 'rack', idx);
      tile.disabled = !playable;
      rackEl.appendChild(tile);
    });
    if (!s3.rack.length) {
      var empty = document.createElement('p');
      empty.className = 'empty-line';
      empty.textContent = 'All tiles are on the board.';
      rackEl.appendChild(empty);
    }
  }

  function renderResult(ctx, record) {
    var app = ctx.app;
    var isBest = ctx.S.stage3RecordIsBest(record, app.puzzle);
    var tiles = app.els.stage3ResultTiles;
    tiles.innerHTML = '';
    var letters = record.word
      ? record.word.split('')
      : record.placements.map(function (p) { return p.letter; });
    letters.forEach(function (letter) {
      tiles.appendChild(ctx.ui.makeStaticTile(letter, 'tile-staged'));
    });
    var words =
      record.words && record.words.length
        ? record.words
        : record.word
          ? [record.word]
          : [];
    ctx.ui.renderBreakdown(app.els.stage3ResultBreakdown, [
      { label: words.length === 1 ? 'Word' : 'Words', value: words.join(', ') || '—' },
      { label: 'Base score', value: record.baseScore + ' pts' },
      { label: 'Bingo bonus', value: record.bingo ? '+50 pts' : 'None' },
      { label: 'Score', value: record.score + ' pts', total: true }
    ]);
    var bestPlayMessage = 'You found the best play!';
    if (isBest) {
      var otherBestWords = (app.puzzle.stage3.bestWords || []).filter(function (word) {
        return word !== record.word;
      });
      if (otherBestWords.length) {
        bestPlayMessage += ' ' + otherBestWords.join(', ') + ' would also work.';
      }
    }
    app.els.stage3ResultTarget.textContent = isBest
      ? bestPlayMessage
      : "There's a better play.";
    app.els.stage3ResultSecondary.hidden = isBest;
    var s3 = app.game.stages['3'];
    var hasNextHint = (s3.hintsShown || 0) < hintLimit(app);
    if (isBest) {
      app.els.btnNextRound3.textContent = 'View results';
    } else if (record.round >= 3) {
      app.els.btnNextRound3.textContent = 'Finish';
    } else if (hasNextHint) {
      app.els.btnNextRound3.textContent = 'Try again with hint';
    } else {
      app.els.btnNextRound3.textContent = 'Try again';
    }
  }

  function previewPlay(ctx, s3) {
    var app = ctx.app;
    if (!app.derived || !s3.placements.length) return null;
    var result = ctx.R.validatePlay(
      app.derived.stage3SeedBoard,
      s3.placements,
      app.derived.trayLetters,
      app.dict
    );
    if (!result.ok) return null;
    return {
      baseScore: result.baseScore,
      bingo: result.bingo,
      score: ctx.R.roundScore(result.baseScore, result.bingo)
    };
  }

  function render(ctx) {
    var app = ctx.app;
    var s3 = app.game.stages['3'];
    var locked = roundLocked(s3);
    var ended = !!s3.endedBy;
    var preview = ended ? null : previewPlay(ctx, s3);

    if (app.els.stage3Tries) {
      var attemptsUsed = Math.max(0, s3.rounds ? s3.rounds.length : 0);
      var triesDots = app.els.stage3Tries.querySelectorAll('.stage3-try');
      for (var i = 0; i < triesDots.length; i++) {
        triesDots[i].classList.toggle('is-filled', i < attemptsUsed);
      }
      app.els.stage3Tries.setAttribute(
        'aria-label',
        attemptsUsed + ' of 3 tries used'
      );
    }

    app.els.stage3Input.hidden = locked || ended;
    app.els.stage3Result.hidden = !locked;
    if (app.els.stage3HintRow) app.els.stage3HintRow.hidden = locked || ended;
    if (app.els.stage3HintText) {
      var showHintText = !locked && !ended && (s3.hintsShown || 0) > 0;
      app.els.stage3HintText.hidden = !showHintText;
      if (showHintText) {
        app.els.stage3HintText.textContent =
          'Hint: A score of ' + app.puzzle.stage3.target + ' pts is possible';
      }
    }

    renderBoard(ctx, s3, locked || ended, preview);
    ctx.board.layoutBoardView(false);

    if (!locked && !ended) {
      renderRack(ctx, s3);
      app.els.btnBackspace3.disabled = !s3.placements.length;
      app.els.btnClear3.disabled = !s3.placements.length;
      app.els.btnShuffle3.disabled = s3.rack.length < 2;
      app.els.btnLock3.disabled = !s3.placements.length;
      if (app.els.btnHint3) {
        app.els.btnHint3.disabled = (s3.hintsShown || 0) >= hintLimit(app);
      }
    } else if (locked) {
      renderResult(ctx, s3.rounds[s3.rounds.length - 1]);
    }
  }

  function end(ctx, endedBy) {
    var app = ctx.app;
    if (!app.game) return;
    var s3 = app.game.stages['3'];
    if (s3.endedBy) return;
    s3.endedBy = endedBy;
    app.game.status = 'complete';
    ctx.commit();
  }

  function isPlayable(ctx) {
    var app = ctx.app;
    if (!app.game || app.game.status !== 'active' || app.game.stage !== 3) return false;
    var s3 = app.game.stages['3'];
    if (s3.endedBy) return false;
    return !roundLocked(s3);
  }

  function selectRackTile(ctx, index) {
    var app = ctx.app;
    if (!isPlayable(ctx)) return;
    var s3 = app.game.stages['3'];
    if (index < 0 || index >= s3.rack.length) return;
    app.selectedRackIndex = app.selectedRackIndex === index ? null : index;
    ctx.render();
  }

  function selectRackLetter(ctx, letter) {
    var app = ctx.app;
    if (!isPlayable(ctx)) return;
    var s3 = app.game.stages['3'];
    var idx = s3.rack.indexOf(letter);
    if (idx === -1) return;
    selectRackTile(ctx, idx);
  }

  function onBoardCellClick(ctx, row, col) {
    var app = ctx.app;
    if (!isPlayable(ctx)) return;
    var s3 = app.game.stages['3'];
    var key = row + ',' + col;
    if (app.derived.stage3SeedBoard[key]) return;
    for (var i = 0; i < s3.placements.length; i++) {
      if (s3.placements[i].row === row && s3.placements[i].col === col) return;
    }
    if (
      app.selectedRackIndex === null ||
      app.selectedRackIndex < 0 ||
      app.selectedRackIndex >= s3.rack.length
    ) {
      return;
    }
    var letter = s3.rack.splice(app.selectedRackIndex, 1)[0];
    s3.placements.push({ row: row, col: col, letter: letter });
    app.selectedRackIndex = null;
    ctx.commit();
  }

  function removePlacementAt(ctx, row, col) {
    var app = ctx.app;
    if (!isPlayable(ctx)) return;
    var s3 = app.game.stages['3'];
    for (var i = 0; i < s3.placements.length; i++) {
      if (s3.placements[i].row === row && s3.placements[i].col === col) {
        var p = s3.placements.splice(i, 1)[0];
        s3.rack.push(p.letter);
        app.selectedRackIndex = null;
        ctx.commit();
        return;
      }
    }
  }

  function backspace(ctx) {
    var app = ctx.app;
    if (!isPlayable(ctx)) return;
    var s3 = app.game.stages['3'];
    if (!s3.placements.length) return;
    var p = s3.placements.pop();
    s3.rack.push(p.letter);
    app.selectedRackIndex = null;
    ctx.commit();
  }

  function clearPlacements(ctx) {
    var app = ctx.app;
    if (!isPlayable(ctx)) return;
    var s3 = app.game.stages['3'];
    if (!s3.placements.length && app.selectedRackIndex === null) return;
    if (s3.placements.length) {
      var returned = s3.placements.map(function (p) { return p.letter; });
      s3.rack = returned.concat(s3.rack);
      s3.placements = [];
    }
    app.selectedRackIndex = null;
    ctx.commit();
  }

  function shuffleRack(ctx) {
    var app = ctx.app;
    if (!isPlayable(ctx)) return;
    var s3 = app.game.stages['3'];
    if (s3.rack.length < 2) return;
    s3.rack = ctx.shuffleArray(s3.rack);
    app.selectedRackIndex = null;
    ctx.commit();
  }

  function describePlayError(reason) {
    var text = String(reason || '');
    if (text.indexOf('invalid-word:') === 0) {
      return text.slice('invalid-word:'.length) + ' is not in the word list.';
    }
    switch (text) {
      case 'no-placements':
        return 'Place at least one tile on the board.';
      case 'too-many-placements':
        return 'You can place at most seven tiles.';
      case 'out-of-bounds':
        return 'That square is off the board.';
      case 'occupied':
        return 'That square is already occupied.';
      case 'not-in-rack':
      case 'invalid-letter':
        return 'Those letters are not available in your rack.';
      case 'not-a-line':
        return 'Place all tiles in a single row or column.';
      case 'not-continuous':
        return 'Place all tiles in one continuous line.';
      case 'disconnected':
        return 'Connect your play to the seed word.';
      case 'isolated-tile':
        return 'Every placed tile must be part of a word.';
      default:
        return 'That play is not valid.';
    }
  }

  function lock(ctx) {
    var app = ctx.app;
    if (!isPlayable(ctx)) return;
    var s3 = app.game.stages['3'];
    if (!s3.placements.length) {
      ctx.toast('Place at least one tile on the board.', 'error');
      return;
    }
    var result = ctx.R.validatePlay(
      app.derived.stage3SeedBoard,
      s3.placements,
      app.derived.trayLetters,
      app.dict
    );
    if (!result.ok) {
      ctx.toast(describePlayError(result.reason), 'error');
      ctx.shakeElement(app.els.board);
      ctx.shakeElement(app.els.rack3);
      return;
    }

    var score = ctx.R.roundScore(result.baseScore, result.bingo);
    var record = {
      round: s3.round,
      word: ctx.R.mainPlayWord(app.derived.stage3SeedBoard, s3.placements, result.words),
      words: result.words.slice(),
      baseScore: result.baseScore,
      bingo: result.bingo,
      multiplier: 1,
      score: score,
      placements: s3.placements.map(function (p) {
        return { row: p.row, col: p.col, letter: p.letter };
      })
    };
    s3.rounds.push(record);
    s3.targetRevealed = true;
    app.selectedRackIndex = null;

    if (s3.round === 3) {
      end(ctx, 'locked');
      ctx.toast('Play locked — daily challenge complete.');
    } else {
      ctx.commit();
      ctx.toast('Play locked — ' + score + ' pts');
    }
  }

  function hintLimit(app) {
    var hints = app.puzzle.stage3.hints || [];
    return hints.length ? 2 : 1;
  }

  function revealNextHint(app, s3) {
    var shown = Math.max(0, s3.hintsShown || 0);
    if (shown < hintLimit(app)) s3.hintsShown = shown + 1;
  }

  function continueRound(ctx) {
    var app = ctx.app;
    if (!app.game || app.game.stage !== 3) return;
    var s3 = app.game.stages['3'];
    if (s3.endedBy || !roundLocked(s3)) return;
    var lastRecord = s3.rounds[s3.rounds.length - 1];
    if (ctx.S.stage3RecordIsBest(lastRecord, app.puzzle)) {
      end(ctx, 'bestPlay');
      return;
    }
    if (s3.round >= 3) return;
    s3.round += 1;
    revealNextHint(app, s3);
    s3.rack = app.derived.trayLetters.slice();
    s3.placements = [];
    app.selectedRackIndex = null;
    ctx.commit();
    if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
  }

  function useHint(ctx) {
    var app = ctx.app;
    if (!isPlayable(ctx)) return;
    var s3 = app.game.stages['3'];
    var shown = Math.max(0, s3.hintsShown || 0);
    if (shown >= hintLimit(app)) {
      ctx.toast('No more hints available.', 'error');
      return;
    }
    var usedRound = s3.round;
    s3.rounds.push({
      round: usedRound,
      word: '',
      words: [],
      baseScore: 0,
      bingo: false,
      multiplier: 1,
      score: 0,
      placements: [],
      forfeited: true
    });
    app.selectedRackIndex = null;
    s3.hintsShown = shown + 1;
    if (usedRound >= 3) {
      end(ctx, 'locked');
      ctx.toast('Hint revealed — daily challenge complete.');
      return;
    }
    s3.round = usedRound + 1;
    s3.rack = app.derived.trayLetters.slice();
    s3.placements = [];
    ctx.commit();
    ctx.toast('Hint revealed.');
    if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
  }

  function askGiveUp(ctx) {
    var app = ctx.app;
    if (!app.game || app.game.stage !== 3) return;
    if (app.game.stages['3'].endedBy) return;
    ctx.openConfirm({
      title: 'Give up Stage 3?',
      message: "Today's challenge will be complete and locked.",
      okLabel: 'Give up',
      danger: true,
      onConfirm: function () {
        end(ctx, 'gaveUp');
        ctx.toast('Daily challenge complete.');
      }
    });
  }

  return {
    roundLocked: roundLocked,
    render: render,
    isPlayable: isPlayable,
    selectRackTile: selectRackTile,
    selectRackLetter: selectRackLetter,
    onBoardCellClick: onBoardCellClick,
    removePlacementAt: removePlacementAt,
    backspace: backspace,
    clearPlacements: clearPlacements,
    shuffleRack: shuffleRack,
    lock: lock,
    continueRound: continueRound,
    useHint: useHint,
    askGiveUp: askGiveUp
  };
});
