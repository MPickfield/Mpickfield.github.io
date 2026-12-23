'use strict';

const assert = require('assert').strict;
const {
  makeApp,
  waitReady,
  el,
  visible,
  click,
  handLetters,
  trayLetters,
  playWord,
  saved,
  cellAt,
  placeStage3,
  startStage2,
  startStage3,
  closeApp
} = require('./helpers');

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('fresh day boots into Stage 1 and persists state', async () => {
  const app = makeApp();
  try {
    await waitReady(app);
    assert.ok(visible(app, 'stage-1'));
    assert.equal(el(app, 'stage-pills').getAttribute('aria-label'), 'Stage 1 of 3');
    assert.equal(el(app, 'stage1-found-count').textContent, '0');
    assert.equal(el(app, 'stage1-total-count').textContent, '7');
    assert.equal(handLetters(app, 1).length, 7);
    assert.deepStrictEqual(trayLetters(app, 1), []);
    assert.equal(saved(app).stage, 1);
    assert.equal(saved(app).status, 'active');
  } finally {
    await closeApp(app);
  }
});

test('Stage 1 accepts, halved-scoring, and concedes into Stage 2', async () => {
  const app = makeApp();
  try {
    await waitReady(app);
    playWord(app, 1, 'EH');
    click(app, 'btn-play-1');
    assert.equal(el(app, 'stage1-found-count').textContent, '1');
    assert.equal(el(app, 'daily-total').textContent, '5');
    assert.deepStrictEqual(saved(app).stages['1'].found, ['EH']);

    playWord(app, 1, 'EH');
    assert.equal(el(app, 'tray-score-1').textContent, 'Already found!');
    click(app, 'btn-play-1');
    assert.deepStrictEqual(saved(app).stages['1'].found, ['EH']);
    click(app, 'btn-backspace-1');
    click(app, 'btn-backspace-1');

    playWord(app, 1, 'EE');
    click(app, 'btn-play-1');
    assert.equal(saved(app).stages['1'].mistakeCount, 1);
    assert.equal(saved(app).stages['1'].halved, true);

    playWord(app, 1, 'ER');
    click(app, 'btn-play-1');
    assert.equal(saved(app).stages['1'].halvedWords[0], 'ER');
    assert.equal(el(app, 'daily-total').textContent, '6');

    click(app, 'btn-finish-1');
    assert.equal(visible(app, 'confirm-modal'), true);
    click(app, 'confirm-ok');
    assert.equal(visible(app, 'stage-1-result'), true);
    click(app, 'btn-continue-1');
    assert.ok(visible(app, 'stage-2'));
    assert.equal(saved(app).stage, 2);
  } finally {
    await closeApp(app);
  }
});

test('Stage 2 stages and locks the best word, then enters Stage 3', async () => {
  const app = makeApp();
  try {
    await waitReady(app);
    await startStage2(app);
    assert.equal(el(app, 'stage2-staged-slot').textContent, 'No word played yet');
    assert.equal(el(app, 'btn-stage-2').textContent.trim(), 'Play');
    assert.equal(el(app, 'btn-lock-2').textContent.trim(), 'Final answer');
    playWord(app, 2, 'WHEELER');
    click(app, 'btn-stage-2');
    assert.equal(saved(app).stages['2'].staged.word, 'WHEELER');
    assert.doesNotMatch(el(app, 'stage2-staged-slot').textContent, /Staged/i);
    assert.match(el(app, 'stage2-staged-slot').getAttribute('aria-label'), /WHEELER/);
    click(app, 'btn-lock-2');
    assert.equal(saved(app).stages['2'].locked.score, 38);
    assert.match(el(app, 'stage-2-result-best').textContent, /WHEELER \(38 pts\)/);
    click(app, 'btn-continue-2');
    assert.ok(visible(app, 'stage-3'));
    assert.equal(el(app, 'scrabble-board').children.length, 225);
    assert.equal(el(app, 'stage3-tries').querySelectorAll('.stage3-try.is-filled').length, 0);
    assert.equal(el(app, 'stage3-tries').getAttribute('aria-label'), '0 of 3 tries used');
  } finally {
    await closeApp(app);
  }
});

