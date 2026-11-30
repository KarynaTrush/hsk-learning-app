import { scheduleCard, retrievability } from "./fsrs";

const DAY = 86400000;

export function createCard(hanzi, extra = {}) {
  return {
    hanzi,
    ease: 2.5,
    interval: 0,
    reps: 0,
    stability: 0,
    difficulty: 0,
    nextReview: Date.now(),
    lastReview: null,
    lapses: 0,
    seen: 0,
    correct: 0,
    ...extra,
  };
}

export function gradeFromQuality(quality) {
  if (quality < 3) return 1;
  if (quality === 3) return 2;
  if (quality === 4) return 3;
  return 4;
}

function withFsrsState(card, now) {
  if (card.stability > 0 && card.difficulty > 0) return card;
  if (!(card.reps > 0 || card.interval > 0)) return card;
  const days = Math.max(0.5, card.interval || 1);
  const ease = card.ease || 2.5;
  return {
    ...card,
    stability: days,
    difficulty: Math.min(10, Math.max(1, 9 - (ease - 1.3) * (4 / 1.2))),
    lastReview: card.lastReview || now - days * DAY,
  };
}

export function reviewCard(card, quality, now = Date.now()) {
  const grade = gradeFromQuality(quality);
  const base = withFsrsState(card, now);
  const scheduled = scheduleCard(base, grade, now, { prior: card.prior ?? null });
  const failed = grade === 1;
  return {
    ...base,
    ...scheduled,
    seen: (card.seen || 0) + 1,
    correct: (card.correct || 0) + (failed ? 0 : 1),
    reps: failed ? 0 : (card.reps || 0) + 1,
    lapses: (card.lapses || 0) + (failed ? 1 : 0),
    lastReview: now,
  };
}

export function reviewSm2(card, quality, now = Date.now()) {
  const next = { ...card, seen: (card.seen || 0) + 1, lastReview: now };
  if (quality < 3) {
    next.reps = 0;
    next.interval = 0;
    next.lapses = (card.lapses || 0) + 1;
    next.nextReview = now + 10 * 60 * 1000;
    return next;
  }
  next.correct = (card.correct || 0) + 1;
  if (next.reps === 0) next.interval = 1;
  else if (next.reps === 1) next.interval = 3;
  else next.interval = Math.max(1, Math.round(next.interval * next.ease));
  next.reps += 1;
  next.ease = Math.max(1.3, next.ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
  next.nextReview = now + next.interval * DAY;
  return next;
}

export function retrievabilityOf(card, now = Date.now()) {
  if (!(card.stability > 0) || !card.lastReview) return 0;
  return retrievability((now - card.lastReview) / DAY, card.stability);
}

export function isDue(card, now = Date.now()) {
  return !card.nextReview || card.nextReview <= now;
}

export function dueCards(wordsMap, now = Date.now()) {
  return Object.values(wordsMap || {})
    .filter((c) => isDue(c, now))
    .sort((a, b) => retrievabilityOf(a, now) - retrievabilityOf(b, now));
}

export function accuracyOf(wordsMap) {
  const list = Object.values(wordsMap || {});
  const seen = list.reduce((s, w) => s + (w.seen || 0), 0);
  const correct = list.reduce((s, w) => s + (w.correct || 0), 0);
  if (seen === 0) return 0;
  return Math.round((correct / seen) * 100);
}

export function masteredCount(wordsMap) {
  return Object.values(wordsMap || {}).filter((w) => (w.reps || 0) >= 2 && (w.lapses || 0) < 3).length;
}