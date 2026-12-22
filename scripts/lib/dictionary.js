#!/usr/bin/env node
/*
 * Dictionary loading and lookup helpers shared by Node scripts.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const DICT_PATH = path.join(__dirname, '..', '..', 'assets', 'data', 'dictionary.txt');

function loadWords(filePath) {
  const raw = fs.readFileSync(filePath || DICT_PATH, 'utf8');
  return raw
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim().toUpperCase())
    .filter((word) => /^[A-Z]+$/.test(word));
}

function buildTrie(words) {
  const root = { children: Object.create(null), word: false };
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    let node = root;
    for (let j = 0; j < word.length; j++) {
      const ch = word.charAt(j);
      let next = node.children[ch];
      if (!next) {
        next = { children: Object.create(null), word: false };
        node.children[ch] = next;
      }
      node = next;
    }
    node.word = true;
  }
  return root;
}

function anagramKey(word) {
  return word.split('').sort().join('');
}

function countLetters(str) {
  const counts = {};
  for (let i = 0; i < str.length; i++) {
    const ch = str.charAt(i);
    counts[ch] = (counts[ch] || 0) + 1;
  }
  return counts;
}

function canFormWord(word, letterCounts) {
  const needed = {};
  for (let i = 0; i < word.length; i++) {
    const ch = word.charAt(i);
    const n = (needed[ch] || 0) + 1;
    if (n > (letterCounts[ch] || 0)) return false;
    needed[ch] = n;
  }
  return true;
}

function buildDictionary(words) {
  const unique = Array.from(new Set(Array.from(words).map((w) => String(w).toUpperCase())))
    .filter((w) => /^[A-Z]+$/.test(w))
    .sort();
  const wordSet = new Set(unique);
  const byLength = {};
  for (let len = 2; len <= 12; len++) byLength[len] = [];
  for (let i = 0; i < unique.length; i++) {
    const word = unique[i];
    if (!byLength[word.length]) byLength[word.length] = [];
    byLength[word.length].push(word);
  }
  const sevenLetterWords = byLength[7] || [];
  const sevenAnagramSet = new Set(sevenLetterWords.map(anagramKey));
  return {
    words: unique,
    wordSet: wordSet,
    byLength: byLength,
    sevenLetterWords: sevenLetterWords,
    sevenAnagramSet: sevenAnagramSet,
    trie: buildTrie(unique),
    has: (word) => wordSet.has(String(word).toUpperCase()),
    hasAnagram: (letters) => sevenAnagramSet.has(anagramKey(letters))
  };
}

function loadDictionary(filePath) {
  return buildDictionary(loadWords(filePath));
}

// All dictionary words of minLen..maxLen formable from `letters`.
function formableWords(dictionary, letters, minLen, maxLen) {
  const counts = typeof letters === 'string' ? countLetters(letters) : letters;
  const lo = minLen === undefined ? 2 : minLen;
  const hi = maxLen === undefined ? 12 : maxLen;
  const result = [];
  for (let len = lo; len <= hi; len++) {
    const bucket = dictionary.byLength[len] || [];
    for (let i = 0; i < bucket.length; i++) {
      if (canFormWord(bucket[i], counts)) result.push(bucket[i]);
    }
  }
  return result;
}

module.exports = {
  DICT_PATH: DICT_PATH,
  loadWords: loadWords,
  buildTrie: buildTrie,
  buildDictionary: buildDictionary,
  loadDictionary: loadDictionary,
  anagramKey: anagramKey,
  countLetters: countLetters,
  canFormWord: canFormWord,
  formableWords: formableWords
};
