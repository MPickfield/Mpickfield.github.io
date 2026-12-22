/*
 * Scrabble Dojo — daily summary rendering.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScrabbleDojoSummary = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MONTHS_SHORT = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
  ];

  function formatShortDate(iso) {
    var parts = String(iso || '').split('-');
    if (parts.length !== 3) return String(iso || '');
    var year = Number(parts[0]);
    var month = Number(parts[1]);
    var day = Number(parts[2]);
    if (!year || month < 1 || month > 12 || day < 1) return String(iso || '');
    return MONTHS_SHORT[month - 1] + ' ' + day + ', ' + year;
  }

  function appendWordGroup(main, labelText, items) {
    if (!items.length) return;
    var group = document.createElement('div');
    group.className = 'summary-word-group';
    var label = document.createElement('span');
    label.className = 'summary-word-label';
    label.textContent = labelText;
    var list = document.createElement('div');
    list.className = 'summary-word-list';
    items.forEach(function (item) {
      var word = item.word;
      var pill;
      if (item.missed) {
        pill = document.createElement('a');
        pill.href = 'https://scrabble.merriam.com/finder/' + word.toLowerCase();
        pill.target = '_blank';
        pill.rel = 'noopener noreferrer';
        pill.title = 'View definition for ' + word;
        pill.setAttribute(
          'aria-label',
          word + ' — view definition on Merriam-Webster'
        );
      } else {
        pill = document.createElement('span');
      }
      pill.className = 'word-chip summary-word-pill' +
        (item.missed ? ' missed-word-pill' : '') +
        (item.halved ? ' is-halved' : '');
      pill.textContent = word;
      list.appendChild(pill);
    });
    group.appendChild(label);
    group.appendChild(list);
    main.appendChild(group);
  }

  function render(ctx) {
    var app = ctx.app;
    var game = app.game;
    app.els.summaryTitle.textContent =
      'Daily challenge ' + formatShortDate(game.date);
    app.els.summaryStages.innerHTML = '';
    var details = ctx.S.summaryDetails(game, app.puzzle, ctx.R);
    [1, 2, 3].forEach(function (n) {
      var row = document.createElement('div');
      row.className = 'summary-row';
      var main = document.createElement('div');
      main.className = 'summary-row-main';
      var label = document.createElement('span');
      label.className = 'summary-label';
      label.textContent = ctx.stageTitles[n];
      main.appendChild(label);
      var detailValue = details[String(n)];
      var detailLines = Array.isArray(detailValue) ? detailValue : [detailValue];
      detailLines.forEach(function (line) {
        if (!line) return;
        var detail = document.createElement('span');
        detail.className = 'summary-detail';
        detail.textContent = line;
        main.appendChild(detail);
      });

      if (n === 1) {
        var s1 = game.stages['1'];
        var foundSet = {};
        s1.found.forEach(function (w) { foundSet[w] = true; });
        var halvedSet = {};
        s1.halvedWords.forEach(function (w) { halvedSet[w] = true; });
        var found = s1.found.slice().sort().map(function (word) {
          return { word: word, halved: !!halvedSet[word] };
        });
        var missed = app.derived.stage1Target
          .filter(function (word) { return !foundSet[word]; })
          .map(function (word) { return { word: word, missed: true }; });
        appendWordGroup(main, 'Found', found);
        appendWordGroup(main, 'Missed', missed);
      } else if (n === 2) {
        var s2 = game.stages['2'];
        if (s2.locked && s2.locked.word) {
          appendWordGroup(main, 'My word', [{ word: s2.locked.word }]);
        }
      }

      var score = document.createElement('strong');
      score.textContent = (Number(game.scores[String(n)]) || 0) + ' pts';
      row.appendChild(main);
      row.appendChild(score);
      app.els.summaryStages.appendChild(row);
    });
    var total = ctx.S.totalScore(game);
    app.els.summaryTotal.textContent = total + ' pts';
    app.els.summaryFinalLine.textContent =
      "Today's best score was " + ctx.S.bestPossibleScore(app.puzzle, app.derived, ctx.R);
  }

  return {
    formatShortDate: formatShortDate,
    render: render
  };
});
