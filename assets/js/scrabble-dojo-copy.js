/*
 * Scrabble Dojo — Stage 1 result copy and phrase selection.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScrabbleDojoCopy = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function hashString(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function seededUnit(seed) {
    var a = hashString(seed);
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function addPhraseCandidates(out, data, words, group, priority, perfect, targetRating) {
    words.forEach(function (word) {
      var entry = data.words[word];
      if (!entry || !Array.isArray(entry.phrases)) return;
      entry.phrases.forEach(function (phrase) {
        if (!phrase || typeof phrase.text !== 'string') return;
        var rating = Number(phrase.rating);
        if (!isFinite(rating) || rating < 1 || rating > 5) return;
        if (rating === 5 && !perfect) return;
        var distance = Math.abs(rating - targetRating);
        if (distance > 2) return;
        out.push({
          word: word,
          text: phrase.text,
          rating: rating,
          group: group,
          priority: priority,
          distance: distance
        });
      });
    });
  }

  function stage1PhrasePool(s1, perfect, targetRating, data, derived) {
    if (!data || !data.words) return [];
    var foundSet = {};
    s1.found.forEach(function (w) { foundSet[w] = true; });
    var target = derived.stage1Target;
    var missed = target.filter(function (w) { return !foundSet[w]; });
    var found = target.filter(function (w) { return foundSet[w]; });
    var candidates = [];

    if (perfect) {
      addPhraseCandidates(candidates, data, found, 'found', 0, true, targetRating);
      if (!candidates.some(function (c) { return c.rating === 5; })) {
        addPhraseCandidates(
          candidates,
          data,
          Object.keys(data.words),
          'found',
          0,
          true,
          targetRating
        );
      }
    } else if (targetRating <= 3) {
      addPhraseCandidates(candidates, data, missed, 'missed', 0, false, targetRating);
      addPhraseCandidates(candidates, data, found, 'found', 1, false, targetRating);
    } else {
      addPhraseCandidates(candidates, data, found, 'found', 0, false, targetRating);
      addPhraseCandidates(candidates, data, missed, 'missed', 1, false, targetRating);
    }

    if (!candidates.length) {
      addPhraseCandidates(
        candidates,
        data,
        Object.keys(data.words),
        'any',
        0,
        perfect,
        targetRating
      );
    }
    if (!candidates.length) return [];

    var bestDistance = Math.min.apply(
      null,
      candidates.map(function (c) { return c.distance; })
    );
    var close = candidates.filter(function (c) { return c.distance === bestDistance; });
    var bestPriority = Math.min.apply(
      null,
      close.map(function (c) { return c.priority; })
    );
    return close.filter(function (c) { return c.priority === bestPriority; });
  }

  function stage1FallbackTitle(s1, bd, derived) {
    if (
      s1.endedBy === 'foundAll' ||
      s1.found.length === derived.stage1Target.length
    ) {
      return 'Brilliant!';
    }
    var maxScore = derived.stage1MaxScore || 0;
    var ratio = maxScore > 0 ? bd.score / maxScore : 0;
    if (ratio >= 0.85) return 'Brilliant!';
    if (ratio >= 0.65) return 'Pretty close';
    if (ratio >= 0.4) return 'Not bad!';
    if (bd.score > 0) return 'The one that got away...';
    return 'Maybe next time';
  }

  function stage1ResultTitle(s1, bd, context) {
    var derived = context.derived;
    var perfect =
      s1.endedBy === 'foundAll' ||
      s1.found.length === derived.stage1Target.length;
    var maxScore = derived.stage1MaxScore || 0;
    var ratio = maxScore > 0 ? bd.score / maxScore : 0;
    var targetRating;
    if (perfect) targetRating = 5;
    else if (ratio >= 0.75) targetRating = 4;
    else if (ratio >= 0.45) targetRating = 3;
    else if (ratio >= 0.2) targetRating = 2;
    else targetRating = 1;

    var pool = stage1PhrasePool(
      s1, perfect, targetRating, context.subtitles, derived
    );
    if (!pool.length) return stage1FallbackTitle(s1, bd, derived);

    var seed = [
      context.date,
      'stage1-finale',
      targetRating,
      s1.found.slice().sort().join(','),
      (s1.mistakes || []).join(',')
    ].join('|');
    var pick = pool[Math.floor(seededUnit(seed) * pool.length)];
    return pick.text;
  }

  function formatHalfPoints(value) {
    var half = value / 2;
    return (Number.isInteger(half) ? String(half) : half.toFixed(1)) + ' pts';
  }

  return {
    hashString: hashString,
    seededUnit: seededUnit,
    stage1PhrasePool: stage1PhrasePool,
    stage1FallbackTitle: stage1FallbackTitle,
    stage1ResultTitle: stage1ResultTitle,
    formatHalfPoints: formatHalfPoints
  };
});
