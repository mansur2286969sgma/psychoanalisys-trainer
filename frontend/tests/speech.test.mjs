import test from "node:test";
import assert from "node:assert/strict";
import { formatTime, patientSex, pickVoice, recognitionError, recognizedText, spokenSentences } from "../src/lib/speech.ts";

const voices = [
  { name: "Microsoft Pavel", lang: "ru-RU" },
  { name: "Microsoft Irina", lang: "ru-RU" },
  { name: "Microsoft Svetlana Online (Natural)", lang: "ru-RU" },
  { name: "Google US English", lang: "en-US" },
];

test("voice matches the language and the patient's sex", () => {
  assert.equal(pickVoice(voices, "ru", "мужской").name, "Microsoft Pavel");
  assert.equal(pickVoice(voices, "ru", "Женщина").name, "Microsoft Svetlana Online (Natural)");
  assert.equal(pickVoice(voices, "en", "женский").name, "Google US English", "falls back to any voice of the language");
  assert.equal(pickVoice(voices, "kk", "женский"), null, "never speaks Kazakh with a Russian voice");
  assert.equal(patientSex("не указан"), null);
  assert.equal(patientSex("male"), "male");
  assert.equal(patientSex("әйел"), "female");
});

test("stage directions are not spoken and long replies are split", () => {
  assert.deepEqual(spokenSentences("(вздыхает) Не знаю... Мне тяжело. *плачет*"), ["Не знаю...", "Мне тяжело."]);
  assert.deepEqual(spokenSentences("…"), []);
});

test("recognition results and errors", () => {
  assert.equal(recognizedText({ results: [[{ transcript: "что вы " }], [{ transcript: " чувствуете" }]] }), "что вы чувствуете");
  assert.equal(recognitionError("aborted"), null);
  assert.match(recognitionError("not-allowed"), /микрофону/);
  assert.equal(formatTime(65), "1:05");
});
