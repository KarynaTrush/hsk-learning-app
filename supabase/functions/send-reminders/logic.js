const MESSAGES = {
  ru: {
    reviewTitle: "Пора повторить слова",
    reviewBody: (n) => `В очереди на повторение: ${n}. Хватит пары минут.`,
    streakTitle: "Не прерывайте серию",
    streakBody: (n) => `Вы занимаетесь ${n} дн. подряд. Один короткий урок сохранит серию.`,
  },
  pl: {
    reviewTitle: "Czas powtórzyć słowa",
    reviewBody: (n) => `W kolejce do powtórki: ${n}. Wystarczy kilka minut.`,
    streakTitle: "Nie przerywaj serii",
    streakBody: (n) => `Uczysz się już ${n} dni z rzędu. Jedna krótka lekcja ocali serię.`,
  },
  en: {
    reviewTitle: "Time to review your words",
    reviewBody: (n) => `Waiting for review: ${n}. A couple of minutes is enough.`,
    streakTitle: "Keep your streak going",
    streakBody: (n) => `You have studied ${n} days in a row. One short lesson keeps it alive.`,
  },
};

export function localParts(date, timeZone) {
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat("en-CA", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit" });
  } catch {
    formatter = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit" });
  }
  const parts = formatter.formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type).value;
  return { hour: Number(get("hour")), dateKey: `${get("year")}-${get("month")}-${get("day")}` };
}

export function previousDateKey(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d - 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function isReminderTime(now, subscription) {
  const { hour, dateKey } = localParts(now, subscription.tz);
  return hour === subscription.remind_hour && subscription.last_sent_on !== dateKey;
}

export function countDue(words, nowMs) {
  return Object.values(words || {}).filter((card) => card && card.seen > 0 && card.nextReview && card.nextReview <= nowMs).length;
}

export function reminderContext(row, now, timeZone) {
  const { dateKey } = localParts(now, timeZone);
  const streak = row && row.streak ? row.streak : {};
  const last = streak.lastDate || null;
  return {
    due: countDue(row && row.words, now.getTime()),
    streakCount: streak.count || 0,
    studiedToday: last === dateKey,
    streakAlive: last === previousDateKey(dateKey),
  };
}

export function buildMessage(lang, context) {
  const text = MESSAGES[lang] || MESSAGES.ru;
  if (context.studiedToday) return null;
  if (context.due >= 1) return { title: text.reviewTitle, body: text.reviewBody(context.due), tag: "xinna-reminder", url: "/" };
  if (context.streakAlive && context.streakCount >= 2) return { title: text.streakTitle, body: text.streakBody(context.streakCount), tag: "xinna-reminder", url: "/" };
  return null;
}