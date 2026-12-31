import test from "node:test";
import assert from "node:assert/strict";
import { countAttempt, clientAddress, recentAttempts } from "../src/lib/attempts.ts";
import { parseDate } from "../src/lib/dates.ts";
import { draftStep, emptyDraft, parseDraft } from "../src/lib/draft.ts";
import { readLines } from "../src/lib/ndjson.ts";

test("server time is read as UTC", () => {
  assert.equal(parseDate("2026-12-31 20:00:00").toISOString(), "2026-12-31T20:00:00.000Z");
  assert.equal(parseDate("2026-12-31T20:00:00Z").toISOString(), "2026-12-31T20:00:00.000Z");
});

test("streamed lines survive any split of the bytes, even inside a letter", async () => {
  const bytes = new TextEncoder().encode('{"text":"Мне тяжело."}\n{"text":"Да"}');
  for (const size of [1, 7, 1000]) {
    const body = new ReadableStream({ start(controller) {
      for (let i = 0; i < bytes.length; i += size) controller.enqueue(bytes.slice(i, i + size));
      controller.close();
    } });
    const texts = [];
    for await (const line of readLines(new Response(body))) texts.push(line.text);
    assert.deepEqual(texts, ["Мне тяжело.", "Да"]);
  }
});

test("a draft keeps its step and damaged drafts are ignored", () => {
  const draft = { ...emptyDraft(), conceptIds: ["conflict"], dialogueQuotes: ["Мне тяжело"] };
  assert.equal(draftStep(draft), 2, "the hypothesis is next");
  assert.equal(draftStep({ ...draft, hypothesis: "а", alternative: "б", question: "в" }), 5);
  const stored = parseDraft(JSON.stringify({ ...draft, savedAt: 5, submitted: true }));
  assert.deepEqual([stored.savedAt, stored.submitted, stored.draft.conceptIds], [5, true, ["conflict"]]);
  assert.equal(parseDraft('{"hypothesis": 1}'), null);
  assert.equal(parseDraft("not json"), null);
  assert.equal(parseDraft(null), null);
});

test("attempts are counted within a window and per address", () => {
  assert.equal(countAttempt("login:a", 1000, 0), 1);
  assert.equal(countAttempt("login:a", 1000, 500), 2);
  assert.equal(recentAttempts("login:b", 1000, 500).length, 0);
  assert.equal(countAttempt("login:a", 1000, 1200), 2, "the first attempt has expired");
  assert.equal(clientAddress(new Headers({ "x-forwarded-for": "6.6.6.6, 1.2.3.4" })), "1.2.3.4", "a forged address does not count");
});
