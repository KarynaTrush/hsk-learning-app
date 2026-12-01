import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { createCard, reviewCard, reviewSm2, retrievabilityOf, isDue, dueCards, accuracyOf, masteredCount } from "../src/lib/srs.js";
import { DEFAULT_W, retrievability, intervalFor, initStability, initDifficulty } from "../src/lib/fsrs.js";
import { posteriorFromLevel, posteriorOf, wordPrior, blendKnowledge } from "../src/lib/prior.js";
import { FEATURES, modelUsable, cardFeatures, predictWithModel, recallProbability, forgettingRisk, learnerCounts } from "../src/lib/knowledgeModel.js";
import { difficultyFor, distractorsFor, closenessToTarget } from "../src/lib/adaptive.js";
import { planLesson } from "../src/lib/exercises.js";
import { starsFor, isPass, MAX_STARS, PASS_STARS } from "../src/lib/writingScore.js";
import { passwordLevel, passwordScore } from "../src/lib/passwordStrength.js";
import { setPathData } from "../src/data/path.js";
import { migrateNodeId, migrateProgress, frontierIndex, frontierNodeId, frontierLevel, learnerLevel, NODE_SCHEME, STAR_SCALE } from "../src/lib/progress.js";
import { initialPosterior, updatePosterior, estimate, nextLevel, shouldStop, knownProb, likelihood, MAX_QUESTIONS, MIN_QUESTIONS } from "../src/lib/placement.js";
import { buildRecommendations } from "../src/lib/recommender.js";
import { ACHIEVEMENTS, evaluateAchievements, rankIndex } from "../src/lib/achievements.js";
import { PROVERBS, SEAL_CHOICES, proverbOfDay } from "../src/data/proverbs.js";

{
const DAY = 86400000;
const NOW = 1_700_000_000_000;

test("a new card is immediately due for review", () => {
  const card = createCard("好");
  assert.equal(isDue(card), true);
  assert.equal(card.ease, 2.5);
  assert.equal(card.reps, 0);
});

test("correct answers grow the interval: 1 day, 3 days, then by the ease factor", () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  let card = createCard("好");
  card = reviewSm2(card, 4);
  assert.equal(card.interval, 1);
  card = reviewSm2(card, 4);
  assert.equal(card.interval, 3);
  card = reviewSm2(card, 4);
  assert.ok(card.interval >= 7);
  assert.equal(card.nextReview, NOW + card.interval * DAY);
  mock.timers.reset();
});

test("a mistake resets the streak, counts a lapse and brings the word back in 10 minutes", () => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  let card = reviewSm2(reviewSm2(createCard("好"), 4), 4);
  card = reviewSm2(card, 0);
  assert.equal(card.reps, 0);
  assert.equal(card.interval, 0);
  assert.equal(card.lapses, 1);
  assert.equal(card.nextReview, NOW + 10 * 60 * 1000);
  mock.timers.reset();
});

test("the ease factor never drops below 1.3", () => {
  let card = createCard("好");
  for (let i = 0; i < 30; i++) card = reviewSm2(card, 3);
  assert.equal(card.ease, 1.3);
});

test("dueCards returns only cards whose review time has come", () => {
  const future = createCard("明", { nextReview: Date.now() + DAY });
  const due = createCard("好", { nextReview: Date.now() - 1000 });
  assert.deepEqual(dueCards({ 明: future, 好: due }).map((c) => c.hanzi), ["好"]);
});

test("accuracy and the number of learned words are computed from the cards", () => {
  const words = {
    好: createCard("好", { seen: 4, correct: 3, reps: 3, lapses: 0 }),
    明: createCard("明", { seen: 6, correct: 3, reps: 1, lapses: 4 }),
  };
  assert.equal(accuracyOf(words), 60);
  assert.equal(accuracyOf({}), 0);
  assert.equal(masteredCount(words), 1);
});
}

