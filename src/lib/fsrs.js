const DAY = 86400000;
const DECAY = -0.5;
const FACTOR = 19 / 81;
const MIN_STABILITY = 0.01;
const MAX_INTERVAL_DAYS = 3650;

export const DEFAULT_W = [0.4072, 1.1829, 3.1262, 15.4722, 7.2102, 0.5316, 1.0651, 0.0234, 1.616, 0.1544, 1.0824, 1.9813, 0.0953, 0.2975, 2.2042, 0.2407, 2.9466, 0.5034, 0.6567];

function clamp(value, low, high) {
  return Math.min(Math.max(value, low), high);
}

export function retrievability(elapsedDays, stability) {
  if (!(stability > 0)) return 0;
  return Math.pow(1 + (FACTOR * Math.max(0, elapsedDays)) / stability, DECAY);
}

export function intervalFor(stability, retention = 0.9) {
  return (stability / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
}

export function initDifficulty(grade, w = DEFAULT_W) {
  return clamp(w[4] - Math.exp(w[5] * (grade - 1)) + 1, 1, 10);
}

export function initStability(grade, w = DEFAULT_W) {
  return Math.max(MIN_STABILITY, w[grade - 1]);
}

export function nextDifficulty(difficulty, grade, w = DEFAULT_W) {
  const delta = -w[6] * (grade - 3);
  const damped = difficulty + (delta * (10 - difficulty)) / 9;
  return clamp(w[7] * initDifficulty(4, w) + (1 - w[7]) * damped, 1, 10);
}

export function stabilityAfterSuccess(difficulty, stability, retrieval, grade, w = DEFAULT_W) {
  const hardPenalty = grade === 2 ? w[15] : 1;
  const easyBonus = grade === 4 ? w[16] : 1;
  const growth = Math.exp(w[8]) * (11 - difficulty) * Math.pow(stability, -w[9]) * (Math.exp(w[10] * (1 - retrieval)) - 1) * hardPenalty * easyBonus;
  return Math.max(MIN_STABILITY, stability * (1 + growth));
}

export function stabilityAfterLapse(difficulty, stability, retrieval, w = DEFAULT_W) {
  const next = w[11] * Math.pow(difficulty, -w[12]) * (Math.pow(stability + 1, w[13]) - 1) * Math.exp(w[14] * (1 - retrieval));
  return Math.max(MIN_STABILITY, Math.min(next, stability));
}

export function stabilityShortTerm(stability, grade, w = DEFAULT_W) {
  return Math.max(MIN_STABILITY, stability * Math.exp(w[17] * (grade - 3 + w[18])));
}

export function scheduleCard(card, grade, now = Date.now(), { w = DEFAULT_W, retention = 0.9, prior = null } = {}) {
  const known = card.stability > 0 && card.difficulty > 0 && card.lastReview;
  let stability;
  let difficulty;
  if (!known) {
    const boost = grade > 1 && prior !== null && prior !== undefined ? 0.6 + 1.2 * prior : 1;
    stability = initStability(grade, w) * boost;
    difficulty = initDifficulty(grade, w);
  } else {
    const elapsed = Math.max(0, (now - card.lastReview) / DAY);
    const retrieval = retrievability(elapsed, card.stability);
    difficulty = nextDifficulty(card.difficulty, grade, w);
    if (elapsed < 1) stability = stabilityShortTerm(card.stability, grade, w);
    else if (grade === 1) stability = stabilityAfterLapse(card.difficulty, card.stability, retrieval, w);
    else stability = stabilityAfterSuccess(card.difficulty, card.stability, retrieval, grade, w);
  }
  const failed = grade === 1;
  const interval = failed ? 0 : clamp(Math.round(intervalFor(stability, retention)), 1, MAX_INTERVAL_DAYS);
  return { stability, difficulty, interval, nextReview: failed ? now + 10 * 60 * 1000 : now + interval * DAY };
}