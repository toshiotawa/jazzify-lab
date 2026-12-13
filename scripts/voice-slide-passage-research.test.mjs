import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyPassages } from "./voice-slide-passage-research.mjs";
const c = {
  startMs: 100,
  endMs: 200,
  windows: [
    [61, 110, 120],
    [62, 120, 130],
    [63, 140, 150],
  ],
  ambiguous: [[130, 140]],
};
const e = (note, modelMs) => ({ note, modelMs, timeMs: 999 });
test("valid optional crossings occur once in directional order; upper boundary excluded", () => {
  const x = classifyPassages(
    [e(61, 110), e(61, 111), e(62, 120), e(63, 150), e(63, 149)],
    c,
    [60, 64],
  );
  assert.equal(x.passage.length, 3);
  assert.deepEqual(
    x.unresolved.map((y) => y.reason),
    ["repeated-passage", "outside-certified-window"],
  );
});
test("reverse, wrong time, ambiguous and missing acoustic timestamp never forgiven", () => {
  const x = classifyPassages(
    [
      e(62, 121),
      e(61, 112),
      e(61, 100),
      e(63, 135),
      { note: 63, timeMs: 145 },
      e(61, 99),
      e(59, 120),
    ],
    c,
    [60, 64],
  );
  assert.equal(x.passage.length, 1);
  assert.deepEqual(
    x.unresolved.map((y) => y.reason),
    [
      "wrong-order",
      "outside-certified-window",
      "ambiguous-interval",
      "no-acoustic-timestamp",
    ],
  );
  assert.equal(x.unrelated.length, 2);
});
test("descending and duplicate events require strict direction", () => {
  const d = {
    startMs: 100,
    endMs: 200,
    windows: [
      [63, 110, 120],
      [62, 120, 130],
      [61, 140, 150],
    ],
  };
  const x = classifyPassages(
    [e(63, 110), e(62, 120), e(63, 111), e(61, 140)],
    d,
    [64, 60],
  );
  assert.equal(x.passage.length, 3);
  assert.equal(x.unresolved[0].reason, "repeated-passage");
});
test("outside boundaries, endpoint and no slide", () => {
  assert.equal(
    classifyPassages([e(61, 200), e(60, 120)], c, [60, 64]).unrelated.length,
    2,
  );
  assert.deepEqual(classifyPassages([e(61, 115)], null, [60, 64]), {
    passage: [],
    unresolved: [],
    unrelated: [],
  });
});
