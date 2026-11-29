const WATCHDOG_MS = 2200;
const CANCEL_DELAY_MS = 90;
export const SPEECH_PROBLEM_EVENT = "xinna:speech-problem";

let voiceList = [];
let current = null;
let problemTimer = 0;
let initDone = false;

export function ttsSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

function extractChineseOnly(text) {
  if (!text) return "";
  const matches = String(text).match(/[\u4e00-\u9fff，。！？、]+/g);
  return matches ? matches.join(" ") : "";
}

function refreshVoices() {
  if (!ttsSupported()) return;
  voiceList = window.speechSynthesis.getVoices() || [];
}

function zhVoices() {
  return voiceList.filter((v) => /^(zh|cmn)/i.test(String(v.lang || "").replace("_", "-")));
}

function pickBestZhVoice() {
  const list = zhVoices();
  if (!list.length) return null;
  const mainland = list.filter((v) => /CN|Hans/i.test(v.lang));
  const pool = mainland.length ? mainland : list;
  return pool.find((v) => /Tingting|Xiaoxiao|Yunxi|Google|Natural|Premium|Enhanced/i.test(v.name)) || pool[0];
}

function reportProblem(reason) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(SPEECH_PROBLEM_EVENT, { detail: { reason } }));
}

export function initSpeech() {
  if (!ttsSupported() || initDone) return;
  initDone = true;
  const synth = window.speechSynthesis;
  refreshVoices();
  if (synth.addEventListener) synth.addEventListener("voiceschanged", refreshVoices);
  else synth.onvoiceschanged = refreshVoices;
  let tries = 0;
  const poll = setInterval(() => {
    refreshVoices();
    tries += 1;
    if (voiceList.length || tries > 12) clearInterval(poll);
  }, 250);
  window.addEventListener(
    "pointerdown",
    () => {
      refreshVoices();
      if (synth.paused) synth.resume();
    },
    { once: true, passive: true }
  );
}

export function speechReport() {
  refreshVoices();
  return { total: voiceList.length, chinese: zhVoices().length };
}

export function speakZh(text, rate = 0.88) {
  if (!ttsSupported() || !text) return;
  const clean = extractChineseOnly(text);
  if (!clean) return;
  initSpeech();
  refreshVoices();
  const synth = window.speechSynthesis;
  const voice = pickBestZhVoice();
  if (voiceList.length > 0 && !voice) reportProblem("no-voice");

  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.lang = voice?.lang || "zh-CN";
  if (voice) utterance.voice = voice;
  utterance.rate = rate;
  utterance.pitch = 1;
  utterance.volume = 1;

  let started = false;
  utterance.onstart = () => {
    started = true;
    clearTimeout(problemTimer);
  };
  utterance.onerror = (e) => {
    if (e && e.error && e.error !== "canceled" && e.error !== "interrupted") reportProblem(e.error);
  };
  current = utterance;

  const go = () => {
    if (current !== utterance) return;
    if (synth.paused) synth.resume();
    synth.speak(utterance);
    clearTimeout(problemTimer);
    problemTimer = setTimeout(() => {
      if (!started && current === utterance && !synth.speaking) reportProblem("silent");
    }, WATCHDOG_MS);
  };

  if (synth.speaking || synth.pending) {
    synth.cancel();
    setTimeout(go, CANCEL_DELAY_MS);
  } else {
    go();
  }
}

export function stopSpeech() {
  if (!ttsSupported()) return;
  clearTimeout(problemTimer);
  current = null;
  window.speechSynthesis.cancel();
}

if (typeof window !== "undefined") initSpeech();