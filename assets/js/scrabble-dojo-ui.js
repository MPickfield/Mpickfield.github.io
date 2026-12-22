/*
 * Scrabble Dojo — shared DOM tile and play-area rendering helpers.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScrabbleDojoUI = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function create(options) {
    var app = options.app;
    var rules = options.rules;

    function makeStaticTile(letter, extraClass) {
      var tile = document.createElement('span');
      tile.className = 'tile tile-static' + (extraClass ? ' ' + extraClass : '');
      tile.setAttribute('role', 'img');
      tile.setAttribute(
        'aria-label',
        letter + ', ' + (rules.LETTER_VALUES[letter] || 0) + ' points'
      );
      var l = document.createElement('span');
      l.className = 'letter';
      l.textContent = letter;
      var v = document.createElement('span');
      v.className = 'value';
      v.textContent = rules.LETTER_VALUES[letter] || 0;
      tile.appendChild(l);
      tile.appendChild(v);
      return tile;
    }

    function makePlayableTile(letter, extraClass, onClick, label) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tile' + (extraClass ? ' ' + extraClass : '');
      btn.setAttribute(
        'aria-label',
        label || letter + ', ' + (rules.LETTER_VALUES[letter] || 0) + ' points'
      );
      var l = document.createElement('span');
      l.className = 'letter';
      l.textContent = letter;
      var v = document.createElement('span');
      v.className = 'value';
      v.textContent = rules.LETTER_VALUES[letter] || 0;
      btn.appendChild(l);
      btn.appendChild(v);
      btn.addEventListener('click', onClick);
      return btn;
    }

    function tagDragSource(el, zone, index, row, col) {
      if (!el) return;
      el.classList.add('tile-draggable');
      el.setAttribute('data-drag-zone', zone);
      if (index !== undefined && index !== null) {
        el.setAttribute('data-drag-index', String(index));
      }
      if (row !== undefined && row !== null) {
        el.setAttribute('data-drag-row', String(row));
      }
      if (col !== undefined && col !== null) {
        el.setAttribute('data-drag-col', String(col));
      }
    }

    function renderPlayArea(stageKey, trayEl, handEl, stageState, ctx) {
      trayEl.innerHTML = '';
      handEl.innerHTML = '';
      var playable = ctx.isStagePlayable(stageKey);
      stageState.tray.forEach(function (letter, idx) {
        var tile = makePlayableTile(
          letter,
          'tile-tray',
          function () { ctx.moveTrayToHand(stageKey, idx); },
          letter + ', ' + (rules.LETTER_VALUES[letter] || 0) + ' points — remove from tray'
        );
        if (playable) tagDragSource(tile, 'tray', idx);
        trayEl.appendChild(tile);
      });
      stageState.hand.forEach(function (letter, idx) {
        var tile = makePlayableTile(
          letter,
          '',
          function () { ctx.moveHandToTray(stageKey, idx); },
          letter + ', ' + (rules.LETTER_VALUES[letter] || 0) + ' points — add to tray'
        );
        if (playable) tagDragSource(tile, 'hand', idx);
        handEl.appendChild(tile);
      });
    }

    function renderBreakdown(listEl, rows) {
      listEl.innerHTML = '';
      rows.forEach(function (row) {
        var li = document.createElement('li');
        if (row.total) li.className = 'total';
        var label = document.createElement('span');
        label.textContent = row.label;
        var value = document.createElement('span');
        value.textContent = row.value;
        li.appendChild(label);
        li.appendChild(value);
        listEl.appendChild(li);
      });
    }

    return {
      makeStaticTile: makeStaticTile,
      makePlayableTile: makePlayableTile,
      tagDragSource: tagDragSource,
      renderPlayArea: renderPlayArea,
      renderBreakdown: renderBreakdown
    };
  }

  return { create: create };
});