{
test("no mistakes gives five stars, a single mistake does not wipe out the result", () => {
  assert.equal(starsFor(0, 8), MAX_STARS);
  assert.equal(starsFor(1, 8), 4);
  assert.equal(starsFor(1, 2), 4);
});

test("a pass starts at three stars", () => {
  assert.equal(PASS_STARS, 3);
  assert.equal(isPass(2), false);
  assert.equal(isPass(3), true);
});

test("the score does not grow with the number of mistakes and is always between 1 and 5", () => {
  for (const strokes of [1, 3, 6, 10, 16]) {
    let previous = MAX_STARS;
    for (let mistakes = 0; mistakes <= 20; mistakes++) {
      const stars = starsFor(mistakes, strokes);
      assert.ok(stars <= previous);
      assert.ok(stars >= 1 && stars <= MAX_STARS);
      previous = stars;
    }
  }
});

test("longer characters tolerate more mistakes", () => {
  assert.ok(starsFor(3, 14) > starsFor(3, 4));
});
}

{
test("an empty and a short password are considered weak", () => {
  assert.equal(passwordScore(""), 0);
  assert.equal(passwordLevel("abc"), "weak");
});

test("length, letter case, digits and symbols raise the score", () => {
  assert.equal(passwordLevel("Abcdefg1"), "medium");
  assert.equal(passwordLevel("Abcdefgh12!x"), "strong");
});

test("the score is at most four", () => {
  assert.equal(passwordScore("Abcdefgh12!xyzzzzzz"), 4);
});
}

{
const node = (level, position) => ({ id: level * 1000 + position, level, position, block: { position: 1, title: { ru: "Section" } } });

test("old lesson numbers are converted to the new scheme without collisions", () => {
  assert.equal(migrateNodeId(5), 5);
  assert.equal(migrateNodeId(101), 1001);
  assert.equal(migrateNodeId(300), 2100);
  assert.equal(migrateNodeId(400), 3100);
  assert.equal(migrateNodeId(601), 6001);
});

test("progress migration runs only once and does not change data that is already new", () => {
  const old = { completedNodeIds: [1, 101, 215], activeNodeId: 102, writingStats: { 好: { bestStars: 3 }, 你: { bestStars: 2 }, 他: { bestStars: 1 } } };
  const migrated = migrateProgress(old);
  assert.deepEqual(migrated.completedNodeIds, [1, 1001, 2015]);
  assert.equal(migrated.activeNodeId, 1002);
  assert.equal(migrated.nodeScheme, NODE_SCHEME);
  assert.equal(migrated.starScale, STAR_SCALE);
  assert.deepEqual([migrated.writingStats.好.bestStars, migrated.writingStats.你.bestStars, migrated.writingStats.他.bestStars], [5, 3, 1]);
  assert.deepEqual(migrateProgress(migrated), migrated);
});

test("the map unlocks lessons in order and does not roll back when an old one is repeated", () => {
  setPathData([node(0, 1), node(0, 2), node(1, 1), node(1, 2), node(1, 3)]);
  const done = new Set([0 * 1000 + 1, 0 * 1000 + 2, 1001]);
  assert.equal(frontierNodeId(done), 1002);
  assert.equal(frontierLevel(done), 1);
  done.delete(2);
  assert.equal(frontierNodeId(done), 2);
  assert.equal(frontierIndex(new Set()), 0);
});

test("after all lessons are completed the pointer stays on the last one", () => {
  setPathData([node(0, 1), node(1, 1)]);
  assert.equal(frontierNodeId(new Set([1, 1001])), 1001);
});

test("the learner level is at least one and takes the test result into account", () => {
  setPathData([node(0, 1), node(1, 1)]);
  assert.equal(learnerLevel({ hskLevel: 6, completedNodeIds: [] }), 6);
  assert.equal(learnerLevel({ hskLevel: 0, completedNodeIds: [] }), 1);
});
}

