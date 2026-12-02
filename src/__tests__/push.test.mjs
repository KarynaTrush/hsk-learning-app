import test from "node:test";
import assert from "node:assert/strict";
import { buildMessage, countDue, isReminderTime, localParts, previousDateKey, reminderContext } from "../supabase/functions/send-reminders/logic.js";
import { urlBase64ToUint8Array, reminderEnvironment, pushConfigured, timeZone } from "../src/lib/push.js";

const NOW = new Date("2026-12-01T18:00:00Z");

test("local time is calculated from the user's time zone", () => {
  assert.deepEqual(localParts(NOW, "Europe/Warsaw"), { hour: 19, dateKey: "2026-12-01" });
  assert.deepEqual(localParts(NOW, "UTC"), { hour: 18, dateKey: "2026-12-01" });
  assert.deepEqual(localParts(NOW, "Asia/Tokyo"), { hour: 3, dateKey: "2026-12-02" });
  assert.deepEqual(localParts(NOW, "America/New_York"), { hour: 13, dateKey: "2026-12-01" });
});

test("an unknown time zone does not break the calculation and falls back to UTC", () => {
  assert.deepEqual(localParts(NOW, "Nowhere/Land"), { hour: 18, dateKey: "2026-12-01" });
});

test("local midnight counts as hour 0, not 24", () => {
  assert.equal(localParts(new Date("2026-12-01T23:30:00Z"), "Europe/Warsaw").hour, 0);
});

test("the previous date handles month and year boundaries", () => {
  assert.equal(previousDateKey("2026-12-01"), "2026-11-30");
  assert.equal(previousDateKey("2027-01-01"), "2026-12-31");
  assert.equal(previousDateKey("2028-03-01"), "2028-02-29");
});

test("a reminder is sent at the chosen hour and once a day", () => {
  const sub = { tz: "Europe/Warsaw", remind_hour: 19, last_sent_on: null };
  assert.equal(isReminderTime(NOW, sub), true);
  assert.equal(isReminderTime(NOW, { ...sub, remind_hour: 20 }), false);
  assert.equal(isReminderTime(NOW, { ...sub, last_sent_on: "2026-12-01" }), false);
  assert.equal(isReminderTime(NOW, { ...sub, last_sent_on: "2026-11-30" }), true);
});

test("only words whose review time has come are counted", () => {
  const nowMs = NOW.getTime();
  const words = {
    a: { seen: 3, nextReview: nowMs - 1000 },
    b: { seen: 2, nextReview: nowMs + 86400000 },
    c: { seen: 0, nextReview: nowMs - 1000 },
    d: { seen: 1 },
  };
  assert.equal(countDue(words, nowMs), 1);
  assert.equal(countDue(null, nowMs), 0);
});

test("the review message is in the user's language", () => {
  const context = { due: 12, streakCount: 0, studiedToday: false, streakAlive: false };
  assert.match(buildMessage("ru", context).body, /12/);
  assert.equal(buildMessage("pl", context).title, "Czas powtórzyć słowa");
  assert.equal(buildMessage("en", context).title, "Time to review your words");
  assert.equal(buildMessage("xx", context).title, "Пора повторить слова");
});

test("users who have already studied today get no reminder", () => {
  assert.equal(buildMessage("ru", { due: 30, streakCount: 9, studiedToday: true, streakAlive: true }), null);
});

test("if there are no words due but the streak is at risk, the reminder is about the streak", () => {
  const message = buildMessage("en", { due: 0, streakCount: 5, studiedToday: false, streakAlive: true });
  assert.equal(message.title, "Keep your streak going");
  assert.match(message.body, /5/);
  assert.equal(buildMessage("ru", { due: 0, streakCount: 1, studiedToday: false, streakAlive: true }), null);
  assert.equal(buildMessage("ru", { due: 0, streakCount: 5, studiedToday: false, streakAlive: false }), null);
});

test("the user's context is built from their progress and local date", () => {
  const row = { words: { a: { seen: 2, nextReview: NOW.getTime() - 5 } }, streak: { count: 4, lastDate: "2026-11-30" } };
  assert.deepEqual(reminderContext(row, NOW, "Europe/Warsaw"), { due: 1, streakCount: 4, studiedToday: false, streakAlive: true });
  const today = { words: {}, streak: { count: 4, lastDate: "2026-12-01" } };
  assert.equal(reminderContext(today, NOW, "Europe/Warsaw").studiedToday, true);
  assert.deepEqual(reminderContext(undefined, NOW, "UTC"), { due: 0, streakCount: 0, studiedToday: false, streakAlive: false });
});

test("the VAPID key is converted from base64 to bytes", () => {
  const bytes = urlBase64ToUint8Array("AQID_w");
  assert.deepEqual([...bytes], [1, 2, 3, 255]);
});

test("without a VAPID key the reminder feature is considered not configured", () => {
  assert.equal(pushConfigured(), false);
  assert.equal(reminderEnvironment(), "not-configured");
  assert.equal(typeof timeZone(), "string");
});