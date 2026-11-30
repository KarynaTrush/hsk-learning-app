import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { placeTip, pickSide, MARGIN } from "../src/components/tour/placement.js";
import { buildGrammarExercises } from "../src/lib/grammarExercises.js";
import { buildContent } from "../src/data/buildContent.js";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

{
const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });

const cases = [
  ["меню на компьютере", box(12, 270, 205, 58), { w: 360, h: 210 }, { w: 1440, h: 800 }, "right"],
  ["низкое окно", box(12, 440, 205, 58), { w: 360, h: 230 }, { w: 1440, h: 520 }, "right"],
  ["язык в шапке", box(1180, 14, 150, 40), { w: 360, h: 190 }, { w: 1440, h: 800 }, "bottom"],
  ["аватар у края", box(1388, 12, 40, 40), { w: 360, h: 190 }, { w: 1440, h: 800 }, "bottom"],
  ["нижнее меню на телефоне", box(130, 730, 62, 56), { w: 366, h: 200 }, { w: 390, h: 800 }, "top"],
  ["иконка на телефоне", box(250, 10, 36, 36), { w: 366, h: 180 }, { w: 390, h: 800 }, "bottom"],
];

for (const [name, rect, tip, viewport, side] of cases) {
  test(`карточка тура: ${name}`, () => {
    const placed = placeTip(rect, tip, viewport);
    assert.equal(placed.side, side);
    assert.ok(placed.left >= 0 && placed.top >= 0);
    assert.ok(placed.left + tip.w <= viewport.w && placed.top + tip.h <= viewport.h);
    const overlaps = placed.left < rect.right && placed.left + tip.w > rect.left && placed.top < rect.bottom && placed.top + tip.h > rect.top;
    assert.equal(overlaps, false);
    const vertical = placed.side === "left" || placed.side === "right";
    const center = vertical ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
    const arrowAt = (vertical ? placed.top : placed.left) + placed.arrow;
    const limit = vertical ? tip.h - 24 : tip.w - 24;
    assert.ok(Math.abs(arrowAt - center) < 1 || placed.arrow === 24 || placed.arrow === limit);
  });
}

test("приветствие без цели показывается по центру", () => {
  const placed = placeTip(null, { w: 360, h: 240 }, { w: 1440, h: 800 });
  assert.equal(placed.side, "center");
  assert.equal(placed.left, 540);
  assert.ok(placed.top >= MARGIN);
});

test("если места нет ни с одной стороны, выбирается нижняя", () => {
  assert.equal(pickSide(box(0, 0, 300, 300), { w: 400, h: 400 }, { w: 320, h: 320 }), "bottom");
});
}

{
const words = new Set(["我", "你", "是", "学生", "老师", "不", "吗", "很", "喜欢", "喝", "茶", "咖啡", "他", "她"]);
const lookup = (w) => (words.has(w) ? { hanzi: w } : undefined);
const example = (zh, py, ru) => ({ zh, py, ru, en: ru, pl: ru });

const topics = [
  { id: 1, level: 1, pattern: "主语 + 是 + 名词", examples: [example("我是学生。", "wǒ shì xuésheng", "Я студент."), example("他是老师。", "tā shì lǎoshī", "Он учитель."), example("你是学生吗？", "nǐ shì xuésheng ma", "Ты студент?"), example("她不是老师。", "tā bú shì lǎoshī", "Она не учитель.")] },
  { id: 2, level: 1, pattern: "很 + 形容词", examples: [example("我很喜欢茶。", "wǒ hěn xǐhuan chá", "Мне очень нравится чай."), example("他很喜欢咖啡。", "tā hěn xǐhuan kāfēi", "Ему очень нравится кофе.")] },
  { id: 3, level: 1, pattern: "", examples: [example("好。", "hǎo", "Хорошо.")] },
  { id: 4, level: 1, pattern: "了", examples: [] },
];

test("правило с примерами даёт до шести упражнений трёх видов", () => {
  const list = buildGrammarExercises(topics[0], topics, { lookup, lang: "ru" });
  assert.ok(list.length >= 3 && list.length <= 6);
  assert.ok(new Set(list.map((x) => x.type)).size >= 2);
});

test("правило без примеров не даёт упражнений", () => {
  assert.equal(buildGrammarExercises(topics[3], topics, { lookup, lang: "ru" }).length, 0);
});

test("у каждого упражнения есть идентификатор и тип", () => {
  const list = buildGrammarExercises(topics[1], topics, { lookup, lang: "ru" });
  for (const item of list) {
    assert.ok(item.type);
    assert.ok(item.id !== undefined || item.ref !== undefined || item.prompt !== undefined);
  }
});
}

