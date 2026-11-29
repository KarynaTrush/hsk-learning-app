export function passwordScore(password) {
  const value = password || "";
  if (!value) return 0;
  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;
  return Math.min(4, score);
}

export function passwordLevel(password) {
  const score = passwordScore(password);
  if (score <= 1) return "weak";
  if (score <= 3) return "medium";
  return "strong";
}