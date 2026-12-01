import { retrievability } from "./fsrs";

const DAY = 86400000;
const GUESS = 0.25;
const RISK_LEVEL = 0.7;

export const FEATURES = ["log_prev_attempts", "prev_rate", "last_correct", "log_days_since", "learner_rate"];
export const MIN_TRAIN_ANSWERS = 500;
export const MIN_TEST_AUC = 0.6;

function clamp(value, low, high) {
  return Math.min(Math.max(value, low), high);
}

export function modelUsable(model) {
  if (!model || model.enabled !== true || model.source !== "real") return false;
  if (!Array.isArray(model.features) || model.features.length !== FEATURES.length) return false;
  if (!FEATURES.every((name, i) => model.features[i] === name)) return false;
  for (const list of [model.mean, model.scale, model.coef]) {
    if (!Array.isArray(list) || list.length !== FEATURES.length) return false;
  }
  if (!model.scale.every((s) => s > 0)) return false;
  return model.train_answers >= MIN_TRAIN_ANSWERS && model.test_auc >= MIN_TEST_AUC;
}

export function learnerCounts(words) {
  let seen = 0;
  let correct = 0;
  for (const card of Object.values(words || {})) {
    seen += card.seen || 0;
    correct += card.correct || 0;
  }
  return { seen, correct };
}

export function cardFeatures(card, counts, now = Date.now()) {
  const seen = card ? card.seen || 0 : 0;
  const correct = card ? card.correct || 0 : 0;
  const days = card && card.lastReview ? Math.max(0, (now - card.lastReview) / DAY) : 30;
  return [
    Math.log1p(seen),
    (correct + 1) / (seen + 2),
    seen === 0 ? 0.5 : card.reps > 0 ? 1 : 0,
    Math.log1p(days),
    clamp((counts.correct + 1) / (counts.seen + 2), 0.01, 0.99),
  ];
}

export function predictWithModel(model, features) {
  let z = model.intercept;
  for (let i = 0; i < FEATURES.length; i++) z += model.coef[i] * ((features[i] - model.mean[i]) / model.scale[i]);
  return 1 / (1 + Math.exp(-z));
}

export function recallProbability({ card = null, counts = { seen: 0, correct: 0 }, prior = null, now = Date.now(), model = null }) {
  if (modelUsable(model)) return { p: predictWithModel(model, cardFeatures(card, counts, now)), source: "model" };
  if (card && card.stability > 0 && card.lastReview) {
    const r = retrievability((now - card.lastReview) / DAY, card.stability);
    return { p: GUESS + (1 - GUESS) * r, source: "fsrs" };
  }
  if (prior !== null && prior !== undefined) return { p: GUESS + (1 - GUESS) * prior, source: "prior" };
  return { p: 0.6, source: "default" };
}

export function forgettingRisk(words, now = Date.now(), model = null) {
  const counts = learnerCounts(words);
  let total = 0;
  let atRisk = 0;
  let source = "fsrs";
  for (const card of Object.values(words || {})) {
    if (!(card.seen > 0)) continue;
    const result = recallProbability({ card, counts, now, model });
    source = result.source;
    total += 1;
    if (result.p < RISK_LEVEL) atRisk += 1;
  }
  return { total, atRisk, share: total ? atRisk / total : 0, source };
}