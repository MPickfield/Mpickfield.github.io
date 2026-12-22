'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert').strict;
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const STORAGE_KEY = 'dojo.daily.v2';
const FIXED_DATE = '2026-12-21T12:00:00';
const APP_SCRIPTS = [
  'assets/js/scrabble-rules.js',
  'assets/js/scrabble-dojo-state.js',
  'assets/js/scrabble-dojo-copy.js',
  'assets/js/scrabble-dojo-ui.js',
  'assets/js/scrabble-dojo-board.js',
  'assets/js/scrabble-dojo-stage1.js',
  'assets/js/scrabble-dojo-stage2.js',
  'assets/js/scrabble-dojo-stage3.js',
  'assets/js/scrabble-dojo-summary.js',
  'assets/js/scrabble-dojo.js'
];

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

function sourceHtml() {
  let html = read('_layouts/dojo.html');
  html = html.replace(/\{%[\s\S]*?%\}/g, '');
  html = html.replace(/\{\{[\s\S]*?\}\}/g, '');
  html = html.replace(/<script[\s\S]*?<\/script>/gi, '');
  return html;
}

function fakeDate(window) {
  const RealDate = window.Date;
  const fixed = new RealDate(FIXED_DATE);
  window.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(fixed.getTime());
      else super(...args);
    }
    static now() {
      return fixed.getTime();
    }
  };
}

function response(text) {
  return {
    ok: true,
    status: 200,
    text: () => Promise.resolve(text)
  };
}

function makeApp(options = {}) {
  const data = {
    dictionary: read('assets/data/dictionary.txt'),
    puzzles: read('assets/data/daily-puzzles.json'),
    subtitles: read('assets/data/stage1-subtitles.json'),
    ...(options.data || {})
  };
  const dom = new JSDOM(sourceHtml(), {
    url: 'http://localhost/scrabble-dojo/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(window) {
      window.scrollTo = function () {};
      window.fetch = function (url) {
        url = String(url);
        if (url.indexOf('dictionary.txt') !== -1) {
          if (options.failDictionary) return Promise.reject(new Error('dictionary network error'));
          return Promise.resolve(response(data.dictionary));
        }
        if (url.indexOf('daily-puzzles.json') !== -1) {
          if (options.failPuzzles) return Promise.reject(new Error('puzzles network error'));
          return Promise.resolve(response(data.puzzles));
        }
        if (url.indexOf('stage1-subtitles.json') !== -1) {
          return Promise.resolve(response(data.subtitles));
        }
        return Promise.reject(new Error('unexpected fetch: ' + url));
      };
    }
  });
  const window = dom.window;
  fakeDate(window);
  if (options.saved) {
    window.localStorage.setItem(
      STORAGE_KEY,
      typeof options.saved === 'string' ? options.saved : JSON.stringify(options.saved)
    );
  }
  APP_SCRIPTS.forEach((script) => window.eval(read(script)));
  return {
    dom,
    window,
    document: window.document
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitReady(app) {
  for (let i = 0; i < 500; i++) {
    if (app.document.getElementById('loading').hidden === true) return;
    await sleep(5);
  }
  throw new Error('Timed out waiting for startup');
}

function el(app, id) {
  return app.document.getElementById(id);
}

function visible(app, id) {
  return el(app, id).hidden === false;
}

function click(app, id) {
  const node = el(app, id);
  assert.equal(node.disabled, false, id + ' should be enabled');
  node.click();
}

function handLetters(app, stage) {
  return Array.from(app.document.querySelectorAll('#hand-' + stage + ' .tile .letter'))
    .map((node) => node.textContent);
}

function trayLetters(app, stage) {
  return Array.from(app.document.querySelectorAll('#tray-' + stage + ' .tile .letter'))
    .map((node) => node.textContent);
}

function clickHandLetter(app, stage, letter) {
  const tiles = Array.from(app.document.querySelectorAll('#hand-' + stage + ' .tile'));
  const tile = tiles.find((node) => node.querySelector('.letter').textContent === letter);
  assert.ok(tile, 'hand should contain ' + letter + ' in stage ' + stage);
  tile.click();
}

function playWord(app, stage, word) {
  for (const ch of word) clickHandLetter(app, stage, ch);
  assert.deepStrictEqual(trayLetters(app, stage), word.split(''));
}

function saved(app) {
  const raw = app.window.localStorage.getItem(STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
}

function cellAt(app, row, col) {
  return el(app, 'scrabble-board').children[row * 15 + col];
}

function rackTile(app, letter) {
  return Array.from(el(app, 'rack-3').children)
    .find((node) => node.children && node.children[0] && node.children[0].textContent === letter);
}

function placeStage3(app, placements) {
  placements.forEach(([row, col, letter]) => {
    const tile = rackTile(app, letter);
    assert.ok(tile, 'rack should contain ' + letter);
    tile.click();
    cellAt(app, row, col).click();
  });
}

async function startStage2(app) {
  playWord(app, 1, 'EH');
  click(app, 'btn-play-1');
  click(app, 'btn-finish-1');
  click(app, 'confirm-ok');
  click(app, 'btn-continue-1');
}

async function startStage3(app) {
  await startStage2(app);
  playWord(app, 2, 'WHEELER');
  click(app, 'btn-stage-2');
  click(app, 'btn-lock-2');
  click(app, 'btn-continue-2');
}

async function closeApp(app) {
  app.dom.window.close();
}

module.exports = {
  ROOT,
  STORAGE_KEY,
  makeApp,
  waitReady,
  el,
  visible,
  click,
  handLetters,
  trayLetters,
  clickHandLetter,
  playWord,
  saved,
  cellAt,
  rackTile,
  placeStage3,
  startStage2,
  startStage3,
  closeApp,
  read
};
