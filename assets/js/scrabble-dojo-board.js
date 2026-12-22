/*
 * Scrabble Dojo — Stage 3 board viewport and pointer drag controller.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScrabbleDojoBoard = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DRAG_THRESHOLD = 6;
  var LONG_PRESS_MS = 360;
  var BOARD_MAX_ZOOM = 3;
  var BOARD_INITIAL_MAX_ZOOM = 2;

  function create(options) {
    var app = options.app;
    var rules = options.rules;
    var commit = options.commit;
    var isStagePlayable = options.isStagePlayable;
    var isStage3Playable = options.isStage3Playable;

    function clampNumber(value, min, max) {
      return Math.max(min, Math.min(max, value));
    }

    function stage3FocusBounds() {
      var seed = app.puzzle && app.puzzle.stage3 ? app.puzzle.stage3.seed : null;
      var cells = [];
      if (seed && typeof seed.word === 'string' && isFinite(seed.row) && isFinite(seed.col)) {
        for (var i = 0; i < seed.word.length; i++) {
          var row = seed.row + (seed.dir === 'down' ? i : 0);
          var col = seed.col + (seed.dir === 'across' ? i : 0);
          if (row >= 0 && row < rules.BOARD_SIZE && col >= 0 && col < rules.BOARD_SIZE) {
            cells.push({ row: row, col: col });
          }
        }
      }
      var hints = app.puzzle && app.puzzle.stage3 && Array.isArray(app.puzzle.stage3.hints)
        ? app.puzzle.stage3.hints
        : [];
      hints.forEach(function (h) {
        if (
          h && isFinite(h.row) && isFinite(h.col) &&
          h.row >= 0 && h.row < rules.BOARD_SIZE && h.col >= 0 && h.col < rules.BOARD_SIZE
        ) {
          cells.push({ row: h.row, col: h.col });
        }
      });
      if (!cells.length) {
        return { minRow: 7, maxRow: 7, minCol: 7, maxCol: 7 };
      }
      var minRow = cells[0].row;
      var maxRow = cells[0].row;
      var minCol = cells[0].col;
      var maxCol = cells[0].col;
      cells.forEach(function (cell) {
        if (cell.row < minRow) minRow = cell.row;
        if (cell.row > maxRow) maxRow = cell.row;
        if (cell.col < minCol) minCol = cell.col;
        if (cell.col > maxCol) maxCol = cell.col;
      });
      return { minRow: minRow, maxRow: maxRow, minCol: minCol, maxCol: maxCol };
    }

    function measureBoardGeometry() {
      var board = app.els.board;
      if (!board || typeof board.querySelector !== 'function') return false;
      if (typeof window.getComputedStyle !== 'function') return false;
      var cell = board.querySelector('.board-cell');
      if (!cell) return false;
      var style = window.getComputedStyle(board);
      var cellSize = cell.offsetWidth || parseFloat(style.getPropertyValue('--cell')) || 28;
      var gap = parseFloat(style.columnGap || style.gap) || 2;
      var borderLeft = parseFloat(style.borderLeftWidth) || 0;
      var borderTop = parseFloat(style.borderTopWidth) || 0;
      var paddingLeft = parseFloat(style.paddingLeft) || 0;
      var paddingTop = parseFloat(style.paddingTop) || 0;
      var naturalWidth = board.offsetWidth;
      var naturalHeight = board.offsetHeight;
      if (!naturalWidth || !naturalHeight) return false;
      var v = app.boardView;
      v.cellSize = cellSize;
      v.cellPitch = cellSize + gap;
      v.contentLeft = borderLeft + paddingLeft;
      v.contentTop = borderTop + paddingTop;
      v.naturalWidth = naturalWidth;
      v.naturalHeight = naturalHeight;
      return true;
    }

    function boardFocusPoint() {
      var v = app.boardView;
      var bounds = stage3FocusBounds();
      var centerCol = (bounds.minCol + bounds.maxCol) / 2;
      var centerRow = (bounds.minRow + bounds.maxRow) / 2;
      return {
        x: v.contentLeft + centerCol * v.cellPitch + v.cellSize / 2,
        y: v.contentTop + centerRow * v.cellPitch + v.cellSize / 2
      };
    }

    function clampBoardView() {
      var v = app.boardView;
      if (!v.naturalWidth || !v.naturalHeight || !v.viewportWidth || !v.viewportHeight) return;
      var scaledWidth = v.naturalWidth * v.zoom;
      var scaledHeight = v.naturalHeight * v.zoom;
      if (scaledWidth <= v.viewportWidth) {
        v.x = (v.viewportWidth - scaledWidth) / 2;
      } else {
        v.x = clampNumber(v.x, v.viewportWidth - scaledWidth, 0);
      }
      if (scaledHeight <= v.viewportHeight) {
        v.y = (v.viewportHeight - scaledHeight) / 2;
      } else {
        v.y = clampNumber(v.y, v.viewportHeight - scaledHeight, 0);
      }
    }

    function ensureBoardSpacer() {
      var wrap = app.els.boardWrap;
      if (!wrap) return null;
      if (app.boardSpacer && app.boardSpacer.parentNode === wrap) return app.boardSpacer;
      var doc = wrap.ownerDocument || (typeof document !== 'undefined' ? document : null);
      if (!doc) return null;
      var spacer = doc.createElement('div');
      spacer.className = 'board-spacer';
      spacer.setAttribute('aria-hidden', 'true');
      wrap.insertBefore(spacer, wrap.firstChild);
      app.boardSpacer = spacer;
      return spacer;
    }

    function syncViewFromScroll() {
      var wrap = app.els.boardWrap;
      var v = app.boardView;
      if (!wrap || typeof wrap.scrollLeft !== 'number') return;
      if (!wrap.scrollWidth && !wrap.scrollHeight) return;
      v.x = -wrap.scrollLeft;
      v.y = -wrap.scrollTop;
    }

    function bindBoardScroll() {
      var wrap = app.els.boardWrap;
      if (!wrap || wrap._dojoScrollBound) return;
      if (typeof wrap.addEventListener !== 'function') return;
      wrap.addEventListener('scroll', function () {
        var v = app.boardView;
        if (!v.initialized) return;
        syncViewFromScroll();
      }, { passive: true });
      wrap._dojoScrollBound = true;
    }

    function applyBoardView() {
      var board = app.els.board;
      if (!board) return;
      var v = app.boardView;
      board.style.transform = 'scale(' + v.zoom.toFixed(4) + ')';
      var spacer = ensureBoardSpacer();
      if (spacer) {
        spacer.style.width = Math.max(1, v.naturalWidth * v.zoom).toFixed(2) + 'px';
        spacer.style.height = Math.max(1, v.naturalHeight * v.zoom).toFixed(2) + 'px';
      }
      var wrap = app.els.boardWrap;
      if (wrap) {
        wrap.scrollLeft = Math.max(0, -v.x);
        wrap.scrollTop = Math.max(0, -v.y);
      }
    }

    function layoutBoardView(reset) {
      var wrap = app.els.boardWrap;
      var board = app.els.board;
      if (!wrap || !board || !app.puzzle || !app.game || app.game.stage !== 3) return;
      if (!app.els.stage3 || app.els.stage3.hidden) return;
      var parent = wrap.parentElement;
      var available = wrap.clientWidth;
      if (parent && typeof window.getComputedStyle === 'function') {
        var pcs = window.getComputedStyle(parent);
        available =
          parent.clientWidth -
          (parseFloat(pcs.paddingLeft) || 0) -
          (parseFloat(pcs.paddingRight) || 0);
      }
      if (!available || available < 1) available = 280;
      if (!measureBoardGeometry()) return;
      bindBoardScroll();

      var v = app.boardView;
      var oldWidth = v.viewportWidth;
      var oldHeight = v.viewportHeight;
      var gap = v.cellPitch - v.cellSize;
      var sevenSpan = 7 * v.cellSize + 6 * gap;
      var contentAvailable = Math.max(1, available - 2);
      var fitSeven = contentAvailable / sevenSpan;
      var initial = clampNumber(fitSeven, 0.5, BOARD_INITIAL_MAX_ZOOM);
      var viewportWidth = Math.min(available, sevenSpan * initial + 2);
      var viewportHeight = viewportWidth;

      v.viewportWidth = viewportWidth;
      v.viewportHeight = viewportHeight;
      v.minZoom = Math.min(viewportWidth / v.naturalWidth, viewportHeight / v.naturalHeight);
      v.maxZoom = BOARD_MAX_ZOOM;
      v.initialZoom = clampNumber(initial, v.minZoom, v.maxZoom);

      wrap.style.width = viewportWidth.toFixed(2) + 'px';
      wrap.style.height = viewportHeight.toFixed(2) + 'px';

      if (!v.initialized || reset) {
        v.zoom = v.initialZoom;
        var focus = boardFocusPoint();
        v.x = viewportWidth / 2 - focus.x * v.zoom;
        v.y = viewportHeight / 2 - focus.y * v.zoom;
        v.initialized = true;
      } else {
        if (oldWidth && oldHeight) {
          v.x += (viewportWidth - oldWidth) / 2;
          v.y += (viewportHeight - oldHeight) / 2;
        }
        v.zoom = clampNumber(v.zoom, v.minZoom, v.maxZoom);
      }
      clampBoardView();
      applyBoardView();
    }

    function zoomBoardAt(clientX, clientY, factor) {
      var wrap = app.els.boardWrap;
      if (!wrap) return;
      if (!app.boardView.initialized) layoutBoardView(false);
      var v = app.boardView;
      if (!v.initialized) return;
      syncViewFromScroll();
      var rect = wrap.getBoundingClientRect();
      var px = clientX - rect.left;
      var py = clientY - rect.top;
      if (!isFinite(px) || !isFinite(py)) {
        px = v.viewportWidth / 2;
        py = v.viewportHeight / 2;
      }
      var oldZoom = v.zoom;
      var nextZoom = clampNumber(oldZoom * factor, v.minZoom, v.maxZoom);
      if (nextZoom === oldZoom) return;
      var naturalX = (px - v.x) / oldZoom;
      var naturalY = (py - v.y) / oldZoom;
      v.zoom = nextZoom;
      v.x = px - naturalX * nextZoom;
      v.y = py - naturalY * nextZoom;
      clampBoardView();
      applyBoardView();
    }

    function zoomBoardCenter(factor) {
      var wrap = app.els.boardWrap;
      if (!wrap) return;
      var rect = wrap.getBoundingClientRect();
      zoomBoardAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
    }

    function ensureBoardCellVisible(cell) {
      var v = app.boardView;
      if (!v.initialized || !cell) return;
      syncViewFromScroll();
      var row = parseInt(cell.getAttribute('data-row'), 10);
      var col = parseInt(cell.getAttribute('data-col'), 10);
      if (!isFinite(row) || !isFinite(col)) return;
      var left = v.x + (v.contentLeft + col * v.cellPitch) * v.zoom;
      var top = v.y + (v.contentTop + row * v.cellPitch) * v.zoom;
      var size = v.cellSize * v.zoom;
      var margin = 4;
      if (left < margin) v.x += margin - left;
      else if (left + size > v.viewportWidth - margin) {
        v.x -= left + size - (v.viewportWidth - margin);
      }
      if (top < margin) v.y += margin - top;
      else if (top + size > v.viewportHeight - margin) {
        v.y -= top + size - (v.viewportHeight - margin);
      }
      clampBoardView();
      applyBoardView();
    }

    function panBoardBy(dx, dy) {
      var v = app.boardView;
      if (!v.initialized) return;
      v.x += dx;
      v.y += dy;
      clampBoardView();
      applyBoardView();
    }

    function dragMetaForTarget(target) {
      if (!target || typeof target.closest !== 'function') return null;
      var node = target.closest('[data-drag-zone]');
      if (!node) return null;
      var zone = node.getAttribute('data-drag-zone');
      if (zone === 'board') {
        var row = parseInt(node.getAttribute('data-drag-row'), 10);
        var col = parseInt(node.getAttribute('data-drag-col'), 10);
        if (!isFinite(row) || !isFinite(col)) return null;
        return { el: node, zone: zone, row: row, col: col };
      }
      var index = parseInt(node.getAttribute('data-drag-index'), 10);
      if (!isFinite(index)) return null;
      return { el: node, zone: zone, index: index };
    }

    function findPlacementIndex(row, col) {
      if (!app.game || !app.game.stages || !app.game.stages['3']) return -1;
      var placements = app.game.stages['3'].placements || [];
      for (var i = 0; i < placements.length; i++) {
        if (placements[i].row === row && placements[i].col === col) return i;
      }
      return -1;
    }

    function canStartDrag(meta) {
      if (!app.game || app.game.status !== 'active' || !meta) return false;
      if (meta.zone === 'tray' || meta.zone === 'hand') {
        return isStagePlayable(String(app.game.stage));
      }
      if (meta.zone === 'rack' || meta.zone === 'board') return isStage3Playable();
      return false;
    }

    function letterForDragMeta(meta) {
      if (!app.game || !meta) return null;
      if (meta.zone === 'board') {
        var idx = findPlacementIndex(meta.row, meta.col);
        if (idx === -1) return null;
        return app.game.stages['3'].placements[idx].letter;
      }
      var stageKey = meta.zone === 'rack' ? '3' : String(app.game.stage);
      var s = app.game.stages[stageKey];
      if (!s) return null;
      var arr = meta.zone === 'tray' ? s.tray : meta.zone === 'hand' ? s.hand : s.rack;
      if (!arr || meta.index < 0 || meta.index >= arr.length) return null;
      return arr[meta.index];
    }

    function listZoneAllowed(sourceZone, targetZone) {
      if (targetZone === 'tray' || targetZone === 'hand') {
        return (
          (sourceZone === 'tray' || sourceZone === 'hand') &&
          isStagePlayable(String(app.game.stage))
        );
      }
      if (targetZone === 'rack') {
        return (sourceZone === 'rack' || sourceZone === 'board') && isStage3Playable();
      }
      return false;
    }

    function computeInsertionIndex(container, x, y, sourceEl) {
      var all = Array.prototype.slice.call(container.querySelectorAll('[data-drag-zone]'));
      var tiles = all.filter(function (tile) { return tile !== sourceEl; });
      if (!tiles.length) return 0;

      var rows = [];
      tiles.forEach(function (tile, index) {
        var rect = tile.getBoundingClientRect();
        var row = null;
        for (var i = 0; i < rows.length; i++) {
          if (Math.abs(rows[i].top - rect.top) < Math.max(8, rect.height / 2)) {
            row = rows[i];
            break;
          }
        }
        if (!row) {
          row = { top: rect.top, bottom: rect.bottom, items: [] };
          rows.push(row);
        }
        row.top = Math.min(row.top, rect.top);
        row.bottom = Math.max(row.bottom, rect.bottom);
        row.items.push({ index: index, rect: rect });
      });
      rows.sort(function (a, b) { return a.top - b.top; });
      if (y < rows[0].top) return 0;
      if (y > rows[rows.length - 1].bottom) return tiles.length;

      var bestRow = rows[0];
      var bestDist = Infinity;
      rows.forEach(function (row) {
        var dist = y < row.top ? row.top - y : y > row.bottom ? y - row.bottom : 0;
        if (dist < bestDist) {
          bestDist = dist;
          bestRow = row;
        }
      });

      var count = 0;
      bestRow.items.forEach(function (item) {
        if (x > item.rect.left + item.rect.width / 2) count++;
      });
      var base = bestRow.items.length ? bestRow.items[0].index : 0;
      return Math.min(tiles.length, base + count);
    }

    function clearDropTarget(drag) {
      if (!drag) return;
      if (drag.placeholder && drag.placeholder.parentNode) {
        drag.placeholder.parentNode.removeChild(drag.placeholder);
      }
      drag.placeholder = null;
      drag.placeholderContainer = null;
      drag.placeholderIndex = null;
      var target = drag.target;
      if (target) {
        if (target.kind === 'list' && target.container) {
          target.container.classList.remove('is-drop-target');
        } else if (target.cellEl) {
          target.cellEl.classList.remove('is-drop-target');
          target.cellEl.classList.remove('is-drop-invalid');
        }
      }
      drag.target = null;
    }

    function makeDragGhost(letter, width, height) {
      var ghost = document.createElement('div');
      ghost.className = 'tile drag-ghost';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.width = width + 'px';
      ghost.style.height = height + 'px';
      var l = document.createElement('span');
      l.className = 'letter';
      l.textContent = letter;
      var v = document.createElement('span');
      v.className = 'value';
      v.textContent = rules.LETTER_VALUES[letter] || 0;
      ghost.appendChild(l);
      ghost.appendChild(v);
      return ghost;
    }

    function updateDragPosition(clientX, clientY) {
      var drag = app.drag;
      if (!drag || !drag.ghost) return;
      drag.ghost.style.transform =
        'translate(' + (clientX - drag.offsetX).toFixed(1) + 'px, ' +
        (clientY - drag.offsetY).toFixed(1) + 'px)';
    }

    function updateDragTarget(clientX, clientY) {
      var drag = app.drag;
      if (!drag) return;
      clearDropTarget(drag);
      var el = document.elementFromPoint(clientX, clientY);
      if (!el) return;

      var listEl = el.closest ? el.closest('[data-drop-zone]') : null;
      if (listEl) {
        var zone = listEl.getAttribute('data-drop-zone');
        if (listZoneAllowed(drag.meta.zone, zone)) {
          var index = computeInsertionIndex(listEl, clientX, clientY, drag.sourceEl);
          drag.target = { kind: 'list', zone: zone, container: listEl, index: index };
          listEl.classList.add('is-drop-target');
          var placeholder = document.createElement('div');
          placeholder.className = 'tile-placeholder';
          placeholder.setAttribute('aria-hidden', 'true');
          placeholder.style.width = drag.width + 'px';
          placeholder.style.height = drag.height + 'px';
          var tiles = Array.prototype.slice
            .call(listEl.querySelectorAll('[data-drag-zone]'))
            .filter(function (tile) { return tile !== drag.sourceEl; });
          listEl.insertBefore(placeholder, tiles[index] || null);
          drag.placeholder = placeholder;
          drag.placeholderContainer = listEl;
          drag.placeholderIndex = index;
        }
        return;
      }

      var cell = el.closest ? el.closest('.board-cell') : null;
      if (
        cell &&
        app.els.boardWrap &&
        app.els.boardWrap.contains(cell) &&
        (drag.meta.zone === 'rack' || drag.meta.zone === 'board') &&
        isStage3Playable()
      ) {
        var row = parseInt(cell.getAttribute('data-row'), 10);
        var col = parseInt(cell.getAttribute('data-col'), 10);
        if (!isFinite(row) || !isFinite(col)) return;
        var same = drag.meta.zone === 'board' && drag.meta.row === row && drag.meta.col === col;
        var empty = cell.classList.contains('is-empty');
        var target = {
          kind: 'board',
          row: row,
          col: col,
          cellEl: cell,
          valid: same || empty
        };
        drag.target = target;
        cell.classList.add(target.valid ? 'is-drop-target' : 'is-drop-invalid');
      }
    }

    function startTileDrag(pointerId, clientX, clientY, sourceEl, meta) {
      if (app.drag || !canStartDrag(meta)) return;
      var letter = letterForDragMeta(meta);
      if (!letter) return;
      var rect = sourceEl.getBoundingClientRect();
      var ghost = makeDragGhost(letter, rect.width, rect.height);
      document.body.appendChild(ghost);
      try {
        sourceEl.setPointerCapture(pointerId);
      } catch (err) {
        // Pointer capture is best-effort on older browsers.
      }
      sourceEl.classList.add('is-drag-source');
      app.drag = {
        pointerId: pointerId,
        sourceEl: sourceEl,
        meta: meta,
        letter: letter,
        ghost: ghost,
        offsetX: clientX - rect.left,
        offsetY: clientY - rect.top,
        width: rect.width,
        height: rect.height,
        target: null,
        placeholder: null,
        placeholderContainer: null,
        placeholderIndex: null
      };
      document.body.classList.add('is-tile-dragging');
      app.suppressClickUntil = Date.now() + 350;
      updateDragPosition(clientX, clientY);
      updateDragTarget(clientX, clientY);
    }

    function cleanupTileDrag(drag) {
      if (!drag) return;
      clearDropTarget(drag);
      if (drag.sourceEl) {
        drag.sourceEl.classList.remove('is-drag-source');
        try {
          drag.sourceEl.releasePointerCapture(drag.pointerId);
        } catch (err) {
          // Pointer capture may already be released.
        }
      }
      if (drag.ghost && drag.ghost.parentNode) {
        drag.ghost.parentNode.removeChild(drag.ghost);
      }
      document.body.classList.remove('is-tile-dragging');
      app.drag = null;
    }

    function cancelTileDrag() {
      var drag = app.drag;
      if (!drag) return;
      cleanupTileDrag(drag);
    }

    function applyDragDrop(drag) {
      if (!drag || !drag.target || !app.game) return false;
      var meta = drag.meta;
      var target = drag.target;
      var s3 = app.game.stages['3'];

      if (meta.zone === 'tray' || meta.zone === 'hand') {
        var stageKey = String(app.game.stage);
        if (!isStagePlayable(stageKey)) return false;
        if (target.kind !== 'list' || (target.zone !== 'tray' && target.zone !== 'hand')) {
          return false;
        }
        var s = app.game.stages[stageKey];
        var src = meta.zone === 'tray' ? s.tray : s.hand;
        var dst = target.zone === 'tray' ? s.tray : s.hand;
        if (meta.index < 0 || meta.index >= src.length) return false;
        if (src === dst && target.index === meta.index) return false;
        var letter = src.splice(meta.index, 1)[0];
        dst.splice(Math.max(0, Math.min(target.index, dst.length)), 0, letter);
        return true;
      }

      if (meta.zone === 'rack') {
        if (!isStage3Playable() || !s3) return false;
        if (target.kind === 'list' && target.zone === 'rack') {
          if (meta.index < 0 || meta.index >= s3.rack.length) return false;
          if (target.index === meta.index) return false;
          var rackLetter = s3.rack.splice(meta.index, 1)[0];
          s3.rack.splice(Math.max(0, Math.min(target.index, s3.rack.length)), 0, rackLetter);
          return true;
        }
        if (target.kind === 'board' && target.valid) {
          if (meta.index < 0 || meta.index >= s3.rack.length) return false;
          var placedLetter = s3.rack.splice(meta.index, 1)[0];
          s3.placements.push({ row: target.row, col: target.col, letter: placedLetter });
          return true;
        }
        return false;
      }

      if (meta.zone === 'board') {
        if (!isStage3Playable() || !s3) return false;
        var placementIndex = findPlacementIndex(meta.row, meta.col);
        if (placementIndex === -1) return false;
        if (target.kind === 'board' && target.valid) {
          if (target.row === meta.row && target.col === meta.col) return false;
          s3.placements[placementIndex].row = target.row;
          s3.placements[placementIndex].col = target.col;
          return true;
        }
        if (target.kind === 'list' && target.zone === 'rack') {
          var placement = s3.placements.splice(placementIndex, 1)[0];
          var rackIndex = Math.max(0, Math.min(target.index, s3.rack.length));
          s3.rack.splice(rackIndex, 0, placement.letter);
          return true;
        }
        return false;
      }

      return false;
    }

    function endTileDrag(pointerId) {
      var drag = app.drag;
      if (!drag) return;
      if (pointerId !== undefined && drag.pointerId !== pointerId) return;
      var changed = applyDragDrop(drag);
      cleanupTileDrag(drag);
      if (changed) {
        app.selectedRackIndex = null;
        app.suppressClickUntil = Date.now() + 350;
        commit();
      }
    }

    function cancelDragPending() {
      if (!app.dragPending) return;
      if (app.dragPending.timer) clearTimeout(app.dragPending.timer);
      app.dragPending = null;
    }

    function onListPointerDown(e) {
      if (e.button !== undefined && e.button !== 0) return;
      if (app.drag || app.dragPending) return;
      var meta = dragMetaForTarget(e.target);
      if (!meta || meta.zone === 'board') return;
      if (!canStartDrag(meta)) return;
      app.dragPending = {
        pointerId: e.pointerId,
        sourceEl: meta.el,
        meta: meta,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        longPress: false,
        timer: null,
        pointerType: e.pointerType,
        board: false
      };
    }

    function startPinch() {
      var ids = Object.keys(app.boardPointers).map(function (id) { return Number(id); });
      if (ids.length < 2) return;
      if (!app.boardView.initialized) layoutBoardView(false);
      var v = app.boardView;
      if (!v.initialized) return;
      var p1 = app.boardPointers[ids[0]];
      var p2 = app.boardPointers[ids[1]];
      if (!p1 || !p2) return;
      var wrap = app.els.boardWrap;
      var rect = wrap.getBoundingClientRect();
      var midX = (p1.x + p2.x) / 2 - rect.left;
      var midY = (p1.y + p2.y) / 2 - rect.top;
      var dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      if (!dist) return;
      app.pinch = {
        ids: [ids[0], ids[1]],
        startDist: dist,
        startZoom: v.zoom,
        naturalX: (midX - v.x) / v.zoom,
        naturalY: (midY - v.y) / v.zoom
      };
      app.suppressClickUntil = Date.now() + 350;
    }

    function updatePinch() {
      var pinch = app.pinch;
      var v = app.boardView;
      if (!pinch || !v.initialized) return;
      var p1 = app.boardPointers[pinch.ids[0]];
      var p2 = app.boardPointers[pinch.ids[1]];
      if (!p1 || !p2) return;
      var wrap = app.els.boardWrap;
      var rect = wrap.getBoundingClientRect();
      var midX = (p1.x + p2.x) / 2 - rect.left;
      var midY = (p1.y + p2.y) / 2 - rect.top;
      var dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      if (!dist) return;
      var nextZoom = clampNumber(pinch.startZoom * (dist / pinch.startDist), v.minZoom, v.maxZoom);
      v.zoom = nextZoom;
      v.x = midX - pinch.naturalX * nextZoom;
      v.y = midY - pinch.naturalY * nextZoom;
      clampBoardView();
      applyBoardView();
    }

    function onBoardPointerDown(e) {
      if (e.button !== undefined && e.button !== 0) return;
      if (!app.game || app.game.stage !== 3 || app.els.stage3.hidden) return;
      if (!app.boardView.initialized) layoutBoardView(false);
      app.boardPointers[e.pointerId] = {
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY
      };
      var ids = Object.keys(app.boardPointers);
      if (ids.length >= 2) {
        cancelDragPending();
        cancelTileDrag();
        app.boardPan = null;
        startPinch();
        return;
      }
      if (app.drag || app.dragPending) return;

      var touchLike = e.pointerType === 'touch' || e.pointerType === 'pen';
      var meta = dragMetaForTarget(e.target);
      if (meta && meta.zone === 'board' && canStartDrag(meta)) {
        var pending = {
          pointerId: e.pointerId,
          sourceEl: meta.el,
          meta: meta,
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          longPress: touchLike,
          timer: null,
          pointerType: e.pointerType,
          board: true
        };
        app.dragPending = pending;
        if (touchLike) {
          pending.timer = setTimeout(function () {
            if (app.dragPending !== pending) return;
            if (!app.boardPointers[pending.pointerId]) return;
            app.dragPending = null;
            startTileDrag(
              pending.pointerId,
              pending.lastX,
              pending.lastY,
              pending.sourceEl,
              pending.meta
            );
          }, LONG_PRESS_MS);
        }
      } else if (!touchLike) {
        app.boardPan = {
          pointerId: e.pointerId,
          lastX: e.clientX,
          lastY: e.clientY,
          startX: e.clientX,
          startY: e.clientY,
          moved: false
        };
      }
    }

    function onPointerMove(e) {
      if (app.boardPointers[e.pointerId]) {
        app.boardPointers[e.pointerId].x = e.clientX;
        app.boardPointers[e.pointerId].y = e.clientY;
      }

      if (app.pinch && app.pinch.ids.indexOf(e.pointerId) !== -1) {
        e.preventDefault();
        updatePinch();
        return;
      }

      if (app.drag && app.drag.pointerId === e.pointerId) {
        e.preventDefault();
        updateDragPosition(e.clientX, e.clientY);
        updateDragTarget(e.clientX, e.clientY);
        return;
      }

      if (app.dragPending && app.dragPending.pointerId === e.pointerId) {
        var pending = app.dragPending;
        pending.lastX = e.clientX;
        pending.lastY = e.clientY;
        var dx = e.clientX - pending.startX;
        var dy = e.clientY - pending.startY;
        if (Math.hypot(dx, dy) >= DRAG_THRESHOLD) {
          if (pending.longPress && pending.timer) {
            clearTimeout(pending.timer);
            app.dragPending = null;
            if (pending.pointerType === 'mouse') {
              app.boardPan = {
                pointerId: pending.pointerId,
                lastX: e.clientX,
                lastY: e.clientY,
                startX: pending.startX,
                startY: pending.startY,
                moved: true
              };
              panBoardBy(dx, dy);
              app.suppressClickUntil = Date.now() + 350;
              e.preventDefault();
            }
          } else {
            app.dragPending = null;
            startTileDrag(
              pending.pointerId,
              e.clientX,
              e.clientY,
              pending.sourceEl,
              pending.meta
            );
            e.preventDefault();
          }
        }
        return;
      }

      if (app.boardPan && app.boardPan.pointerId === e.pointerId) {
        var pan = app.boardPan;
        var moveX = e.clientX - pan.lastX;
        var moveY = e.clientY - pan.lastY;
        if (
          !pan.moved &&
          Math.hypot(e.clientX - pan.startX, e.clientY - pan.startY) < DRAG_THRESHOLD
        ) {
          return;
        }
        pan.moved = true;
        pan.lastX = e.clientX;
        pan.lastY = e.clientY;
        app.suppressClickUntil = Date.now() + 350;
        panBoardBy(moveX, moveY);
        e.preventDefault();
      }
    }

    function onPointerUp(e) {
      if (app.pinch && app.pinch.ids.indexOf(e.pointerId) !== -1) {
        delete app.boardPointers[e.pointerId];
        app.pinch = null;
        app.suppressClickUntil = Date.now() + 350;
        var remaining = Object.keys(app.boardPointers);
        if (remaining.length === 1) {
          var p = app.boardPointers[remaining[0]];
          app.boardPan = {
            pointerId: Number(remaining[0]),
            lastX: p.x,
            lastY: p.y,
            startX: p.x,
            startY: p.y,
            moved: true
          };
        }
        return;
      }

      if (app.drag && app.drag.pointerId === e.pointerId) {
        endTileDrag(e.pointerId);
        delete app.boardPointers[e.pointerId];
        return;
      }

      if (app.dragPending && app.dragPending.pointerId === e.pointerId) {
        cancelDragPending();
        delete app.boardPointers[e.pointerId];
        return;
      }

      if (app.boardPan && app.boardPan.pointerId === e.pointerId) {
        delete app.boardPointers[e.pointerId];
        app.boardPan = null;
        return;
      }

      delete app.boardPointers[e.pointerId];
    }

    function onPointerCancel(e) {
      if (app.drag && app.drag.pointerId === e.pointerId) cancelTileDrag();
      if (app.dragPending && app.dragPending.pointerId === e.pointerId) cancelDragPending();
      if (app.boardPan && app.boardPan.pointerId === e.pointerId) app.boardPan = null;
      if (app.pinch && app.pinch.ids.indexOf(e.pointerId) !== -1) app.pinch = null;
      delete app.boardPointers[e.pointerId];
    }

    function onClickCapture(e) {
      if (Date.now() >= app.suppressClickUntil) return;
      e.preventDefault();
      e.stopPropagation();
      app.suppressClickUntil = 0;
    }

    function onBoardResize() {
      if (!app.game || app.game.stage !== 3 || app.els.stage3.hidden) return;
      layoutBoardView(false);
    }

    return {
      clampNumber: clampNumber,
      stage3FocusBounds: stage3FocusBounds,
      computeInsertionIndex: computeInsertionIndex,
      layoutBoardView: layoutBoardView,
      zoomBoardAt: zoomBoardAt,
      zoomBoardCenter: zoomBoardCenter,
      ensureBoardCellVisible: ensureBoardCellVisible,
      panBoardBy: panBoardBy,
      dragMetaForTarget: dragMetaForTarget,
      canStartDrag: canStartDrag,
      listZoneAllowed: listZoneAllowed,
      applyDragDrop: applyDragDrop,
      cancelTileDrag: cancelTileDrag,
      cancelDragPending: cancelDragPending,
      onListPointerDown: onListPointerDown,
      onBoardPointerDown: onBoardPointerDown,
      onPointerMove: onPointerMove,
      onPointerUp: onPointerUp,
      onPointerCancel: onPointerCancel,
      onClickCapture: onClickCapture,
      onBoardResize: onBoardResize
    };
  }

  return {
    create: create,
    BOARD_MAX_ZOOM: BOARD_MAX_ZOOM
  };
});