test('Stage 3 rounds, hints, summary, and completed-day reload', async () => {
  const app = makeApp();
  try {
    await waitReady(app);
    await startStage3(app);
    assert.equal(el(app, 'scrabble-board').querySelectorAll('.play-value-orb').length, 0);
    assert.equal(el(app, 'stage3-hint-text').hidden, true);

    placeStage3(app, [[9, 2, 'H']]);
    let orb = el(app, 'scrabble-board').querySelector('.play-value-orb');
    assert.ok(orb);
    assert.equal(orb.textContent, '4');
    assert.equal(orb.parentElement, cellAt(app, 9, 3));
    click(app, 'btn-lock-3');
    let state = saved(app);
    assert.equal(state.stages['3'].rounds[0].score, 4);
    assert.equal(state.stages['3'].rounds[0].word, 'HI');
    assert.equal(el(app, 'stage3-tries').querySelectorAll('.stage3-try.is-filled').length, 1);
    assert.equal(el(app, 'stage3-result-target').textContent, "There's a better play.");
    assert.equal(el(app, 'btn-next-round-3').textContent, 'Try again with hint');

    click(app, 'btn-next-round-3');
    assert.equal(saved(app).stages['3'].round, 2);
    assert.equal(el(app, 'scrabble-board').querySelectorAll('.board-ghost').length, 0);
    assert.equal(el(app, 'stage3-hint-text').hidden, false);
    assert.equal(
      el(app, 'stage3-hint-text').textContent,
      'Hint: A score of 27 pts is possible'
    );
    placeStage3(app, [[9, 2, 'H']]);
    click(app, 'btn-lock-3');
    assert.equal(saved(app).stages['3'].round, 2);
    assert.equal(el(app, 'btn-next-round-3').textContent, 'Try again with hint');
    click(app, 'btn-next-round-3');
    assert.equal(saved(app).stages['3'].round, 3);
    assert.equal(el(app, 'scrabble-board').querySelectorAll('.board-ghost').length, 2);

    placeStage3(app, [[9, 2, 'H']]);
    assert.equal(el(app, 'scrabble-board').querySelectorAll('.board-ghost').length, 1);
    cellAt(app, 9, 2).click();
    assert.equal(el(app, 'scrabble-board').querySelectorAll('.board-ghost').length, 2);

    placeStage3(app, [
      [9, 2, 'H'], [10, 2, 'E'], [11, 2, 'W'], [12, 2, 'E'], [13, 2, 'R']
    ]);
    click(app, 'btn-lock-3');
    state = saved(app);
    assert.equal(state.status, 'complete');
    assert.equal(state.stages['3'].endedBy, 'locked');
    assert.equal(state.scores['3'], 27);
    assert.ok(visible(app, 'daily-summary'));
    assert.equal(el(app, 'summary-total').textContent, '70 pts');
    assert.equal(el(app, 'summary-final-line').textContent, "Today's best score was 91");
    assert.match(el(app, 'summary-stages').textContent, /HEWER/);

    const completed = JSON.stringify(state);
    await closeApp(app);
    const reloaded = makeApp({ saved: completed });
    try {
      await waitReady(reloaded);
      assert.ok(visible(reloaded, 'daily-summary'));
      assert.equal(el(reloaded, 'summary-total').textContent, '70 pts');
      assert.equal(saved(reloaded).status, 'complete');
    } finally {
      await closeApp(reloaded);
    }
  } catch (err) {
    await closeApp(app);
    throw err;
  }
});

test('Stage 3 hint button uses a round and reveals the next hint', async () => {
  const app = makeApp();
  try {
    await waitReady(app);
    await startStage3(app);
    assert.equal(app.document.getElementById('btn-give-up-3'), null);
    assert.equal(el(app, 'btn-hint-3').textContent, 'Hint');
    assert.equal(el(app, 'scrabble-board').querySelectorAll('.board-ghost').length, 0);

    click(app, 'btn-hint-3');
    let state = saved(app);
    assert.equal(state.stages['3'].round, 2);
    assert.equal(state.stages['3'].rounds.length, 1);
    assert.equal(state.stages['3'].rounds[0].forfeited, true);
    assert.equal(state.stages['3'].rounds[0].score, 0);
    assert.equal(state.stages['3'].hintsShown, 1);
    assert.equal(el(app, 'scrabble-board').querySelectorAll('.board-ghost').length, 0);
    assert.equal(el(app, 'stage3-tries').querySelectorAll('.stage3-try.is-filled').length, 1);
    assert.equal(el(app, 'stage3-hint-text').hidden, false);
    assert.equal(
      el(app, 'stage3-hint-text').textContent,
      'Hint: A score of 27 pts is possible'
    );

    click(app, 'btn-hint-3');
    state = saved(app);
    assert.equal(state.stages['3'].round, 3);
    assert.equal(state.stages['3'].rounds.length, 2);
    assert.equal(state.stages['3'].hintsShown, 2);
    assert.equal(el(app, 'scrabble-board').querySelectorAll('.board-ghost').length, 2);
    assert.equal(el(app, 'btn-hint-3').disabled, true);
    assert.equal(state.scores['3'], 0);
  } finally {
    await closeApp(app);
  }
});

