import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { detectPitch, contourFromFrames, scoreContour } from "../src/lib/pitch.js";

{
const SR = 44100;
const WIN = 2048;
const HOP = Math.round(SR * 0.025);
const SHAPES = {
  1: [[0, 0], [1, 0]],
  2: [[0, -2.5], [1, 3]],
  3: [[0, 0], [0.4, -4], [1, 1]],
  4: [[0, 3], [1, -4]],
};

function makeRandom(seed) {
  let state = seed;
  const next = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(next() + 1e-9)) * Math.cos(2 * Math.PI * next());
  return { next, gauss };
}

function lerp(keys, t) {
  let k = 0;
  while (k < keys.length - 2 && t > keys[k + 1][0]) k++;
  const [t0, v0] = keys[k];
  const [t1, v1] = keys[k + 1];
  return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
}

function synth(tone, base, amp, seed) {
  const { gauss } = makeRandom(seed);
  const lead = Math.round(SR * 0.25);
  const body = Math.round(SR * 0.65);
  const tail = Math.round(SR * 0.2);
  const out = new Float32Array(lead + body + tail);
  let phase = 0;
  let drift = 0;
  for (let i = 0; i < out.length; i++) {
    let sample = 0.002 * gauss();
    if (i >= lead && i < lead + body) {
      const t = (i - lead) / body;
      if (i % 600 === 0) drift = Math.max(-0.8, Math.min(0.8, drift + 0.12 * gauss()));
      let st = lerp(SHAPES[tone], t) + drift;
      if (t < 0.06) st -= 1.5 * (1 - t / 0.06);
      phase += (2 * Math.PI * base * Math.pow(2, st / 12)) / SR;
      const envelope = Math.min(1, t / 0.08, (1 - t) / 0.12);
      let value = 0;
      for (let h = 1; h <= 6; h++) value += Math.sin(h * phase) / h;
      sample += amp * envelope * value * 0.55;
    }
    out[i] = sample;
  }
  return out;
}

function frames(signal) {
  const list = [];
  for (let start = 0; start + WIN <= signal.length; start += HOP) {
    const result = detectPitch(signal.subarray(start, start + WIN), SR);
    if (result) list.push({ t: ((start + WIN / 2) / SR) * 1000, ...result });
  }
  return list;
}

test("верный тон получает высокий балл при разной высоте голоса и громкости", () => {
  for (const tone of [1, 2, 3, 4]) {
    for (const [base, amp] of [[110, 0.35], [220, 0.35], [130, 0.03], [260, 0.03]]) {
      const extracted = contourFromFrames(frames(synth(tone, base, amp, tone * 100 + base)));
      assert.ok(extracted, `тон ${tone}, ${base} Гц, громкость ${amp}: голос не найден`);
      const scored = scoreContour(extracted.contour, tone);
      assert.equal(scored.best.tone, tone, `тон ${tone}, ${base} Гц, громкость ${amp}: определён как ${scored.best.tone}`);
      assert.ok(scored.score >= 70, `тон ${tone}, ${base} Гц, громкость ${amp}: балл ${scored.score}`);
    }
  }
});

test("неверный тон получает низкий балл", () => {
  for (const [spoken, target] of [[1, 2], [2, 4], [4, 1], [2, 1], [4, 2]]) {
    const extracted = contourFromFrames(frames(synth(spoken, 180, 0.2, spoken * 7)));
    assert.ok(scoreContour(extracted.contour, target).score < 60, `сказан ${spoken}, цель ${target}`);
  }
});

test("шум и тишина не принимаются за голос", () => {
  const { gauss } = makeRandom(7);
  for (const amp of [0.0005, 0.002, 0.02]) {
    const noise = new Float32Array(SR).map(() => amp * gauss());
    assert.equal(contourFromFrames(frames(noise)), null);
  }
});

test("слишком короткая запись отклоняется", () => {
  const few = [{ t: 0, freq: 200, clarity: 0.9, rms: 0.1 }, { t: 25, freq: 201, clarity: 0.9, rms: 0.1 }];
  assert.equal(contourFromFrames(few), null);
});

test("ровный высокий тон засчитывается и на другой высоте", () => {
  const high = contourFromFrames(frames(synth(1, 260, 0.3, 1)));
  const low = contourFromFrames(frames(synth(1, 100, 0.3, 2)));
  assert.ok(scoreContour(high.contour, 1).score >= 90);
  assert.ok(scoreContour(low.contour, 1).score >= 90);
});
}