{
function simulate(trueLevel) {
  let post = initialPosterior();
  let asked = 0;
  while (!shouldStop(post, asked)) {
    const level = nextLevel(post, asked);
    const kind = level <= trueLevel ? "correct" : "wrong";
    post = updatePosterior(post, kind, level);
    asked += 1;
  }
  return { post, asked };
}

test("the posterior distribution stays normalized", () => {
  let post = initialPosterior();
  assert.ok(Math.abs(post.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  post = updatePosterior(post, "correct", 3);
  post = updatePosterior(post, "wrong", 5);
  assert.ok(Math.abs(post.reduce((a, b) => a + b, 0) - 1) < 1e-9);
});

test("the \"knows the word\" probabilities and the likelihood behave sensibly", () => {
  assert.ok(knownProb(4, 2) > knownProb(2, 4));
  for (const ell of [0, 3, 6]) {
    const total = likelihood("correct", ell, 3) + likelihood("wrong", ell, 3) + likelihood("unknown", ell, 3);
    assert.ok(Math.abs(total - 1) < 1e-9);
  }
});

test("the test finds a confident learner's level to within one level", () => {
  for (const trueLevel of [1, 2, 3, 4, 5]) {
    const { post, asked } = simulate(trueLevel);
    assert.ok(asked >= MIN_QUESTIONS && asked <= MAX_QUESTIONS, `questions: ${asked}`);
    assert.ok(Math.abs(estimate(post).level - trueLevel) <= 1, `true ${trueLevel}, estimate ${estimate(post).level}`);
  }
});

test("the test never exceeds the maximum number of questions", () => {
  let post = initialPosterior();
  assert.equal(shouldStop(post, MAX_QUESTIONS), true);
  assert.equal(shouldStop(post, 0), false);
});
}

{
const base = { nextNode: { id: 1002 }, completedCount: 3, level: 1 };

test("a beginner is first offered to start a lesson", () => {
  const recs = buildRecommendations({ nextNode: { id: 1 }, completedCount: 0 });
  assert.equal(recs[0].type, "lesson");
  assert.equal(recs[0].reason, "start");
});

test("recommendations are sorted by descending score and numbered", () => {
  const recs = buildRecommendations({ ...base, dueCount: 40, mistakesCount: 12 });
  for (let i = 1; i < recs.length; i++) assert.ok(recs[i - 1].score >= recs[i].score);
  assert.deepEqual(recs.map((r) => r.rank), recs.map((_, i) => i + 1));
});

test("there is at most one recommendation of each type", () => {
  const recs = buildRecommendations({ ...base, dueCount: 10, mistakesCount: 5, toneScores: { 1: [40, 50, 45] } });
  const types = recs.map((r) => r.type);
  assert.equal(new Set(types).size, types.length);
});

test("many words due for review put review above the lesson", () => {
  const recs = buildRecommendations({ ...base, dueCount: 45 });
  assert.equal(recs[0].type, "review");
});

test("a weak tone appears in the recommendations with the tone number", () => {
  const recs = buildRecommendations({ ...base, toneScores: { 3: [30, 40, 35], 1: [90, 95] } });
  const tones = recs.find((r) => r.type === "tones");
  assert.equal(tones.target.tone, 3);
});

test("a character with mistakes that has not reached four stars is suggested for writing", () => {
  const recs = buildRecommendations({ ...base, writingStats: { 好: { mistakes: 5, bestStars: 2 }, 你: { mistakes: 3, bestStars: 5 } } });
  assert.equal(recs.find((r) => r.type === "writing").target.char, "好");
});

test("a weak skill with enough answers makes the lesson a higher priority than usual", () => {
  const plain = buildRecommendations({ ...base }).find((r) => r.type === "lesson");
  const weak = buildRecommendations({ ...base, skills: { listening: { answers: 20, correct: 8 } } }).find((r) => r.type === "lesson");
  assert.equal(weak.reason, "weak");
  assert.ok(weak.score > plain.score);
});
}

{
test("every achievement has a character, a color and a positive goal", () => {
  const ids = new Set();
  for (const a of ACHIEVEMENTS) {
    assert.ok(a.hanzi && a.color && a.goal > 0);
    assert.ok(!ids.has(a.id));
    ids.add(a.id);
  }
});

test("an empty state unlocks no achievements", () => {
  const list = evaluateAchievements({ stats: {}, words: {}, completedNodeIds: [], writingStats: {}, toneScores: {}, readStories: [], grammarStats: {} });
  assert.equal(list.filter((a) => a.unlocked).length, 0);
  assert.ok(list.every((a) => a.percent >= 0 && a.percent <= 100));
});

test("the rank grows with the number of earned awards", () => {
  assert.equal(rankIndex(0), 0);
  assert.equal(rankIndex(3), 1);
  assert.equal(rankIndex(7), 2);
  assert.equal(rankIndex(15), 4);
  assert.equal(rankIndex(99), 4);
});
}

{
test("every proverb is translated into three languages and has pinyin", () => {
  for (const p of PROVERBS) assert.ok(p.zh && p.py && p.ru && p.pl && p.en);
});

test("the proverb of the day stays the same throughout the day and changes the next day", () => {
  const morning = proverbOfDay(new Date(2026, 10, 29, 8, 0));
  const evening = proverbOfDay(new Date(2026, 10, 29, 23, 30));
  const next = proverbOfDay(new Date(2026, 10, 30, 8, 0));
  assert.equal(morning.zh, evening.zh);
  assert.notEqual(morning.zh, next.zh);
});

test("the available seals are not repeated", () => {
  assert.equal(new Set(SEAL_CHOICES).size, SEAL_CHOICES.length);
});
}

{
  const DAY_MS = 86400000;
  const START = 1_700_000_000_000;

  test("the probability of recall decreases over time and equals 90% when the interval equals the stability", () => {
    assert.equal(retrievability(0, 5), 1);
    assert.ok(Math.abs(retrievability(5, 5) - 0.9) < 1e-9);
    let previous = 1;
    for (const days of [0.5, 1, 3, 10, 40, 200]) {
      const value = retrievability(days, 5);
      assert.ok(value < previous);
      previous = value;
    }
  });

  test("interval for the desired probability: 90% gives the stability, 80% is longer, 95% is shorter", () => {
    assert.ok(Math.abs(intervalFor(5, 0.9) - 5) < 1e-9);
    assert.ok(intervalFor(5, 0.8) > 5);
    assert.ok(intervalFor(5, 0.95) < 5);
  });

  test("the higher the grade of the first answer, the greater the stability and the lower the difficulty", () => {
    const stabilities = [1, 2, 3, 4].map((g) => initStability(g));
    const difficulties = [1, 2, 3, 4].map((g) => initDifficulty(g));
    assert.deepEqual([...stabilities].sort((a, b) => a - b), stabilities);
    assert.deepEqual([...difficulties].sort((a, b) => b - a), difficulties);
    assert.equal(stabilities[2], DEFAULT_W[2]);
  });

  test("correct reviews on time grow the stability and the interval", () => {
    let card = reviewCard(createCard("好"), 4, START);
    assert.equal(card.interval, 3);
    let now = START;
    let previousStability = card.stability;
    let previousInterval = card.interval;
    for (let i = 0; i < 4; i++) {
      now += card.interval * DAY_MS;
      card = reviewCard(card, 4, now);
      assert.ok(card.stability > previousStability);
      assert.ok(card.interval > previousInterval);
      previousStability = card.stability;
      previousInterval = card.interval;
    }
    assert.equal(card.reps, 5);
    assert.equal(card.nextReview, now + card.interval * DAY_MS);
  });

  test("a mistake lowers the stability, counts a lapse and brings the word back in 10 minutes", () => {
    let card = reviewCard(reviewCard(createCard("好"), 4, START), 4, START + 3 * DAY_MS);
    const before = card.stability;
    const failedAt = START + 3 * DAY_MS + card.interval * DAY_MS;
    card = reviewCard(card, 1, failedAt);
    assert.ok(card.stability < before);
    assert.equal(card.lapses, 1);
    assert.equal(card.reps, 0);
    assert.equal(card.nextReview, failedAt + 10 * 60 * 1000);
  });

  test("the difficulty stays between 1 and 10", () => {
    let card = createCard("好");
    let now = START;
    for (let i = 0; i < 40; i++) {
      now += Math.max(1, card.interval) * DAY_MS;
      card = reviewCard(card, i % 3 === 0 ? 1 : 5, now);
      assert.ok(card.difficulty >= 1 && card.difficulty <= 10);
    }
  });

  test("a word the learner most likely knows gets a longer first interval", () => {
    const likelyKnown = reviewCard(createCard("好", { prior: 0.92 }), 4, START);
    const likelyNew = reviewCard(createCard("好", { prior: 0.05 }), 4, START);
    const noPrior = reviewCard(createCard("好"), 4, START);
    assert.ok(likelyKnown.interval > noPrior.interval);
    assert.ok(likelyNew.interval < noPrior.interval);
  });

  test("cards in the old SM-2 format are converted to FSRS on the first review", () => {
    const old = { hanzi: "好", ease: 2.3, interval: 8, reps: 3, lapses: 0, seen: 5, correct: 4, lastReview: START - 8 * DAY_MS, nextReview: START };
    const card = reviewCard(old, 4, START);
    assert.ok(card.stability > 0);
    assert.ok(card.difficulty >= 1 && card.difficulty <= 10);
    assert.equal(card.seen, 6);
    assert.equal(card.reps, 4);
  });

  test("the review queue starts with the most forgotten words", () => {
    const recent = reviewCard(createCard("近"), 4, START - 4 * DAY_MS);
    const old = reviewCard(createCard("远"), 4, START - 30 * DAY_MS);
    const due = dueCards({ 近: { ...recent, nextReview: START - 1000 }, 远: { ...old, nextReview: START - 1000 } }, START);
    assert.deepEqual(due.map((c) => c.hanzi), ["远", "近"]);
    assert.ok(retrievabilityOf(old, START) < retrievabilityOf(recent, START));
  });

  test("the initial probability of knowing a word comes from the placement test result", () => {
    const post = posteriorFromLevel(4, 0.8);
    assert.ok(Math.abs(post.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    assert.equal(post.indexOf(Math.max(...post)), 4);
    assert.ok(wordPrior(post, 1) > wordPrior(post, 6));
    assert.equal(wordPrior(null, 3), null);
    assert.equal(posteriorOf({ level: 2, confidence: 0.6 }).length, 7);
    assert.deepEqual(posteriorOf({ level: 2, posterior: [0, 0, 1, 0, 0, 0, 0] }), [0, 0, 1, 0, 0, 0, 0]);
  });

  test("answers shift the knowledge estimate from the initial one toward the observed one", () => {
    assert.ok(blendKnowledge(0.9, 4, 0) < 0.9);
    assert.ok(blendKnowledge(0.1, 4, 4) > 0.1);
    assert.equal(blendKnowledge(null, 0, 0), 0.5);
  });

  test("the app's FSRS calculation matches an independent Python implementation", () => {
    const quality = { 1: 1, 2: 3, 3: 4, 4: 5 };
    let card = createCard("x");
    let now = START;
    let gap = 0;
    const stabilities = [];
    const intervals = [];
    for (const grade of [3, 3, 3, 1, 3, 4]) {
      now += gap * DAY_MS;
      card = reviewCard(card, quality[grade], now);
      stabilities.push(Math.round(card.stability * 10000) / 10000);
      intervals.push(card.interval);
      gap = grade === 1 ? 10 / 1440 : Math.max(1, card.interval);
    }
    assert.deepEqual(stabilities, [3.1262, 11.3884, 36.3937, 4.0787, 5.6767, 42.736]);
    assert.deepEqual(intervals, [3, 11, 36, 0, 6, 43]);
  });
}

{
  const DAY_MS = 86400000;
  const NOW = 1_800_000_000_000;
  const realModel = { version: 1, source: "real", enabled: true, features: FEATURES, mean: [1, 0.5, 0.5, 2, 0.4], scale: [1, 0.2, 0.5, 1, 0.1], coef: [0.3, 0.8, 0.5, -0.4, 0.9], intercept: 0.2, train_answers: 800, test_auc: 0.7 };

  const reference = [
    { label: "first attempt", card: { seen: 0, correct: 0, reps: 0, gap: null }, counts: { seen: 29, correct: 10 }, expected: [0, 0.5, 0.5, 3.433987, 0.354839] },
    { label: "after a correct answer", card: { seen: 2, correct: 1, reps: 1, gap: 8.478486 }, counts: { seen: 246, correct: 71 }, expected: [1.098612, 0.5, 1, 2.249025, 0.290323] },
    { label: "after a mistake", card: { seen: 2, correct: 1, reps: 0, gap: 7.823673 }, counts: { seen: 133, correct: 43 }, expected: [1.098612, 0.5, 0, 2.177438, 0.325926] },
  ];

  for (const item of reference) {
    test(`the app's model features match Python: ${item.label}`, () => {
      const card = item.card.gap === null ? null : { seen: item.card.seen, correct: item.card.correct, reps: item.card.reps, lastReview: NOW - item.card.gap * DAY_MS };
      const features = cardFeatures(card, item.counts, NOW);
      features.forEach((value, i) => assert.ok(Math.abs(value - item.expected[i]) < 1e-5, `${FEATURES[i]}: ${value} vs ${item.expected[i]}`));
    });
  }

  test("the model's prediction equals the sigmoid of a linear combination of standardized features", () => {
    const features = [1.5, 0.6, 1, 2.5, 0.45];
    let z = realModel.intercept;
    features.forEach((v, i) => { z += realModel.coef[i] * ((v - realModel.mean[i]) / realModel.scale[i]); });
    assert.ok(Math.abs(predictWithModel(realModel, features) - 1 / (1 + Math.exp(-z))) < 1e-12);
  });

  test("the model is enabled only if it was trained on real data and is accurate enough", () => {
    assert.equal(modelUsable(realModel), true);
    assert.equal(modelUsable(null), false);
    assert.equal(modelUsable({ ...realModel, enabled: false }), false);
    assert.equal(modelUsable({ ...realModel, source: "demo" }), false);
    assert.equal(modelUsable({ ...realModel, test_auc: 0.55 }), false);
    assert.equal(modelUsable({ ...realModel, train_answers: 100 }), false);
    assert.equal(modelUsable({ ...realModel, features: [...FEATURES].reverse() }), false);
    assert.equal(modelUsable({ ...realModel, scale: [1, 0, 1, 1, 1] }), false);
  });

  test("probability fallbacks: the model, then FSRS, then the placement test estimate, then the default value", () => {
    const card = reviewCard(createCard("好"), 4, NOW - 3 * DAY_MS);
    const counts = { seen: 50, correct: 30 };
    assert.equal(recallProbability({ card, counts, now: NOW, model: realModel }).source, "model");
    const viaFsrs = recallProbability({ card, counts, now: NOW, model: null });
    assert.equal(viaFsrs.source, "fsrs");
    assert.ok(viaFsrs.p > 0.25 && viaFsrs.p <= 1);
    assert.equal(recallProbability({ prior: 0.9, now: NOW }).source, "prior");
    assert.ok(recallProbability({ prior: 0.9, now: NOW }).p > recallProbability({ prior: 0.1, now: NOW }).p);
    assert.deepEqual(recallProbability({ now: NOW }), { p: 0.6, source: "default" });
  });

  test("the forgetting risk grows for words that have not been reviewed for a long time", () => {
    const fresh = reviewCard(createCard("近"), 4, NOW - 1 * DAY_MS);
    const stale = reviewCard(createCard("远"), 4, NOW - 120 * DAY_MS);
    const risk = forgettingRisk({ 近: fresh, 远: stale }, NOW, null);
    assert.equal(risk.total, 2);
    assert.equal(risk.atRisk, 1);
    assert.equal(risk.share, 0.5);
    assert.equal(forgettingRisk({}, NOW, null).share, 0);
    assert.deepEqual(learnerCounts({ 近: fresh, 远: stale }), { seen: 2, correct: 2 });
  });

  test("the recommender takes the forgetting risk into account and records the policy name", () => {
    const plain = buildRecommendations({ nextNode: { id: 1002 }, completedCount: 3, level: 1 });
    assert.ok(plain.every((r) => r.policy === "rules-v1"));
    const risky = buildRecommendations({ nextNode: { id: 1002 }, completedCount: 3, level: 1, dueCount: 0, risk: { total: 20, atRisk: 12, share: 0.6, source: "model" } });
    const review = risky.find((r) => r.type === "review");
    assert.equal(review.params.count, 12);
    assert.ok(risky.every((r) => r.policy === "model-v1"));
    const viaFsrs = buildRecommendations({ nextNode: { id: 1002 }, completedCount: 3, risk: { total: 10, atRisk: 2, share: 0.2, source: "fsrs" } });
    assert.ok(viaFsrs.every((r) => r.policy === "fsrs-v1"));
  });

  const pool = Array.from({ length: 12 }, (_, i) => ({ hanzi: `字${i}`, pinyin: `zì${i}`, hsk: 1, meaning: { ru: `meaning ${i}` } }));
  const meaningOf = (w) => w.meaning.ru;
  const planWith = (recallOf) => planLesson({ words: pool.slice(0, 3), pool, sentencePool: [], lang: "ru", meaningOf, intro: false, recallOf });

  test("difficulty thresholds: too hard, below target, on target, too easy", () => {
    assert.equal(difficultyFor(0.3), "easy");
    assert.equal(difficultyFor(0.6), "medium");
    assert.equal(difficultyFor(0.78), "target");
    assert.equal(difficultyFor(0.95), "hard");
    assert.equal(difficultyFor(null), "target");
    assert.deepEqual(["easy", "medium", "target", "hard"].map(distractorsFor), [1, 2, 3, 3]);
    assert.ok(closenessToTarget(0.78) < closenessToTarget(0.4));
  });

  test("without a forecast the exercises are regular: four options and the previous policy", () => {
    const steps = planWith(null).filter((s) => s.kind === "exercise");
    assert.ok(steps.length >= 3);
    assert.ok(steps.every((s) => s.options.length === 4 && s.policy === "weighted-skill-v1"));
  });

  test("poorly known words get fewer options, and the policy is recorded as adaptive", () => {
    const steps = planWith(() => 0.3).filter((s) => s.kind === "exercise");
    assert.ok(steps.length >= 3);
    assert.ok(steps.every((s) => s.options.length === 2 && s.difficulty === "easy" && s.policy === "adaptive-v1"));
    const medium = planWith(() => 0.6).filter((s) => s.kind === "exercise");
    assert.ok(medium.every((s) => s.options.length === 3));
  });

  test("words the learner knows very well skip the easy translation and get a harder type", () => {
    const steps = planWith(() => 0.97).filter((s) => s.kind === "exercise");
    assert.ok(steps.length >= 1);
    assert.ok(steps.every((s) => s.type !== "choose-meaning" && s.difficulty === "hard"));
  });
}