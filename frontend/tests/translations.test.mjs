import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { translations } from "../src/lib/translations.ts";

const files = readdirSync("src", { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && /\.tsx?$/.test(entry.name))
  .map(entry => `${entry.parentPath}/${entry.name}`)
  .filter(file => !file.endsWith("translations.ts"));

test("every interface string has English and Kazakh versions", () => {
  const missing = new Set();
  for (const file of files) {
    // Все строки внутри t(...), в том числе варианты вида t(a ? "…" : "…").
    for (const [, argument] of readFileSync(file, "utf8").matchAll(/\bt\(((?:[^()"]|"(?:[^"\\]|\\.)*"|\([^()]*\))*)\)/g)) {
      for (const [, key] of argument.matchAll(/"((?:[^"\\]|\\.)*[а-яё](?:[^"\\]|\\.)*)"/gi)) {
        if (!translations[key]?.en || !translations[key]?.kk) missing.add(`${key} (${file})`);
      }
    }
  }
  assert.deepEqual([...missing], []);
});

test("no string is translated twice", () => {
  const keys = [...readFileSync("src/lib/translations.ts", "utf8").matchAll(/^\s*\["((?:[^"\\]|\\.)*)",/gm)].map(match => match[1]);
  assert.deepEqual(keys.filter((key, index) => keys.indexOf(key) !== index), []);
});
