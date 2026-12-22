(function () {
  'use strict';

  var R = window.ScrabbleRules;
  var S = window.ScrabbleDojoState;
  var C = window.ScrabbleDojoCopy;
  var STORAGE_KEY = 'dojo.daily.v2';
  var STORAGE_VERSION = S.STORAGE_VERSION;
  var STAGE_TITLES = {
    1: 'Two-twos my word',
    2: 'Highest-value word',
    3: 'Best play on the board'
  };
  function withVersion(url, version) {
    if (!version) return url;
    return url + (url.indexOf('?') === -1 ? '?' : '&') + 'v=' + encodeURIComponent(version);
  }

  var cfg = window.DOJO_CONFIG || {};
  var dictionaryUrl = withVersion(cfg.dictionaryUrl || '/assets/data/dictionary.txt', cfg.version);
  var puzzlesUrl = withVersion(
    cfg.dailyPuzzlesUrl || '/assets/data/daily-puzzles.json',
    cfg.version
  );
  var subtitlesUrl = withVersion(
    cfg.stage1SubtitlesUrl || '/assets/data/stage1-subtitles.json',
    cfg.version
  );

  var app = {
    dict: null,
    wordList: [],
    twoLetterWords: [],
    puzzles: null,
    stage1Subtitles: null,
    puzzle: null,
    today: null,
    derived: null,
    game: null,
    ready: false,
    pendingConfirm: null,
    toastTimer: null,
    selectedRackIndex: null,
    drag: null,
    dragPending: null,
    boardPointers: {},
    boardPan: null,
    pinch: null,
    suppressClickUntil: 0,
    boardView: {
      initialized: false,
      zoom: 1,
      x: 0,
      y: 0,
      naturalWidth: 0,
      naturalHeight: 0,
      viewportWidth: 0,
      viewportHeight: 0,
      cellSize: 0,
      cellPitch: 0,
      contentLeft: 0,
      contentTop: 0,
      minZoom: 0.5,
      maxZoom: window.ScrabbleDojoBoard.BOARD_MAX_ZOOM,
      initialZoom: 1
    },
    els: {}
  };

  var board = window.ScrabbleDojoBoard.create({
    app: app,
    rules: R,
    commit: commit,
    isStagePlayable: isStagePlayable,
    isStage3Playable: isStage3Playable
  });
  var layoutBoardView = board.layoutBoardView;
  var zoomBoardCenter = board.zoomBoardCenter;
  var ensureBoardCellVisible = board.ensureBoardCellVisible;
  var onListPointerDown = board.onListPointerDown;
  var onBoardPointerDown = board.onBoardPointerDown;
  var onPointerMove = board.onPointerMove;
  var onPointerUp = board.onPointerUp;
  var onPointerCancel = board.onPointerCancel;
  var onClickCapture = board.onClickCapture;
  var onBoardResize = board.onBoardResize;

  var UI = window.ScrabbleDojoUI;
  var Stage1 = window.ScrabbleDojoStage1;
  var Stage2 = window.ScrabbleDojoStage2;
  var Stage3 = window.ScrabbleDojoStage3;
  var Summary = window.ScrabbleDojoSummary;

  var ui = UI.create({ app: app, rules: R });
  var ctx = {
    app: app,
    R: R,
    S: S,
    C: C,
    ui: ui,
    board: board,
    stageTitles: STAGE_TITLES,
    commit: commit,
    render: render,
    toast: toast,
    shakeElement: shakeElement,
    shakeTray: shakeTray,
    openConfirm: openConfirm,
    isStagePlayable: isStagePlayable,
    moveHandToTray: moveHandToTray,
    moveTrayToHand: moveTrayToHand,
    shuffleArray: shuffleArray
  };

  function renderStage1() { Stage1.render(ctx); }
  function submitStage1() { Stage1.submit(ctx); }
  function askFinishStage1() { Stage1.askFinish(ctx); }
  function continueStage1() { Stage1.continueStage(ctx); }

  function renderStage2() { Stage2.render(ctx); }
  function stageStage2() { Stage2.stageWord(ctx); }
  function lockStage2() { Stage2.lock(ctx); }
  function continueStage2() { Stage2.continueStage(ctx); }

  function renderStage3() { Stage3.render(ctx); }
  function isStage3Playable() { return Stage3.isPlayable(ctx); }
  function selectRackTile(index) { Stage3.selectRackTile(ctx, index); }
  function selectRackLetter(letter) { Stage3.selectRackLetter(ctx, letter); }
  function onBoardCellClick(row, col) { Stage3.onBoardCellClick(ctx, row, col); }
  function removeStage3PlacementAt(row, col) { Stage3.removePlacementAt(ctx, row, col); }
  function backspaceStage3() { Stage3.backspace(ctx); }
  function clearStage3Placements() { Stage3.clearPlacements(ctx); }
  function shuffleStage3Rack() { Stage3.shuffleRack(ctx); }
  function lockStage3() { Stage3.lock(ctx); }
  function continueStage3Round() { Stage3.continueRound(ctx); }
  function askGiveUpStage3() { Stage3.askGiveUp(ctx); }

  function renderSummary() { Summary.render(ctx); }

  function byId(id) {
    return document.getElementById(id);
  }

  function todayDate() {
    var d = new Date();
    var m = ('0' + (d.getMonth() + 1)).slice(-2);
    var day = ('0' + d.getDate()).slice(-2);
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function shuffleArray(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  function fetchText(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    });
  }

  async function fetchTextWithRetry(url) {
    try {
      return await fetchText(url);
    } catch (err) {
      var retryUrl = url + (url.indexOf('?') === -1 ? '?' : '&') + '_=' + Date.now();
      return await fetchText(retryUrl);
    }
  }

  async function loadDictionary() {
    var text = await fetchTextWithRetry(dictionaryUrl);
    var words = text
      .split(/\r?\n/)
      .map(function (w) { return w.trim().toUpperCase(); })
      .filter(function (w) { return w.length >= 2 && w.length <= 12 && /^[A-Z]+$/.test(w); });
    var seen = {};
    var unique = [];
    words.forEach(function (w) {
      if (!seen[w]) {
        seen[w] = true;
        unique.push(w);
      }
    });
    app.wordList = unique;
    app.dict = new Set(unique);
    app.twoLetterWords = unique.filter(function (w) { return w.length === 2; });
    R.setDictionary(app.dict);
  }

  async function loadPuzzles() {
    var text = await fetchTextWithRetry(puzzlesUrl);
    var data = JSON.parse(text);
    if (!data || typeof data !== 'object' || !data.days || typeof data.days !== 'object') {
      throw new Error('Invalid puzzle schedule');
    }
    app.puzzles = data;
  }

  async function loadStage1Subtitles() {
    var text = await fetchTextWithRetry(subtitlesUrl);
    var data = JSON.parse(text);
    if (!data || typeof data !== 'object' || !data.words || typeof data.words !== 'object') {
      throw new Error('Invalid stage 1 subtitles');
    }
    app.stage1Subtitles = data;
  }

  function normalizePuzzle(day) {
    return S.normalizePuzzle(day, R);
  }

  function computeDerived(puzzle) {
    return S.computeDerived(puzzle, app.wordList, app.twoLetterWords, R);
  }

  function createNewGame(date) {
    return S.createNewGame(date, app.derived);
  }

  function loadSavedGame() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== STORAGE_VERSION) return null;
      return parsed;
    } catch (err) {
      return null;
    }
  }

  function saveState() {
    if (!app.game) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(app.game));
    } catch (err) {
      return;
    }
  }

  function normalizeSavedGame(saved) {
    return S.normalizeSavedGame(saved, {
      date: app.today,
      derived: app.derived,
      dict: app.dict,
      rules: R
    });
  }

  function syncScores() {
    S.syncScores(app.game, R);
  }

  function totalScore() {
    return S.totalScore(app.game);
  }

  function overallProgress() {
    return S.overallProgress(app.game, app.derived);
  }

  function renderStageBar() {
    var game = app.game;
    app.els.stageNumber.textContent = game.stage;
    app.els.stageLabel.textContent = STAGE_TITLES[game.stage];
    app.els.stageScore.textContent = Number(game.scores[String(game.stage)]) || 0;
    app.els.dailyTotal.textContent = totalScore();
    app.els.progressFill.style.width = (overallProgress() * 100).toFixed(1) + '%';
  }

  function render() {
    if (!app.ready || !app.game) return;
    syncScores();
    var game = app.game;
    if (game.status === 'complete') {
      app.els.stageBar.hidden = true;
      app.els.stage1.hidden = true;
      app.els.stage2.hidden = true;
      app.els.stage3.hidden = true;
      app.els.dailySummary.hidden = false;
      renderSummary();
      return;
    }
    app.els.dailySummary.hidden = true;
    app.els.stageBar.hidden = false;
    renderStageBar();
    app.els.stage1.hidden = game.stage !== 1;
    app.els.stage2.hidden = game.stage !== 2;
    app.els.stage3.hidden = game.stage !== 3;
    if (game.stage === 1) renderStage1();
    else if (game.stage === 2) renderStage2();
    else renderStage3();
  }

  function commit() {
    render();
    saveState();
  }

  function toast(message, kind) {
    app.els.toast.textContent = message;
    app.els.toast.className = 'toast show' + (kind === 'error' ? ' error' : '');
    clearTimeout(app.toastTimer);
    app.toastTimer = setTimeout(function () {
      app.els.toast.className = 'toast';
    }, 2200);
  }

  function currentTrayEl() {
    if (!app.game) return null;
    if (app.game.stage === 1) return app.els.tray1;
    if (app.game.stage === 2) return app.els.tray2;
    return null;
  }

  function shakeElement(el) {
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  function shakeTray() {
    shakeElement(currentTrayEl());
  }

  function isStagePlayable(stageKey) {
    if (!app.game || app.game.status !== 'active') return false;
    if (String(app.game.stage) !== stageKey) return false;
    var s = app.game.stages[stageKey];
    if (stageKey === '1') return !s.endedBy;
    if (stageKey === '2') return !s.locked;
    return false;
  }

  function moveHandToTray(stageKey, index) {
    if (!isStagePlayable(stageKey)) return;
    var s = app.game.stages[stageKey];
    if (index < 0 || index >= s.hand.length) return;
    s.tray.push(s.hand.splice(index, 1)[0]);
    commit();
  }

  function moveTrayToHand(stageKey, index) {
    if (!isStagePlayable(stageKey)) return;
    var s = app.game.stages[stageKey];
    if (index < 0 || index >= s.tray.length) return;
    s.hand.unshift(s.tray.splice(index, 1)[0]);
    commit();
  }

  function backspace(stageKey) {
    if (!isStagePlayable(stageKey)) return;
    var s = app.game.stages[stageKey];
    if (!s.tray.length) return;
    s.hand.unshift(s.tray.pop());
    commit();
  }

  function clearTray(stageKey) {
    if (!isStagePlayable(stageKey)) return;
    var s = app.game.stages[stageKey];
    if (!s.tray.length) return;
    s.hand = s.tray.concat(s.hand);
    s.tray = [];
    commit();
  }

  function shuffleHand(stageKey) {
    if (!isStagePlayable(stageKey)) return;
    var s = app.game.stages[stageKey];
    if (s.hand.length < 2) return;
    s.hand = shuffleArray(s.hand);
    commit();
  }

  function typeLetter(letter) {
    if (!app.game || app.game.status !== 'active') return;
    var stageKey = String(app.game.stage);
    if (stageKey === '3') {
      selectRackLetter(letter);
      return;
    }
    if (stageKey !== '1' && stageKey !== '2') return;
    if (!isStagePlayable(stageKey)) return;
    var s = app.game.stages[stageKey];
    var idx = s.hand.indexOf(letter);
    if (idx === -1) return;
    moveHandToTray(stageKey, idx);
  }

  function openConfirm(opts) {
    app.pendingConfirm = typeof opts.onConfirm === 'function' ? opts.onConfirm : null;
    app.els.confirmTitle.textContent = opts.title || 'Confirm';
    app.els.confirmSub.textContent = opts.message || '';
    app.els.confirmOk.textContent = opts.okLabel || 'Confirm';
    app.els.confirmCancel.textContent = opts.cancelLabel || 'Cancel';
    app.els.confirmOk.classList.toggle('is-danger', !!opts.danger);
    app.els.confirmModal.hidden = false;
    app.els.confirmCancel.focus();
  }

  function closeConfirm() {
    app.pendingConfirm = null;
    app.els.confirmModal.hidden = true;
  }

  function confirmOk() {
    var fn = app.pendingConfirm;
    closeConfirm();
    if (fn) fn();
  }

  function isInteractiveTarget(target) {
    if (!target) return false;
    var tag = target.tagName ? target.tagName.toUpperCase() : '';
    return (
      tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' ||
      tag === 'SELECT' || tag === 'TEXTAREA' || target.isContentEditable === true
    );
  }

  function isTextInput(target) {
    if (!target) return false;
    var tag = target.tagName ? target.tagName.toUpperCase() : '';
    return (
      tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' ||
      target.isContentEditable === true
    );
  }

  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === 'Escape') {
      if (!app.els.confirmModal.hidden) {
        e.preventDefault();
        closeConfirm();
        return;
      }
      if (!app.game || !app.ready || app.game.status !== 'active') return;
      var escapeStage = String(app.game.stage);
      if (escapeStage === '1' || escapeStage === '2') {
        e.preventDefault();
        clearTray(escapeStage);
      } else if (escapeStage === '3') {
        e.preventDefault();
        clearStage3Placements();
      }
      return;
    }

    if (!app.game || !app.ready || app.game.status !== 'active') return;
    if (!app.els.confirmModal.hidden) return;

    if (e.key === 'Backspace') {
      if (isTextInput(e.target)) return;
      e.preventDefault();
      var backStage = String(app.game.stage);
      if (backStage === '1' || backStage === '2') backspace(backStage);
      else if (backStage === '3') backspaceStage3();
      return;
    }

    if (e.key === 'Enter') {
      if (isInteractiveTarget(e.target)) return;
      e.preventDefault();
      if (app.game.stage === 1) submitStage1();
      else if (app.game.stage === 2) stageStage2();
      else if (app.game.stage === 3) {
        var s3 = app.game.stages['3'];
        if (s3.placements.length && isStage3Playable()) lockStage3();
      }
      return;
    }

    if (/^[a-zA-Z]$/.test(e.key)) {
      if (isTextInput(e.target)) return;
      typeLetter(e.key.toUpperCase());
    }
  }

  function cacheDom() {
    var els = app.els;
    els.loading = byId('loading');
    els.loadError = byId('load-error');
    els.stageBar = byId('stage-bar');
    els.stageNumber = byId('stage-number');
    els.stageLabel = byId('stage-label');
    els.stageScore = byId('stage-score');
    els.dailyTotal = byId('daily-total');
    els.progressFill = byId('progress-fill');

    els.stage1 = byId('stage-1');
    els.stage1FoundCount = byId('stage1-found-count');
    els.stage1TotalCount = byId('stage1-total-count');
    els.stage1FoundCopy = byId('stage1-found-copy');
    els.stage1MistakeShield = byId('stage1-mistake-shield');
    els.stage1Mistakes = byId('stage1-mistakes');
    els.stage1Breakdown = byId('stage1-breakdown');
    els.stage1Words = byId('stage1-words');
    els.stage1Play = byId('stage1-play');
    els.tray1 = byId('tray-1');
    els.trayScore1 = byId('tray-score-1');
    els.hand1 = byId('hand-1');
    els.btnBackspace1 = byId('btn-backspace-1');
    els.btnShuffle1 = byId('btn-shuffle-1');
    els.btnPlay1 = byId('btn-play-1');
    els.btnFinish1 = byId('btn-finish-1');
    els.stage1Result = byId('stage-1-result');
    els.stage1ResultTitle = byId('stage-1-result-title');
    els.stage1ResultBreakdown = byId('stage-1-result-breakdown');
    els.stage1Missed = byId('stage-1-missed');
    els.stage1MissedList = byId('stage-1-missed-list');
    els.btnContinue1 = byId('btn-continue-1');

    els.stage2 = byId('stage-2');
    els.stage2StagedSlot = byId('stage2-staged-slot');
    els.stage2Play = byId('stage2-play');
    els.tray2 = byId('tray-2');
    els.trayScore2 = byId('tray-score-2');
    els.hand2 = byId('hand-2');
    els.btnBackspace2 = byId('btn-backspace-2');
    els.btnShuffle2 = byId('btn-shuffle-2');
    els.btnStage2 = byId('btn-stage-2');
    els.btnLock2 = byId('btn-lock-2');
    els.stage2Result = byId('stage-2-result');
    els.stage2ResultTiles = byId('stage-2-result-tiles');
    els.stage2ResultBreakdown = byId('stage-2-result-breakdown');
    els.stage2ResultBest = byId('stage-2-result-best');
    els.btnContinue2 = byId('btn-continue-2');

    els.stage3 = byId('stage-3');
    els.stage3Round = byId('stage3-round');
    els.stage3Tries = byId('stage3-tries');
    els.stage3Status = byId('stage3-status');
    els.stage3Target = byId('stage3-target');
    els.stage3TargetValue = byId('stage3-target-value');
    els.boardWrap = byId('scrabble-board-wrap');
    els.board = byId('scrabble-board');
    els.btnBoardZoomOut = byId('btn-board-zoom-out');
    els.btnBoardZoomReset = byId('btn-board-zoom-reset');
    els.btnBoardZoomIn = byId('btn-board-zoom-in');
    els.stage3Input = byId('stage3-input');
    els.rack3 = byId('rack-3');
    els.btnBackspace3 = byId('btn-backspace-3');
    els.btnClear3 = byId('btn-clear-3');
    els.btnShuffle3 = byId('btn-shuffle-3');
    els.btnLock3 = byId('btn-lock-3');
    els.stage3Result = byId('stage3-result');
    els.stage3ResultTiles = byId('stage3-result-tiles');
    els.stage3ResultBreakdown = byId('stage3-result-breakdown');
    els.stage3ResultTarget = byId('stage3-result-target');
    els.stage3ResultHint = byId('stage3-result-hint');
    els.stage3ResultSecondary = byId('stage3-result-secondary');
    els.btnNextRound3 = byId('btn-next-round-3');
    els.btnBank3 = byId('btn-bank-3');
    els.stage3GiveUpRow = byId('stage3-giveup-row');
    els.btnGiveUp3 = byId('btn-give-up-3');

    els.dailySummary = byId('daily-summary');
    els.summaryTitle = byId('daily-summary-title');
    els.summaryStages = byId('summary-stages');
    els.summaryTotal = byId('summary-total');
    els.summaryFinalLine = byId('summary-final-line');

    els.toast = byId('toast');
    els.confirmModal = byId('confirm-modal');
    els.confirmModalBackdrop = byId('confirm-modal-backdrop');
    els.confirmTitle = byId('confirm-modal-title');
    els.confirmSub = byId('confirm-modal-sub');
    els.confirmCancel = byId('confirm-cancel');
    els.confirmOk = byId('confirm-ok');
  }

  function bind() {
    app.els.btnBackspace1.addEventListener('click', function () { backspace('1'); });
    app.els.btnShuffle1.addEventListener('click', function () { shuffleHand('1'); });
    app.els.btnPlay1.addEventListener('click', submitStage1);
    app.els.btnFinish1.addEventListener('click', askFinishStage1);
    app.els.btnContinue1.addEventListener('click', continueStage1);

    app.els.btnBackspace2.addEventListener('click', function () { backspace('2'); });
    app.els.btnShuffle2.addEventListener('click', function () { shuffleHand('2'); });
    app.els.btnStage2.addEventListener('click', stageStage2);
    app.els.btnLock2.addEventListener('click', lockStage2);
    app.els.btnContinue2.addEventListener('click', continueStage2);

    app.els.btnBackspace3.addEventListener('click', backspaceStage3);
    app.els.btnClear3.addEventListener('click', clearStage3Placements);
    app.els.btnShuffle3.addEventListener('click', shuffleStage3Rack);
    app.els.btnLock3.addEventListener('click', lockStage3);
    app.els.btnNextRound3.addEventListener('click', continueStage3Round);
    app.els.btnBank3.addEventListener('click', askGiveUpStage3);
    app.els.btnGiveUp3.addEventListener('click', askGiveUpStage3);

    app.els.btnBoardZoomOut.addEventListener('click', function () {
      zoomBoardCenter(1 / 1.25);
    });
    app.els.btnBoardZoomReset.addEventListener('click', function () {
      layoutBoardView(true);
    });
    app.els.btnBoardZoomIn.addEventListener('click', function () {
      zoomBoardCenter(1.25);
    });

    [app.els.tray1, app.els.hand1, app.els.tray2, app.els.hand2, app.els.rack3].forEach(
      function (el) {
        if (el) el.addEventListener('pointerdown', onListPointerDown);
      }
    );
    if (app.els.boardWrap) {
      app.els.boardWrap.addEventListener('pointerdown', onBoardPointerDown);
      app.els.boardWrap.addEventListener('contextmenu', function (e) {
        e.preventDefault();
      });
    }
    if (app.els.board) {
      app.els.board.addEventListener('focusin', function (e) {
        var cell = e.target && typeof e.target.closest === 'function'
          ? e.target.closest('.board-cell')
          : null;
        if (cell) ensureBoardCellVisible(cell);
      });
    }
    document.addEventListener('pointermove', onPointerMove, { passive: false });
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerCancel);
    document.addEventListener('click', onClickCapture, true);
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('resize', onBoardResize);
    }

    app.els.confirmCancel.addEventListener('click', closeConfirm);
    app.els.confirmModalBackdrop.addEventListener('click', closeConfirm);
    app.els.confirmOk.addEventListener('click', confirmOk);
    document.addEventListener('keydown', onKey);
  }

  function showError(message) {
    app.ready = false;
    app.els.loading.hidden = true;
    app.els.stageBar.hidden = true;
    app.els.stage1.hidden = true;
    app.els.stage2.hidden = true;
    app.els.stage3.hidden = true;
    app.els.dailySummary.hidden = true;
    app.els.loadError.textContent = message;
    app.els.loadError.hidden = false;
  }

  async function init() {
    cacheDom();
    if (!R) {
      showError('Could not load game rules. Please reload the page.');
      return;
    }
    bind();
    try {
      await loadDictionary();
    } catch (err) {
      showError('Could not load the dictionary. Please try again.');
      if (window.console) console.error('Scrabble Dojo: failed to load dictionary', err);
      return;
    }
    try {
      await loadPuzzles();
    } catch (err) {
      showError('Could not load today\'s puzzle. Please try again.');
      if (window.console) console.error('Scrabble Dojo: failed to load puzzles', err);
      return;
    }
    try {
      await loadStage1Subtitles();
    } catch (err) {
      if (window.console) {
        console.error('Scrabble Dojo: failed to load stage 1 subtitles', err);
      }
    }

    var today = todayDate();
    var day = app.puzzles && app.puzzles.days ? app.puzzles.days[today] : null;
    if (!day) {
      showError('Today\'s puzzle is unavailable. Please check back tomorrow.');
      return;
    }
    var puzzle = normalizePuzzle(day);
    if (!puzzle) {
      showError('Today\'s puzzle is unavailable. Please check back tomorrow.');
      return;
    }

    app.today = today;
    app.puzzle = puzzle;
    app.derived = computeDerived(puzzle);

    var saved = loadSavedGame();
    if (saved && saved.date === today) {
      app.game = normalizeSavedGame(saved);
    } else {
      app.game = createNewGame(today);
    }

    app.ready = true;
    app.els.loading.hidden = true;
    app.els.loadError.hidden = true;
    commit();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
