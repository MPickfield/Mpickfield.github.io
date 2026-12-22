/*
 * Scrabble Dojo — Stage 2 rendering and actions.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScrabbleDojoStage2 = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var BONUS_LABELS = {
    'best-word': 'Best word',
    'best-length': 'Longest best word',
    'all-consonants': 'All consonants',
    'all-vowels': 'All vowels',
    'none': 'No bonus'
  };

  function renderStagedSlot(ctx, s2) {
    var app = ctx.app;
    var slot = app.els.stage2StagedSlot;
    slot.innerHTML = '';
    slot.classList.toggle('has-word', !!s2.staged);
    if (!s2.staged) {
      var empty = document.createElement('span');
      empty.className = 'staged-empty';
      empty.textContent = 'No word played yet';
      slot.appendChild(empty);
      slot.setAttribute('aria-label', 'No word played yet');
      return;
    }
    var tiles = document.createElement('span');
    tiles.className = 'staged-tiles';
    s2.staged.word.split('').forEach(function (ch) {
      tiles.appendChild(ctx.ui.makeStaticTile(ch, 'tile-staged'));
    });
    var score = document.createElement('span');
    score.className = 'staged-score';
    score.textContent = s2.staged.score + ' pts';
    slot.appendChild(tiles);
    slot.appendChild(score);
    slot.setAttribute(
      'aria-label',
      'Played word ' + s2.staged.word + ', ' + s2.staged.score + ' points'
    );
  }

  function renderTrayMeta(ctx, s2) {
    var el = ctx.app.els.trayScore2;
    el.className = 'tray-score';
    if (!s2.tray.length) {
      el.textContent = '';
      return;
    }
    el.textContent = ctx.R.wordScore(s2.tray.join('')) + ' pts';
  }

  function bonusLabel(type) {
    return BONUS_LABELS[type] || 'No bonus';
  }

  function renderResult(ctx, locked) {
    var app = ctx.app;
    var tiles = app.els.stage2ResultTiles;
    tiles.innerHTML = '';
    locked.word.split('').forEach(function (ch) {
      tiles.appendChild(ctx.ui.makeStaticTile(ch, 'tile-staged'));
    });
    var rows = [
      { label: 'Word', value: locked.word },
      { label: 'Base score', value: locked.base + ' pts' }
    ];
    if (locked.bonus > 0 && locked.bonusType !== 'none') {
      rows.push({
        label: 'Bonus — ' + bonusLabel(locked.bonusType),
        value: '+' + locked.bonus + ' pts'
      });
    }
    rows.push({ label: 'Stage 2 score', value: locked.score + ' pts', total: true });
    ctx.ui.renderBreakdown(app.els.stage2ResultBreakdown, rows);

    var best = locked.bestWords.slice().sort();
    var bestBonus = ctx.R.stage2Bonus(best[0], locked.bestWords);
    var bestPoints = ctx.R.wordScore(best[0]) + bestBonus.points;
    app.els.stage2ResultBest.textContent =
      'Best word: ' + best.join(', ') + ' (' + bestPoints + ' pts)';
  }

  function render(ctx) {
    var app = ctx.app;
    var s2 = app.game.stages['2'];
    var locked = !!s2.locked;

    app.els.stage2StagedSlot.hidden = locked;
    renderStagedSlot(ctx, s2);
    app.els.stage2Play.hidden = locked;
    app.els.stage2Result.hidden = !locked;

    if (!locked) {
      ctx.ui.renderPlayArea('2', app.els.tray2, app.els.hand2, s2, ctx);
      renderTrayMeta(ctx, s2);
      app.els.btnBackspace2.disabled = !s2.tray.length;
      app.els.btnShuffle2.disabled = s2.hand.length < 2;
      app.els.btnStage2.disabled = !s2.tray.length;
      app.els.btnLock2.disabled = !s2.staged;
    } else {
      renderResult(ctx, s2.locked);
    }
  }

  function stageWord(ctx) {
    var app = ctx.app;
    if (!app.game || app.game.stage !== 2) return;
    var s2 = app.game.stages['2'];
    if (s2.locked) return;
    var word = s2.tray.join('');
    if (s2.tray.length < 2) {
      ctx.toast('Words need at least two letters.', 'error');
      ctx.shakeTray();
      return;
    }
    if (!app.dict.has(word)) {
      ctx.toast('Not a valid word: ' + word, 'error');
      ctx.shakeTray();
      return;
    }
    s2.staged = { word: word, score: ctx.R.wordScore(word) };
    s2.hand = s2.tray.concat(s2.hand);
    s2.tray = [];
    ctx.commit();
    ctx.toast('Played ' + word + ' (' + s2.staged.score + ' pts)');
  }

  function lock(ctx) {
    var app = ctx.app;
    if (!app.game || app.game.stage !== 2) return;
    var s2 = app.game.stages['2'];
    if (s2.locked || !s2.staged) return;
    var word = s2.staged.word;
    if (!app.dict.has(word) || word.length < 2 || word.length > 7) {
      ctx.toast('That word cannot be locked.', 'error');
      return;
    }
    var bestWords = app.derived.stage2BestWords;
    if (!bestWords.length) {
      ctx.toast('That word cannot be locked.', 'error');
      return;
    }
    var bonus = ctx.R.stage2Bonus(word, bestWords);
    var base = ctx.R.wordScore(word);
    s2.locked = {
      word: word,
      base: base,
      bonusType: bonus.type,
      bonus: bonus.points,
      score: base + bonus.points,
      bestWords: bestWords.slice(),
      targetBestLength: app.derived.stage2BestLength
    };
    s2.hand = s2.tray.concat(s2.hand);
    s2.tray = [];
    ctx.commit();
    ctx.toast('Locked ' + word + ' — Stage 2 score ' + s2.locked.score + ' pts');
  }

  function continueStage(ctx) {
    var app = ctx.app;
    if (!app.game || app.game.stage !== 2) return;
    if (!app.game.stages['2'].locked) return;
    app.game.stage = 3;
    ctx.commit();
    if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
  }

  return {
    render: render,
    stageWord: stageWord,
    lock: lock,
    continueStage: continueStage
  };
});
