import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { facts, rules, sources, infer, evaluateHypothesis } from '../src/lib/expert.ts';
import { translations } from '../src/lib/translations.ts';

test('each rule requires every fact, including explicit negative and unknown handling', () => {
  for (const rule of rules) {
    const positive = rule.required.map(fact => ({ fact, value: 'yes' }));
    const result = obs => infer(obs).find(r => r.ruleId === rule.id);
    assert.equal(result(positive).status, 'supported', rule.id);
    for (const fact of rule.required) {
      assert.equal(result(positive.filter(o => o.fact !== fact)).status, 'insufficient');
      assert.equal(result(positive.map(o => o.fact === fact ? {fact, value:'unknown'} : o)).status, 'insufficient');
      assert.equal(result(positive.map(o => o.fact === fact ? {fact, value:'no'} : o)).status, 'unsupported');
    }
  }
});
test('no observations never imply a supported interpretation', () => {
  assert.ok(infer([]).every(r => r.status === 'insufficient'));
});
test('transference needs an analyst pattern, not repetition alone', () => {
  const results = infer([{fact:'relationshipRepeat',value:'yes'}]);
  assert.equal(results.find(r => r.ruleId === 'repetition').status, 'supported');
  assert.equal(results.find(r => r.ruleId === 'transference').status, 'insufficient');
});
test('dream interpretations require personal associations', () => {
  const results = infer([{fact:'dream',value:'yes'},{fact:'mergedImages',value:'yes'}]);
  assert.equal(results.find(r => r.ruleId === 'condensation').status, 'insufficient');
});
test('term coverage distinguishes relevant, irrelevant and empty answers across languages', () => {
  for (const hypothesis of ['Перенос', 'Transference', 'Тасымалдау']) {
    assert.equal(evaluateHypothesis(hypothesis, ['transference']).score, 100);
  }
  assert.equal(evaluateHypothesis('Repetition', ['transference']).score, 0);
  assert.equal(evaluateHypothesis('', ['transference']).score, 0);
  assert.equal(evaluateHypothesis('Transference', []).score, 0);
});
test('knowledge references are valid and every rule has all three translations', () => {
  assert.equal(new Set(rules.map(r=>r.id)).size, rules.length);
  for (const rule of rules) {
    assert.ok(sources[rule.source]);
    assert.equal(new URL(sources[rule.source].url).protocol, 'https:');
    assert.ok(rule.required.every(id => facts.some(f=>f.id===id)));
    for (const field of ['name','definition','question','alternative']) {
      for (const locale of ['ru','en','kk']) assert.ok(rule[field][locale].length > 0);
    }
  }
});
test('all literal interface translation keys have English and Kazakh entries', () => {
  const root = fileURLToPath(new URL('../src/', import.meta.url));
  function files(dir) { return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e => e.isDirectory()?files(path.join(dir,e.name)):[path.join(dir,e.name)]); }
  for (const file of files(root).filter(f=>f.endsWith('.tsx'))) {
    const source = fs.readFileSync(file,'utf8');
    for (const match of source.matchAll(/\bt\("([^"\\]+)"\)/g)) {
      assert.ok(translations[match[1]]?.en, `${file}: ${match[1]} (en)`);
      assert.ok(translations[match[1]]?.kk, `${file}: ${match[1]} (kk)`);
    }
  }
});
