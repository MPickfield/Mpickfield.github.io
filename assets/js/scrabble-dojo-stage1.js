/*
 * Scrabble Dojo — Stage 1 rendering and actions.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScrabbleDojoStage1 = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function mistakeLabel(s1) {
    if (s1.mistakeCount === 0) return 'No mistakes yet — one mistake allowed';
    if (s1.mistakeCount === 1) return 'Shield broken — one mistake, halved scoring';
    return 'Shield shattered — two mistakes, stage ended';
  }

  function renderMistakes(ctx, s1) {
    var container = ctx.app.els.stage1Mistakes;
    if (!container) return;
    container.innerHTML = '';
    var words = s1.mistakes || [];
    container.hidden = !words.length;
    words.forEach(function (word) {
      var pill = document.createElement('span');
      pill.className = 'mistake-pill';
      pill.title = 'Misplayed: ' + word;
      pill.setAttribute('aria-label', 'Misplayed word: ' + word);

      var x = document.createElement('span');
      x.className = 'mistake-x';
      x.setAttribute('aria-hidden', 'true');
      var icon = document.createElement('i');
      icon.className = 'fas fa-xmark';
      x.appendChild(icon);

      var text = document.createElement('span');
      text.textContent = word;

      pill.appendChild(x);
      pill.appendChild(text);
      container.appendChild(pill);
    });
  }

  function renderShield(ctx, s1) {
    var shield = ctx.app.els.stage1MistakeShield;
    if (!shield) return;
    var icon = typeof shield.querySelector === 'function' ? shield.querySelector('i') : null;
    var broken = s1.mistakeCount > 0;
    shield.classList.toggle('is-broken', broken);
    shield.classList.toggle('is-shattered', s1.mistakeCount >= 2);
    if (icon) icon.className = 'fas ' + (broken ? 'fa-shield-halved' : 'fa-shield');
    var label = mistakeLabel(s1);
    shield.setAttribute('aria-label', label);
    shield.title = label;
  }

  function animateShieldBreak(ctx) {
    var shield = ctx.app.els.stage1MistakeShield;
    if (!shield) return;
    shield.classList.remove('shield-break');
    void shield.offsetWidth;
    shield.classList.add('shield-break');
  }

  function renderWords(ctx, s1) {
    var container = ctx.app.els.stage1Words;
    container.innerHTML = '';
    if (!s1.found.length) {
      var empty = document.createElement('p');
      empty.className = 'empty-line';
      empty.textContent = 'Words you find will appear here.';
      container.appendChild(empty);
      return;
    }
    var halvedSet = {};
    s1.halvedWords.forEach(function (w) { halvedSet[w] = true; });
    var words = s1.found.slice().sort();
    words.forEach(function (word) {
      var chip = document.createElement('span');
      chip.className = 'word-chip' + (halvedSet[word] ? ' is-halved' : '');
      chip.textContent = word;
      var points = ctx.R.wordScore(word);
      chip.title = halvedSet[word]
        ? word + ' — halved value'
        : word + ' — ' + points + ' pts';
      chip.setAttribute(
        'aria-label',
        halvedSet[word] ? word + ', halved value' : word + ', ' + points + ' points'
      );
      if (halvedSet[word]) {
        var mark = document.createElement('span');
        mark.className = 'half-mark';
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = '½';
        chip.appendChild(mark);
      }
      container.appendChild(chip);
    });
  }

  function renderTrayMeta(ctx, s1) {
    var el = ctx.app.els.trayScore1;
    el.className = 'tray-score';
    if (!s1.tray.length) {
      el.textContent = '';
      return;
    }
    var word = s1.tray.join('');
    if (s1.tray.length < 2) {
      el.textContent = 'Add one more tile';
      el.classList.add('warn');
      return;
    }
    if (s1.tray.length > 2) {
      el.textContent = 'Two tiles only';
      el.classList.add('warn');
      return;
    }
    if (s1.found.indexOf(word) !== -1) {
      el.textContent = 'Already found!';
      el.classList.add('played');
      return;
    }
    el.textContent = ctx.R.wordScore(word) + ' pts';
  }

  function renderResultBreakdown(ctx, s1) {
    var listEl = ctx.app.els.stage1ResultBreakdown;
    listEl.innerHTML = '';
    var halvedSet = {};
    s1.halvedWords.forEach(function (w) { halvedSet[w] = true; });
    var words = s1.found.slice().sort();
    words.forEach(function (word) {
      var halved = !!halvedSet[word];
      var value = ctx.R.wordScore(word);

      var li = document.createElement('li');
      li.className = 'result-word-row' + (halved ? ' is-halved' : '');

      var label = document.createElement('span');
      label.className = 'result-word-label';

      var wordText = document.createElement('span');
      wordText.className = 'result-word';
      wordText.textContent = word;
      label.appendChild(wordText);

      if (halved) {
        var shield = document.createElement('span');
        shield.className = 'result-halved-shield';
        shield.setAttribute('role', 'img');
        shield.setAttribute('aria-label', 'Half points');
        shield.title = 'Half points';
        var icon = document.createElement('i');
        icon.className = 'fas fa-shield-halved';
        icon.setAttribute('aria-hidden', 'true');
        shield.appendChild(icon);
        label.appendChild(shield);
      }

      var points = document.createElement('span');
      points.className = 'result-word-points';
      points.textContent = halved ? ctx.C.formatHalfPoints(value) : value + ' pts';

      li.appendChild(label);
      li.appendChild(points);
      listEl.appendChild(li);
    });

    var total = document.createElement('li');
    total.className = 'total';
    var totalLabel = document.createElement('span');
    totalLabel.textContent = 'Stage 1 score';
    var totalValue = document.createElement('span');
    totalValue.textContent = ctx.S.stage1Breakdown(s1, ctx.R).score + ' pts';
    total.appendChild(totalLabel);
    total.appendChild(totalValue);
    listEl.appendChild(total);
  }

  function renderMissedWords(ctx, s1) {
    var foundSet = {};
    s1.found.forEach(function (w) { foundSet[w] = true; });
    var missed = ctx.app.derived.stage1Target.filter(function (w) {
      return !foundSet[w];
    });
    var container = ctx.app.els.stage1MissedList;
    container.innerHTML = '';
    ctx.app.els.stage1Missed.hidden = !missed.length;
    missed.forEach(function (word) {
      var link = document.createElement('a');
      link.className = 'word-chip missed-word-pill';
      link.href = 'https://scrabble.merriam.com/finder/' + word.toLowerCase();
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = word;
      link.title = 'View definition for ' + word;
      link.setAttribute(
        'aria-label',
        word + ' — view definition on Merriam-Webster'
      );
      container.appendChild(link);
    });
  }

  function renderResult(ctx, s1, bd) {
    ctx.app.els.stage1ResultTitle.textContent = ctx.C.stage1ResultTitle(s1, bd, {
      date: ctx.app.game.date,
      subtitles: ctx.app.stage1Subtitles,
      derived: ctx.app.derived
    });
    renderResultBreakdown(ctx, s1);
    renderMissedWords(ctx, s1);
  }

  function render(ctx) {
    var app = ctx.app;
    var s1 = app.game.stages['1'];
    var ended = !!s1.endedBy;
    var bd = ctx.S.stage1Breakdown(s1, ctx.R);

    app.els.stage1FoundCount.textContent = s1.found.length;
    app.els.stage1TotalCount.textContent = app.derived.stage1Target.length;
    app.els.stage1FoundCopy.hidden = !(s1.mistakeCount === 1 && !ended);
    renderShield(ctx, s1);
    renderMistakes(ctx, s1);
    app.els.stage1Breakdown.textContent = 'Score: ';
    var scoreValue = document.createElement('strong');
    scoreValue.textContent = bd.score;
    app.els.stage1Breakdown.appendChild(scoreValue);
    app.els.stage1Breakdown.appendChild(document.createTextNode(' pts'));

    renderWords(ctx, s1);

    app.els.stage1Play.hidden = ended;
    app.els.stage1Result.hidden = !ended;

    if (!ended) {
      ctx.ui.renderPlayArea('1', app.els.tray1, app.els.hand1, s1, ctx);
      renderTrayMeta(ctx, s1);
      app.els.btnBackspace1.disabled = !s1.tray.length;
      app.els.btnShuffle1.disabled = s1.hand.length < 2;
      app.els.btnPlay1.disabled = s1.tray.length !== 2;
      app.els.btnFinish1.disabled = false;
    } else {
      renderResult(ctx, s1, bd);
    }
  }

  function submit(ctx) {
    var app = ctx.app;
    if (!app.game || app.game.stage !== 1) return;
    var s1 = app.game.stages['1'];
    if (s1.endedBy) return;

    if (s1.tray.length < 2) {
      ctx.toast('Choose two tiles first.', 'error');
      return;
    }
    if (s1.tray.length > 2) {
      ctx.toast('Stage 1 plays exactly two letters.', 'error');
      return;
    }

    var word = s1.tray.join('');
    if (s1.found.indexOf(word) !== -1) {
      ctx.toast('Already found: ' + word);
      ctx.shakeTray();
      return;
    }

    if (!app.derived.stage1TargetSet.has(word)) {
      s1.mistakes.push(word);
      s1.mistakeCount = Math.min(2, s1.mistakeCount + 1);
      s1.halved = true;
      s1.hand = s1.tray.concat(s1.hand);
      s1.tray = [];
      if (s1.mistakeCount >= 2) {
        s1.endedBy = 'secondMistake';
        ctx.commit();
        animateShieldBreak(ctx);
      } else {
        ctx.commit();
        animateShieldBreak(ctx);
        ctx.shakeTray();
      }
      return;
    }

    s1.found.push(word);
    if (s1.halved) s1.halvedWords.push(word);
    s1.hand = s1.tray.concat(s1.hand);
    s1.tray = [];
    var points = ctx.R.wordScore(word);

    if (s1.found.length >= app.derived.stage1Target.length) {
      s1.endedBy = 'foundAll';
      ctx.commit();
      ctx.toast('All 2 letter words found!');
    } else {
      ctx.commit();
      ctx.toast(
        s1.halved
          ? 'Found ' + word + ' — halved'
          : 'Found ' + word + ' (' + points + ' pts)'
      );
    }
  }

  function end(ctx, endedBy) {
    var app = ctx.app;
    if (!app.game || app.game.stage !== 1) return;
    var s1 = app.game.stages['1'];
    if (s1.endedBy) return;
    s1.endedBy = endedBy;
    if (s1.tray.length) {
      s1.hand = s1.tray.concat(s1.hand);
      s1.tray = [];
    }
    ctx.commit();
  }

  function continueStage(ctx) {
    var app = ctx.app;
    if (!app.game || app.game.stage !== 1) return;
    if (!app.game.stages['1'].endedBy) return;
    app.game.stage = 2;
    ctx.commit();
    if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
  }

  function askFinish(ctx) {
    var app = ctx.app;
    if (!app.game || app.game.stage !== 1) return;
    if (app.game.stages['1'].endedBy) return;
    ctx.openConfirm({
      title: 'Finish Stage 1?',
      message:
        'Your current Stage 1 score will be kept and you will move on to Stage 2.',
      okLabel: 'Finish stage',
      onConfirm: function () {
        end(ctx, 'conceded');
        ctx.toast('Stage 1 finished.');
      }
    });
  }

  return {
    render: render,
    submit: submit,
    end: end,
    continueStage: continueStage,
    askFinish: askFinish
  };
});
