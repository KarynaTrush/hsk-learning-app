export const TARGET_LOW = 0.7;
export const TARGET_HIGH = 0.85;
export const TARGET_CENTER = 0.78;

export function difficultyFor(p) {
  if (p === null || p === undefined || Number.isNaN(p)) return "target";
  if (p < 0.5) return "easy";
  if (p < TARGET_LOW) return "medium";
  if (p <= 0.9) return "target";
  return "hard";
}

export function distractorsFor(level) {
  if (level === "easy") return 1;
  if (level === "medium") return 2;
  return 3;
}

export function closenessToTarget(p) {
  return Math.abs((p === null || p === undefined ? TARGET_CENTER : p) - TARGET_CENTER);
}