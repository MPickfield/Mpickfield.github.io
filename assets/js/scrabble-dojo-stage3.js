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

  function renderBoard(ctx, s3, disabled) {
    var app = ctx.app;
    var boardEl = app.els.board;
    boardEl.innerHTML = '';
    var seedBoard = app.derived.stage3SeedBoard;
    var placedByKey = {};
    s3.placements.forEach(function (p) {
      placedByKey[p.row + ',' + p.col] = p;
    });
    var ghostByKey = {};
    if (s3.round === 3 && !s3.endedBy) {
      app.puzzle.stage3.hints.forEach(function (h) {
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
      { label: 'Round ' + record.round + ' score', value: record.score + ' pts', total: true }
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
      : 'Not bad! The best word has a base score of ' + app.puzzle.stage3.target +
        ', try again?';
    app.els.stage3ResultHint.hidden = isBest || record.round !== 2;
    if (!isBest && record.round === 2) {
      app.els.stage3ResultHint.textContent =
        'Round 3 includes hint tiles to get you started.';
    }
    app.els.stage3ResultSecondary.hidden = isBest;
    if (isBest) {
      app.els.btnNextRound3.textContent = 'View results';
    } else if (record.round >= 3) {
      app.els.btnNextRound3.textContent = 'Finish';
    } else {
      app.els.btnNextRound3.textContent = 'Try again';
    }
  }

  function render(ctx) {
    var app = ctx.app;
    var s3 = app.game.stages['3'];
    var locked = roundLocked(s3);
    var ended = !!s3.endedBy;

    app.els.stage3Round.textContent = s3.round;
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
    app.els.stage3Target.hidden = !s3.targetRevealed;
    if (app.els.stage3Status) app.els.stage3Status.hidden = !s3.targetRevealed;
    app.els.stage3TargetValue.textContent = app.puzzle.stage3.target;

    app.els.stage3Input.hidden = locked || ended;
    app.els.stage3Result.hidden = !locked;
    app.els.stage3GiveUpRow.hidden = locked || ended;

    renderBoard(ctx, s3, locked || ended);
    ctx.board.layoutBoardView(false);

    if (!locked && !ended) {
      renderRack(ctx, s3);
      app.els.btnBackspace3.disabled = !s3.placements.length;
      app.els.btnClear3.disabled = !s3.placements.length;
      app.els.btnShuffle3.disabled = s3.rack.length < 2;
      app.els.btnLock3.disabled = !s3.placements.length;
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
      ctx.toast('Round 3 locked — daily challenge complete.');
    } else {
      ctx.commit();
      ctx.toast('Round ' + s3.round + ' locked — ' + score + ' pts');
    }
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
    s3.rack = app.derived.trayLetters.slice();
    s3.placements = [];
    app.selectedRackIndex = null;
    ctx.commit();
    if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
  }

  function askGiveUp(ctx) {
    var app = ctx.app;
    if (!app.game || app.game.stage !== 3) return;
    if (app.game.stages['3'].endedBy) return;
    ctx.openConfirm({
      title: 'Give up Stage 3?',
      message:
        'Your last locked round score will be kept (or 0 if you have not locked a round). Today\'s challenge will be complete and locked.',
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
    askGiveUp: askGiveUp
  };
});
