import { knownProb } from "./placement";

const LEVEL_COUNT = 7;

export function posteriorFromLevel(level, confidence = 0.7) {
  const center = Math.min(LEVEL_COUNT - 1, Math.max(0, Math.round(level)));
  const share = Math.min(0.99, Math.max(0.2, confidence));
  const rest = (1 - share) / (LEVEL_COUNT - 1);
  return Array.from({ length: LEVEL_COUNT }, (_, i) => (i === center ? share : rest));
}

export function posteriorOf(placementResult) {
  if (!placementResult) return null;
  if (Array.isArray(placementResult.posterior) && placementResult.posterior.length === LEVEL_COUNT) return placementResult.posterior;
  if (Number.isFinite(placementResult.level)) return posteriorFromLevel(placementResult.level, placementResult.confidence || 0.7);
  return null;
}

export function wordPrior(posterior, wordLevel) {
  if (!posterior || !wordLevel) return null;
  const value = posterior.reduce((sum, p, ell) => sum + p * knownProb(ell, wordLevel), 0);
  return Math.round(value * 1000) / 1000;
}

export function blendKnowledge(prior, seen, correct, strength = 3) {
  const base = prior === null || prior === undefined ? 0.5 : prior;
  return (base * strength + correct) / (strength + seen);
}