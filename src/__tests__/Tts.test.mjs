import test from "node:test";
import assert from "node:assert/strict";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const problems = [];
const mock = { voices: [], speaking: false, paused: false, mode: "works", lastCancel: 0, spoken: [], dropped: 0 };

const synth = {
  getVoices: () => mock.voices,
  addEventListener: () => {},
  get speaking() { return mock.speaking; },
  get pending() { return false; },
  get paused() { return mock.paused; },
  resume() { mock.paused = false; },
  cancel() {
    mock.lastCancel = Date.now();
    mock.speaking = false;
  },
  speak(utterance) {
    if (Date.now() - mock.lastCancel < 50) {
      mock.dropped += 1;
      return;
    }
    if (mock.mode === "silent") return;
    mock.spoken.push({ text: utterance.text, lang: utterance.lang, voice: utterance.voice ? utterance.voice.name : null });
    mock.speaking = true;
    setTimeout(() => utterance.onstart && utterance.onstart(), 20);
    setTimeout(() => { mock.speaking = false; }, 300);
    if (mock.mode === "error") setTimeout(() => utterance.onerror && utterance.onerror({ error: "synthesis-failed" }), 30);
  },
};

globalThis.window = globalThis;
globalThis.speechSynthesis = synth;
globalThis.SpeechSynthesisUtterance = class {
  constructor(text) {
    this.text = text;
  }
};
const bus = new EventTarget();
globalThis.addEventListener = (...args) => bus.addEventListener(...args);
globalThis.removeEventListener = (...args) => bus.removeEventListener(...args);
globalThis.dispatchEvent = (event) => {
  problems.push(event.detail && event.detail.reason);
  return bus.dispatchEvent(event);
};

const { speakZh, speechReport } = await import("../src/lib/tts.js");

test("озвучка запускается, даже если голоса ещё не загрузились", async () => {
  mock.voices = [];
  speakZh("你好");
  await wait(80);
  assert.equal(mock.spoken.length, 1);
  assert.equal(mock.spoken[0].lang, "zh-CN");
  assert.deepEqual(problems, []);
});

test("голоса, появившиеся позже без события, подхватываются и выбирается китайский", async () => {
  mock.voices = [{ name: "English US", lang: "en-US" }, { name: "Google 普通话", lang: "cmn-CN" }, { name: "Taiwan", lang: "zh_TW" }];
  await wait(600);
  assert.deepEqual(speechReport(), { total: 3, chinese: 2 });
  speakZh("你好");
  await wait(80);
  assert.equal(mock.spoken.at(-1).voice, "Google 普通话");
});

test("новый вызов во время озвучки не теряет слово", async () => {
  mock.speaking = true;
  const before = mock.spoken.length;
  speakZh("谢谢");
  await wait(250);
  assert.equal(mock.spoken.length, before + 1);
  assert.equal(mock.dropped, 0);
});

test("если китайского голоса нет, приложение сообщает об этом", async () => {
  mock.voices = [{ name: "English US", lang: "en-US" }];
  problems.length = 0;
  speakZh("你好");
  await wait(120);
  assert.ok(problems.includes("no-voice"));
});

test("если движок молчит, через пару секунд приходит сообщение", async () => {
  mock.voices = [{ name: "Google 普通话", lang: "cmn-CN" }];
  mock.mode = "silent";
  mock.speaking = false;
  problems.length = 0;
  speakZh("你好");
  await wait(2500);
  assert.ok(problems.includes("silent"));
});

test("ошибка синтеза передаётся наружу", async () => {
  mock.mode = "error";
  problems.length = 0;
  speakZh("你好");
  await wait(150);
  assert.ok(problems.includes("synthesis-failed"));
});