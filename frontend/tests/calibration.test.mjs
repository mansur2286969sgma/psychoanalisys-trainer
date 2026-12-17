import test from "node:test";
import assert from "node:assert/strict";
import { summarize, finalScore } from "../src/lib/calibration.ts";

test("calibration verdicts", () => {
  assert.equal(summarize([]), null);
  assert.equal(summarize([{ confidence: 90, score: 40 }]).verdict, "few");
  const over = summarize([{ confidence: 90, score: 50 }, { confidence: 80, score: 60 }, { confidence: 90, score: 55 }]);
  assert.equal(over.verdict, "overconfident");
  assert.equal(over.gap, 32);
  assert.equal(summarize([{ confidence: 30, score: 80 }, { confidence: 40, score: 70 }, { confidence: 20, score: 75 }]).verdict, "underconfident");
  assert.equal(summarize([{ confidence: 70, score: 65 }, { confidence: 60, score: 70 }, { confidence: 80, score: 72 }]).verdict, "calibrated");
});

test("teacher score overrides automatic score", () => {
  assert.equal(finalScore({ score: 90, teacherReview: { score: 60 } }), 60);
  assert.equal(finalScore({ score: 90, teacherReview: { score: null } }), 90);
  assert.equal(finalScore({ score: 90 }), 90);
});
