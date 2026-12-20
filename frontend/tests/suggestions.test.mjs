import test from "node:test";
import assert from "node:assert/strict";
import { parseSuggestion, canSuggest } from "../src/lib/suggestions.ts";

test("suggestions are validated", () => {
  assert.deepEqual(parseSuggestion({ kind: "idea", message: "  Добавьте кейс про перенос  ", page: "/cases" }),
    { kind: "idea", message: "Добавьте кейс про перенос", page: "/cases" });
  assert.ok("error" in parseSuggestion({ kind: "spam", message: "Достаточно длинный текст" }));
  assert.ok("error" in parseSuggestion({ kind: "bug", message: "коротко" }));
  assert.ok("error" in parseSuggestion({ kind: "bug", message: "x".repeat(2001) }));
  assert.equal(parseSuggestion({ kind: "bug", message: "Кнопка не нажимается", page: "https://evil.example" }).page, null);
});

test("only email accounts can suggest", () => {
  assert.equal(canSuggest("student@nku.edu.kz"), true);
  assert.equal(canSuggest("demo-abc@demo.local"), false);
  assert.equal(canSuggest(undefined), false);
});