test('Stage 3 rejects disjoint words and does not highlight them', async () => {
  const app = makeApp();
  try {
    await waitReady(app);
    await startStage3(app);

    placeStage3(app, [[8, 2, 'H']]);
    assert.equal(el(app, 'scrabble-board').querySelectorAll('.play-value-orb').length, 1);
    placeStage3(app, [[10, 2, 'E']]);
    assert.equal(el(app, 'scrabble-board').querySelectorAll('.is-valid-word').length, 0);
    assert.equal(el(app, 'scrabble-board').querySelectorAll('.play-value-orb').length, 0);
    click(app, 'btn-lock-3');
    assert.equal(el(app, 'toast').textContent, 'Place all tiles in one continuous line.');
    assert.equal(saved(app).stages['3'].rounds.length, 0);
  } finally {
    await closeApp(app);
  }
});

test('Stage 3 highlights completed words other than the seed', async () => {
  const app = makeApp();
  try {
    await waitReady(app);
    await startStage3(app);

    placeStage3(app, [[9, 2, 'H']]);
    assert.equal(cellAt(app, 9, 2).classList.contains('is-valid-word'), true);
    assert.equal(cellAt(app, 9, 3).classList.contains('is-valid-word'), true);
    assert.equal(cellAt(app, 9, 2).classList.contains('word-join-right'), true);
    assert.equal(cellAt(app, 9, 3).classList.contains('word-join-left'), true);
    assert.match(
      el(app, 'scrabble-board').style.getPropertyValue('--word-outline'),
      /data:image\/svg\+xml/
    );
    assert.equal(cellAt(app, 7, 3).classList.contains('is-valid-word'), false);
    assert.equal(cellAt(app, 8, 3).classList.contains('is-valid-word'), false);
    assert.equal(cellAt(app, 10, 3).classList.contains('is-valid-word'), false);
  } finally {
    await closeApp(app);
  }
});

test('finding the best play ends Stage 3 and shows results', async () => {
  const app = makeApp();
  try {
    await waitReady(app);
    await startStage3(app);
    placeStage3(app, [
      [9, 2, 'H'], [10, 2, 'E'], [11, 2, 'W'], [12, 2, 'E'], [13, 2, 'R']
    ]);
    click(app, 'btn-lock-3');
    assert.equal(el(app, 'stage3-result-target').textContent, 'You found the best play!');
    assert.equal(el(app, 'stage3-result-secondary').hidden, true);
    assert.equal(el(app, 'btn-next-round-3').textContent, 'View results');
    click(app, 'btn-next-round-3');
    assert.equal(saved(app).status, 'complete');
    assert.equal(saved(app).stages['3'].endedBy, 'bestPlay');
    assert.ok(visible(app, 'daily-summary'));
    assert.equal(el(app, 'summary-final-line').textContent, "Today's best score was 91");
  } finally {
    await closeApp(app);
  }
});

test('stale and malformed saved state do not break startup', async () => {
  const stale = makeApp({
    saved: {
      version: 2,
      date: '1999-01-01',
      status: 'complete',
      stage: 3,
      stages: {}
    }
  });
  try {
    await waitReady(stale);
    assert.ok(visible(stale, 'stage-1'));
    assert.equal(saved(stale).date, '2026-12-21');
    assert.equal(saved(stale).status, 'active');
  } finally {
    await closeApp(stale);
  }

  const malformed = makeApp({
    saved: {
      version: 2,
      date: '2026-12-21',
      status: 'active',
      stage: 99,
      scores: null,
      stages: { '1': null, '2': null, '3': { rack: 'bad', rounds: [{ round: 9 }] } }
    }
  });
  try {
    await waitReady(malformed);
    assert.ok(visible(malformed, 'stage-1'));
    assert.equal(saved(malformed).stage, 1);
  } finally {
    await closeApp(malformed);
  }
});

test('missing puzzle date shows a friendly error', async () => {
  const app = makeApp({
    data: { puzzles: JSON.stringify({ days: {} }) }
  });
  try {
    await waitReady(app);
    assert.equal(visible(app, 'load-error'), true);
    assert.match(el(app, 'load-error').textContent, /unavailable/);
    assert.equal(visible(app, 'stage-1'), false);
  } finally {
    await closeApp(app);
  }
});

(async () => {
  let passed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      passed++;
      console.log('PASS ' + t.name);
    } catch (err) {
      console.error('FAIL ' + t.name);
      console.error(err && err.stack ? err.stack : err);
      process.exitCode = 1;
    }
  }
  if (!process.exitCode) console.log('flow: ' + passed + ' tests passed.');
})();
