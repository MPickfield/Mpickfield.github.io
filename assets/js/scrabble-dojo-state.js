/*
 * Scrabble Dojo — pure daily state and scoring helpers.
 *
 * UMD-style so the browser and Node tests share the same logic.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScrabbleDojoState = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STORAGE_VERSION = 2;
  var STAGE1_ENDINGS = ['foundAll', 'conceded', 'secondMistake'];

  function normalizeLetters(value, fallback) {
    if (!Array.isArray(value)) return fallback.slice();
    var out = [];
    for (var i = 0; i < value.length; i++) {
      var ch = String(value[i] || '').toUpperCase();
      if (/^[A-Z]$/.test(ch)) out.push(ch);
    }
    return out;
  }

  function sameMultiset(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    var aa = a.slice().sort();
    var bb = b.slice().sort();
    for (var i = 0; i < aa.length; i++) {
      if (aa[i] !== bb[i]) return false;
    }
    return true;
  }

  function canForm(word, counts) {
    var used = {};
    for (var i = 0; i < word.length; i++) {
      var ch = word.charAt(i);
      var n = (used[ch] || 0) + 1;
      if (n > (counts[ch] || 0)) return false;
      used[ch] = n;
    }
    return true;
  }

  function letterCounts(letters) {
    var counts = {};
    for (var i = 0; i < letters.length; i++) {
      counts[letters[i]] = (counts[letters[i]] || 0) + 1;
    }
    return counts;
  }

  function remainingRackFromTray(trayLetters, placements) {
    var used = letterCounts(placements.map(function (p) { return p.letter; }));
    var remaining = [];
    trayLetters.forEach(function (letter) {
      if (used[letter] > 0) used[letter] -= 1;
      else remaining.push(letter);
    });
    return remaining;
  }

  function buildSeedBoard(seed, rules) {
    var board = {};
    if (!seed || typeof seed.word !== 'string') return board;
    for (var i = 0; i < seed.word.length; i++) {
      var row = seed.row + (seed.dir === 'down' ? i : 0);
      var col = seed.col + (seed.dir === 'across' ? i : 0);
      if (row < 0 || row >= rules.BOARD_SIZE || col < 0 || col >= rules.BOARD_SIZE) continue;
      board[row + ',' + col] = seed.word.charAt(i);
    }
    return board;
  }

  function normalizePuzzle(day, rules) {
    if (!day || typeof day.tray !== 'string') return null;
    var letters = day.tray
      .toUpperCase()
      .split('')
      .filter(function (ch) { return /^[A-Z]$/.test(ch); });
    if (letters.length !== 7) return null;

    var stage3 = day.stage3 && typeof day.stage3 === 'object' ? day.stage3 : {};
    var seed = stage3.seed && typeof stage3.seed === 'object' ? stage3.seed : {};
    var hints = [];
    if (Array.isArray(stage3.hints)) {
      stage3.hints.slice(0, 2).forEach(function (h) {
        if (!h) return;
        var row = Number(h.row);
        var col = Number(h.col);
        var letter = String(h.letter || '').toUpperCase();
        if (
          isFinite(row) && isFinite(col) &&
          row >= 0 && row < rules.BOARD_SIZE && col >= 0 && col < rules.BOARD_SIZE &&
          /^[A-Z]$/.test(letter)
        ) {
          hints.push({ row: row, col: col, letter: letter });
        }
      });
    }

    var bestWords = [];
    if (Array.isArray(stage3.bestWords)) {
      stage3.bestWords.forEach(function (w) {
        var word = String(w || '').toUpperCase();
        if (/^[A-Z]{2,12}$/.test(word) && bestWords.indexOf(word) === -1) {
          bestWords.push(word);
        }
      });
    }

    return {
      tray: letters.join(''),
      stage3: {
        seed: {
          word: String(seed.word || '').toUpperCase(),
          row: Number(seed.row),
          col: Number(seed.col),
          dir: seed.dir === 'down' ? 'down' : 'across'
        },
        target: Number(stage3.target) || 0,
        hints: hints,
        bestWords: bestWords
      }
    };
  }

  function computeDerived(puzzle, wordList, twoLetterWords, rules) {
    var letters = puzzle.tray.split('');
    var counts = letterCounts(letters);

    var stage1Target = twoLetterWords
      .filter(function (w) { return canForm(w, counts); })
      .sort();
    var stage1MaxScore = stage1Target.reduce(function (sum, word) {
      return sum + rules.wordScore(word);
    }, 0);

    var formable = [];
    for (var i = 0; i < wordList.length; i++) {
      var w = wordList[i];
      if (w.length < 2 || w.length > 7) continue;
      if (canForm(w, counts)) formable.push(w);
    }

    var bestScore = -1;
    var bestWords = [];
    for (var j = 0; j < formable.length; j++) {
      var score = rules.wordScore(formable[j]);
      if (score > bestScore) {
        bestScore = score;
        bestWords = [formable[j]];
      } else if (score === bestScore) {
        bestWords.push(formable[j]);
      }
    }
    bestWords.sort();
    var bestLength = bestWords.reduce(function (m, word) {
      return Math.max(m, word.length);
    }, 0);

    return {
      trayLetters: letters,
      trayCounts: counts,
      stage1Target: stage1Target,
      stage1TargetSet: new Set(stage1Target),
      stage1MaxScore: stage1MaxScore,
      stage2Formable: formable,
      stage2BestWords: bestWords,
      stage2BestScore: bestScore,
      stage2BestLength: bestLength,
      stage3SeedBoard: buildSeedBoard(puzzle.stage3.seed, rules)
    };
  }

  function createNewGame(date, derived) {
    var tray = derived.trayLetters.slice();
    return {
      version: STORAGE_VERSION,
      date: date,
      status: 'active',
      stage: 1,
      scores: { '1': 0, '2': 0, '3': 0 },
      stages: {
        '1': {
          hand: tray.slice(),
          tray: [],
          found: [],
          halvedWords: [],
          mistakes: [],
          mistakeCount: 0,
          halved: false,
          endedBy: null
        },
        '2': {
          hand: tray.slice(),
          tray: [],
          staged: null,
          locked: null
        },
        '3': {
          round: 1,
          rack: tray.slice(),
          placements: [],
          rounds: [],
          hintsShown: 0,
          targetRevealed: false,
          endedBy: null
        }
      }
    };
  }

  function normalizeHandTray(raw, trayLetters) {
    raw = raw || {};
    var hand = normalizeLetters(raw.hand, trayLetters);
    var tray = normalizeLetters(raw.tray, []);
    var combined = hand.concat(tray);
    if (combined.length !== trayLetters.length || !sameMultiset(combined, trayLetters)) {
      hand = trayLetters.slice();
      tray = [];
    }
    return { hand: hand, tray: tray };
  }

  function normalizeStage1(raw, trayLetters, derived) {
    raw = raw || {};
    var ht = normalizeHandTray(raw, trayLetters);
    var found = [];
    var seen = {};
    if (Array.isArray(raw.found)) {
      raw.found.forEach(function (item) {
        var w = String(item || '').toUpperCase();
        if (w.length === 2 && derived.stage1TargetSet.has(w) && !seen[w]) {
          seen[w] = true;
          found.push(w);
        }
      });
    }
    var halvedWords = [];
    if (Array.isArray(raw.halvedWords)) {
      raw.halvedWords.forEach(function (item) {
        var w = String(item || '').toUpperCase();
        if (seen[w] && halvedWords.indexOf(w) === -1) halvedWords.push(w);
      });
    }
    var mistakeCount =
      typeof raw.mistakeCount === 'number' && isFinite(raw.mistakeCount)
        ? Math.min(2, Math.max(0, Math.floor(raw.mistakeCount)))
        : 0;
    var mistakes = [];
    if (Array.isArray(raw.mistakes)) {
      raw.mistakes.forEach(function (item) {
        var w = String(item || '').toUpperCase();
        if (/^[A-Z]{2}$/.test(w) && mistakes.length < 2) mistakes.push(w);
      });
    }
    var endedBy = STAGE1_ENDINGS.indexOf(raw.endedBy) !== -1 ? raw.endedBy : null;
    if (!endedBy && mistakeCount >= 2) endedBy = 'secondMistake';
    if (endedBy === 'foundAll' && found.length < derived.stage1Target.length) {
      endedBy = null;
    }
    return {
      hand: ht.hand,
      tray: ht.tray,
      found: found,
      halvedWords: halvedWords,
      mistakes: mistakes,
      mistakeCount: mistakeCount,
      halved: !!raw.halved || mistakeCount > 0 || halvedWords.length > 0,
      endedBy: endedBy
    };
  }

  function normalizeStage2(raw, trayLetters, derived, dict, rules) {
    raw = raw || {};
    var ht = normalizeHandTray(raw, trayLetters);
    var staged = null;
    if (raw.staged && typeof raw.staged.word === 'string') {
      var sw = raw.staged.word.toUpperCase();
      if (
        sw.length >= 2 && sw.length <= 7 &&
        /^[A-Z]+$/.test(sw) &&
        dict.has(sw) &&
        canForm(sw, derived.trayCounts)
      ) {
        staged = { word: sw, score: rules.wordScore(sw) };
      }
    }

    var locked = null;
    if (raw.locked && typeof raw.locked.word === 'string') {
      var lw = raw.locked.word.toUpperCase();
      if (
        lw.length >= 2 && lw.length <= 7 &&
        /^[A-Z]+$/.test(lw) &&
        dict.has(lw) &&
        canForm(lw, derived.trayCounts) &&
        derived.stage2BestWords.length
      ) {
        var bonus = rules.stage2Bonus(lw, derived.stage2BestWords);
        var base = rules.wordScore(lw);
        locked = {
          word: lw,
          base: base,
          bonusType: bonus.type,
          bonus: bonus.points,
          score: base + bonus.points,
          bestWords: derived.stage2BestWords.slice(),
          targetBestLength: derived.stage2BestLength
        };
      }
    }

    return { hand: ht.hand, tray: ht.tray, staged: staged, locked: locked };
  }

  function normalizeStage3Placements(raw, derived, rules) {
    var placements = [];
    if (!Array.isArray(raw)) return placements;
    var seen = {};
    raw.forEach(function (p) {
      if (!p) return;
      var row = Number(p.row);
      var col = Number(p.col);
      var letter = String(p.letter || '').toUpperCase();
      if (
        !isFinite(row) || !isFinite(col) ||
        Math.floor(row) !== row || Math.floor(col) !== col ||
        row < 0 || row >= rules.BOARD_SIZE || col < 0 || col >= rules.BOARD_SIZE ||
        !/^[A-Z]$/.test(letter)
      ) {
        return;
      }
      var key = row + ',' + col;
      if (seen[key] || derived.stage3SeedBoard[key]) return;
      seen[key] = true;
      placements.push({ row: row, col: col, letter: letter });
    });

    var used = {};
    var filtered = [];
    placements.forEach(function (p) {
      used[p.letter] = (used[p.letter] || 0) + 1;
      if (filtered.length < 7 && used[p.letter] <= (derived.trayCounts[p.letter] || 0)) {
        filtered.push(p);
      } else {
        used[p.letter] -= 1;
      }
    });
    return filtered;
  }

  function normalizeStage3(raw, trayLetters, derived, rules) {
    raw = raw || {};
    var round =
      typeof raw.round === 'number' && isFinite(raw.round) && raw.round >= 1 && raw.round <= 3
        ? Math.floor(raw.round)
        : 1;
    var placements = normalizeStage3Placements(raw.placements, derived, rules);
    var expectedRack = remainingRackFromTray(trayLetters, placements);
    var rack = normalizeLetters(raw.rack, []);
    if (rack.length !== expectedRack.length || !sameMultiset(rack, expectedRack)) {
      rack = expectedRack;
    }

    var rounds = [];
    if (Array.isArray(raw.rounds)) {
      raw.rounds.forEach(function (item) {
        if (!item || typeof item !== 'object') return;
        var rnum = Number(item.round);
        if (
          !isFinite(rnum) || Math.floor(rnum) !== rnum ||
          rnum < 1 || rnum > 3 ||
          rnum !== rounds.length + 1
        ) {
          return;
        }
        var forfeited = !!item.forfeited;
        var baseScore = Number(item.baseScore);
        if (!isFinite(baseScore) || baseScore < 0) baseScore = 0;
        baseScore = Math.floor(baseScore);
        var bingo = !!item.bingo;
        var words = [];
        if (Array.isArray(item.words)) {
          words = item.words
            .map(function (w) { return String(w || '').toUpperCase(); })
            .filter(function (w) { return /^[A-Z]{2,}$/.test(w); });
        }
        var mainWord = String(item.word || '').toUpperCase();
        if (!mainWord && words.length) mainWord = words[0];
        if (forfeited) {
          baseScore = 0;
          bingo = false;
          words = [];
          mainWord = '';
        }
        rounds.push({
          round: rnum,
          word: mainWord,
          words: words,
          baseScore: baseScore,
          bingo: bingo,
          multiplier: 1,
          score: rules.roundScore(baseScore, bingo),
          placements: forfeited
            ? []
            : normalizeStage3Placements(item.placements, derived, rules),
          forfeited: forfeited
        });
      });
    }

    var endedBy =
      raw.endedBy === 'locked' || raw.endedBy === 'gaveUp' || raw.endedBy === 'bestPlay'
        ? raw.endedBy
        : null;
    if (rounds.length === 3) endedBy = 'locked';
    if (endedBy === 'locked' && rounds.length < 3) endedBy = null;
    if (endedBy === 'bestPlay' && !rounds.length) endedBy = null;
    if (rounds.length && round < rounds[rounds.length - 1].round) {
      round = rounds[rounds.length - 1].round;
    }
    var hintsShown = Number(raw.hintsShown);
    if (!isFinite(hintsShown) || hintsShown < 0) hintsShown = 0;
    hintsShown = Math.min(2, Math.floor(hintsShown));
    if (raw.hintsShown === undefined && round >= 3) hintsShown = 2;

    return {
      round: round,
      rack: rack,
      placements: placements,
      rounds: rounds,
      hintsShown: hintsShown,
      targetRevealed: !!raw.targetRevealed || rounds.length > 0,
      endedBy: endedBy
    };
  }

  function normalizeSavedGame(saved, context) {
    var stage = saved.stage === 1 || saved.stage === 2 || saved.stage === 3 ? saved.stage : 1;
    var game = {
      version: STORAGE_VERSION,
      date: context.date,
      status: saved.status === 'complete' ? 'complete' : 'active',
      stage: stage,
      scores: { '1': 0, '2': 0, '3': 0 },
      stages: {}
    };
    var source = saved.stages && typeof saved.stages === 'object' ? saved.stages : {};
    var trayLetters = context.derived.trayLetters;
    game.stages['1'] = normalizeStage1(source['1'], trayLetters, context.derived);
    game.stages['2'] = normalizeStage2(
      source['2'], trayLetters, context.derived, context.dict, context.rules
    );
    game.stages['3'] = normalizeStage3(
      source['3'], trayLetters, context.derived, context.rules
    );
    if (game.status !== 'complete' && game.stage === 3 && game.stages['3'].endedBy) {
      game.status = 'complete';
    }
    return game;
  }

  function stage1Breakdown(s1, rules) {
    var halvedSet = {};
    s1.halvedWords.forEach(function (w) { halvedSet[w] = true; });
    var fullValues = [];
    var halvedValues = [];
    s1.found.forEach(function (w) {
      var value = rules.wordScore(w);
      if (halvedSet[w]) halvedValues.push(value);
      else fullValues.push(value);
    });
    var fullSum = fullValues.reduce(function (a, b) { return a + b; }, 0);
    var halvedSum = halvedValues.reduce(function (a, b) { return a + b; }, 0);
    return {
      fullValues: fullValues,
      halvedValues: halvedValues,
      fullSum: fullSum,
      halvedSum: halvedSum,
      fullCount: fullValues.length,
      halvedCount: halvedValues.length,
      score: rules.stage1Score(fullValues, halvedValues)
    };
  }

  function stage3BestRound(s3) {
    if (!s3 || !Array.isArray(s3.rounds) || !s3.rounds.length) return null;
    var best = null;
    s3.rounds.forEach(function (round) {
      if (!round || round.forfeited) return;
      var score = round && typeof round.score === 'number' && isFinite(round.score)
        ? round.score
        : 0;
      if (!best || score > best.score || (score === best.score && round.round > best.round)) {
        best = round;
      }
    });
    return best;
  }

  function stage3CurrentScore(s3) {
    var best = stage3BestRound(s3);
    return best && typeof best.score === 'number' && isFinite(best.score) ? best.score : 0;
  }

  function syncScores(game, rules) {
    if (!game) return;
    if (!game.scores || typeof game.scores !== 'object') game.scores = {};
    game.scores['1'] = stage1Breakdown(game.stages['1'], rules).score;
    game.scores['2'] = game.stages['2'].locked ? game.stages['2'].locked.score : 0;
    game.scores['3'] = stage3CurrentScore(game.stages['3']);
  }

  function totalScore(game) {
    if (!game) return 0;
    return (
      (Number(game.scores['1']) || 0) +
      (Number(game.scores['2']) || 0) +
      (Number(game.scores['3']) || 0)
    );
  }

  function bestPossibleScore(puzzle, derived, rules) {
    if (!derived || !puzzle) return 0;
    var stage1 = Number(derived.stage1MaxScore) || 0;
    var stage2 = 0;
    if (derived.stage2BestWords && derived.stage2BestWords.length) {
      var bestWord = derived.stage2BestWords[0];
      var bonus = rules.stage2Bonus(bestWord, derived.stage2BestWords);
      stage2 = (Number(derived.stage2BestScore) || 0) + bonus.points;
    }
    var stage3 = Number(puzzle.stage3.target) || 0;
    return stage1 + stage2 + stage3;
  }

  function overallProgress(game, derived) {
    if (!game) return 0;
    if (game.status === 'complete') return 1;
    var stage = game.stage;
    var completedStages = stage - 1;
    var fraction = 0;
    if (stage === 1) {
      var s1 = game.stages['1'];
      var targetCount = derived.stage1Target.length;
      fraction = s1.endedBy ? 1 : targetCount ? s1.found.length / targetCount : 0;
    } else if (stage === 2) {
      fraction = game.stages['2'].locked ? 1 : 0;
    } else if (stage === 3) {
      var s3 = game.stages['3'];
      fraction = s3.endedBy ? 1 : Math.min(1, (s3.rounds ? s3.rounds.length : 0) / 3);
    }
    var value = (completedStages + fraction) / 3;
    return Math.max(0, Math.min(1, value));
  }

  function stage3RecordIsBest(record, puzzle) {
    if (!record || !puzzle) return false;
    var targetScore = record.baseScore + (record.bingo ? 50 : 0);
    return targetScore >= puzzle.stage3.target;
  }

  function summaryDetails(game, puzzle, rules) {
    var detail1 = '';

    var s2 = game.stages['2'];
    var detail2 = '';
    if (s2.locked) {
      var bestWords = s2.locked.bestWords.slice().sort();
      if (bestWords.indexOf(s2.locked.word) === -1 && bestWords.length) {
        var bestWord = bestWords[0];
        var bestBonus = rules.stage2Bonus(bestWord, s2.locked.bestWords);
        var bestPoints = rules.wordScore(bestWord) + bestBonus.points;
        detail2 = 'Best was ' + bestWords.join(', ') + ' (' + bestPoints + ' pts)';
      }
    } else {
      detail2 = 'Not locked';
    }

    var s3 = game.stages['3'];
    var best = stage3BestRound(s3);
    var detail3;
    if (best) {
      var words = best.words && best.words.length ? best.words.join(', ') : best.word;
      detail3 = [words + ' for ' + best.score + ' pts'];
      var target = Number(puzzle.stage3.target) || 0;
      var bestWords = puzzle.stage3.bestWords || [];
      if (best.score < target && bestWords.length) {
        detail3.push('Best was ' + bestWords.join(', ') + ' (' + target + ' pts)');
      }
    } else {
      detail3 = '';
    }
    return { '1': detail1, '2': detail2, '3': detail3 };
  }

  return {
    STORAGE_VERSION: STORAGE_VERSION,
    normalizeLetters: normalizeLetters,
    sameMultiset: sameMultiset,
    canForm: canForm,
    letterCounts: letterCounts,
    remainingRackFromTray: remainingRackFromTray,
    buildSeedBoard: buildSeedBoard,
    normalizePuzzle: normalizePuzzle,
    computeDerived: computeDerived,
    createNewGame: createNewGame,
    normalizeSavedGame: normalizeSavedGame,
    stage1Breakdown: stage1Breakdown,
    stage3BestRound: stage3BestRound,
    stage3CurrentScore: stage3CurrentScore,
    syncScores: syncScores,
    totalScore: totalScore,
    bestPossibleScore: bestPossibleScore,
    overallProgress: overallProgress,
    stage3RecordIsBest: stage3RecordIsBest,
    summaryDetails: summaryDetails
  };
});