{
const lesson = (id, level, position, block) => ({
  id, slug: `l${id}`, hsk_level: level, position, icon: "", title_ru: "Урок", title_pl: "Lekcja", title_en: "Lesson",
  block_position: block, block_ru: "Раздел", block_pl: "Dział", block_en: "Section",
});

const raw = {
  lessons: [lesson(1, 1, 1, 1), lesson(2, 1, 2, 1), lesson(3, 5, 1, 1), lesson(4, 6, 1, 1)],
  lessonWords: [],
  texts: [], sentences: [], textVocab: [], lessonNotes: [], lessonSentences: [], lessonQuiz: [],
  grammar: [{ id: 1, hsk_level: 1, position: 1, pattern: "", title_ru: "Т", title_pl: "T", title_en: "T", body_ru: "", body_pl: "", body_en: "", examples: "не массив" }],
  dictionary: [{ hanzi: "你好", pinyin: "nǐ hǎo", hsk_level: 1, meaning_en: "hello", meaning_ru: "привет", meaning_pl: "cześć" }],
  lessonSlides: [
    { id: 1, lesson_id: 1, position: 1, kind: "words", payload: { items: [{ hanzi: "你好", pinyin: "nǐ hǎo", m: "здравствуйте" }, { hanzi: "谢谢", pinyin: "xièxie", m: "спасибо" }] } },
    { id: 2, lesson_id: 2, position: 1, kind: "write", payload: { items: [{ hanzi: "好", pinyin: "hǎo", m: "хорошо" }] } },
  ],
};

test("номера уроков разных уровней не пересекаются", () => {
  const { nodes } = buildContent(raw);
  assert.deepEqual(nodes.map((n) => n.id), [1001, 1002, 5001, 6001]);
  assert.equal(new Set(nodes.map((n) => n.id)).size, nodes.length);
});

test("слова из слайдов попадают в словарь урока без таблицы lesson_words", () => {
  const { nodes, vocab } = buildContent(raw);
  const first = nodes.find((n) => n.id === 1001);
  assert.deepEqual(first.wordHanzi, ["你好", "谢谢"]);
  assert.equal(first.wordCount, 2);
  assert.ok(vocab.find((w) => w.hanzi === "好"));
});

test("для слова из слайда берётся перевод из словаря, если он есть", () => {
  const { vocab } = buildContent(raw);
  const word = vocab.find((w) => w.hanzi === "你好");
  assert.equal(word.meaning.en, "hello");
  assert.equal(word.hsk, 1);
});

test("примеры грамматики всегда массив, даже если в базе лежит другое", () => {
  const { grammar } = buildContent(raw);
  assert.ok(Array.isArray(grammar[0].examples));
});
}

{
test("во всех трёх языках одинаковые ключи переводов", () => {
  const result = spawnSync(process.execPath, ["scripts/check-i18n.mjs"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("файлы переводов — корректный JSON без пустых значений", () => {
  const empty = [];
  const walk = (value, path) => {
    if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) walk(v, `${path}.${k}`);
    else if (typeof value === "string" && value.trim() === "") empty.push(path);
  };
  for (const lang of ["ru", "pl", "en"]) walk(JSON.parse(readFileSync(`src/i18n/locales/${lang}.json`, "utf8")), lang);
  assert.deepEqual(empty, []);
});
}