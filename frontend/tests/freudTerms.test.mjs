import test from "node:test";
import assert from "node:assert/strict";
import { questionTerms } from "../src/lib/freudTerms.ts";

test("russian, kazakh and english questions become english search terms", () => {
  assert.deepEqual(questionTerms("Почему сновидение — исполнение желания?"), ["dream", "wish"]);
  assert.deepEqual(questionTerms("Как толпа влияет на человека?"), ["group"]);
  assert.deepEqual(questionTerms("Түс туралы не айтты?"), ["dream"]);
  assert.deepEqual(questionTerms("What did Freud say about slips of the tongue?"), ["slips", "tongue"]);
});

test("short stems do not match inside longer words", () => {
  assert.deepEqual(questionTerms("Анализ снаружи баланса"), []);
  assert.deepEqual(questionTerms("Анализ отношений с матерью"), ["mother"]);
});
