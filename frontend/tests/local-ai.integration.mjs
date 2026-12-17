// End-to-end local-model verification. Requires the frontend and local-ai Docker services.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import nextEnv from '@next/env';
import { PrismaClient } from '@prisma/client';
nextEnv.loadEnvConfig(process.cwd());
process.env.DATABASE_URL = process.env.SQLITE_DATABASE_URL || 'file:./dev.db';
const prisma = new PrismaClient();
const base = 'http://localhost:3000';
const output = path.resolve('../local-ai/verification');
fs.mkdirSync(output, {recursive:true});
function client() {
  const cookies = new Map();
  return async (route, options = {}) => {
    const headers = new Headers(options.headers);
    headers.set('cookie', [...cookies].map(([k,v]) => `${k}=${v}`).join('; '));
    const response = await fetch(`${base}${route}`, {...options, headers, redirect:'manual', signal:AbortSignal.timeout(330000)});
    for (const value of response.headers.getSetCookie()) {
      const pair = value.split(';')[0], index = pair.indexOf('=');
      cookies.set(pair.slice(0,index),pair.slice(index+1));
    }
    return response;
  };
}
async function login(request, email, password, admin = false) {
  const {csrfToken} = await (await request('/api/auth/csrf')).json();
  await request('/api/auth/callback/credentials',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','X-Auth-Return-Redirect':'1'},body:new URLSearchParams({csrfToken,email,password,admin:String(admin),callbackUrl:base})});
  const session = await (await request('/api/auth/session')).json();
  assert.ok(session.user, 'login failed');
  return session;
}
const post = data => ({method:'POST',headers:{'Content-Type':'application/json','Origin':base,'X-Language':'ru'},body:JSON.stringify(data)});
const users = [], cases = [];
let admin;
try {
  const guest = client();
  assert.equal((await guest('/api/backend/cases/practice',post({}))).status,401);
  admin = client();
  assert.equal((await login(admin,process.env.ADMIN_LOGIN || 'admin',process.env.ADMIN_PASSWORD,true)).user.role,'admin');
  const health = await (await admin('/api/backend/health')).json();
  assert.equal(health.generationMode,'local', 'Frontend must point to the Docker backend on port 8082');
  assert.ok(health.capabilities.includes('personal-cases'));
  const students = [];
  for (let i = 0; i < 2; i++) {
    const request = client(), email = `local-ai-qa-${randomBytes(7).toString('hex')}@example.test`, password = randomBytes(18).toString('base64url');
    const response = await guest('/api/register',post({email,password}));
    assert.equal(response.status,201);
    const user = await response.json(); users.push(user.id);
    await login(request,email,password); students.push(request);
  }
  const [owner, other] = students;
  assert.equal((await owner('/api/backend/cases/generate',post({}))).status,403);
  assert.equal((await owner('/api/backend/cases/practice',{...post({}),headers:{'Content-Type':'application/json','Origin':'https://example.invalid'}})).status,403);
  console.log('PASS: authenticated local backend, role restrictions, cross-origin rejection');
  const topic = 'Тревога перед встречами с аналитиком и ожидание неодобрения';
  const started = Date.now();
  const response = await owner('/api/backend/cases/practice',post({topic,concept:'transference',difficulty:'beginner'}));
  const item = await response.json();
  assert.equal(response.status,200,JSON.stringify(item)); cases.push(item.id);
  assert.equal(item.isPublished,false); assert.equal(item.difficulty,'beginner');
  assert.equal(item.background,undefined); assert.equal(item.hiddenConflict,undefined);
  assert.ok(item.presentingProblem.length > 400);
  assert.ok(/[А-Яа-яЁё]/.test(item.presentingProblem));
  const elapsed = (Date.now()-started)/1000;
  console.log(`PASS: real Russian case generated through student website API in ${elapsed.toFixed(1)}s`);
  assert.equal((await other(`/api/backend/cases/${item.id}`)).status,404);
  assert.equal((await other(`/api/backend/cases/${item.id}/learning`)).status,404);
  const otherCases = await (await other('/api/backend/cases')).json();
  assert.ok(!otherCases.some(c => c.id === item.id));
  const locked = await (await owner(`/api/backend/cases/${item.id}/learning`)).json();
  assert.equal(locked.exampleUnlocked,false); assert.equal(locked.workedExample,undefined);
  const reasoning = {conceptIds:['transference'],observationIndices:[0],alternative:'Ожидание критики может быть связано с текущим стрессом.',question:'Как обычно складываются отношения с людьми, от которых зависит оценка?'};
  const answer = {hypothesis:'Возможен перенос ожидания неодобрения в отношениях с аналитиком.',reasoning};
  assert.equal((await other(`/api/backend/cases/${item.id}/answers`,post(answer))).status,404);
  assert.equal((await owner(`/api/backend/cases/${item.id}/answers`,post(answer))).status,200);
  const unlocked = await (await owner(`/api/backend/cases/${item.id}/learning`)).json();
  assert.equal(unlocked.exampleUnlocked,true); assert.ok(unlocked.workedExample);
  console.log('PASS: private ownership and learning notes unlock only after own attempt');
  const before = await (await admin('/api/backend/cases')).json();
  const adminStarted = Date.now();
  const draftResponse = await admin('/api/backend/cases/generate',post({topic:'Чувство вины после отказа от семейных ожиданий',concept:'conflict',difficulty:'intermediate'}));
  const draft = await draftResponse.json();
  assert.equal(draftResponse.status,200,JSON.stringify(draft));
  assert.equal(draft.generationMode,'local'); assert.ok(draft.possibleInterpretations.length >= 2);
  const after = await (await admin('/api/backend/cases')).json();
  assert.equal(after.length,before.length,'admin generation must not publish or save automatically');
  fs.writeFileSync(path.join(output,'russian-cases.json'), JSON.stringify({health,student:{elapsedSeconds:elapsed,case:item,learning:unlocked},administrator:{elapsedSeconds:(Date.now()-adminStarted)/1000,draft}},null,2));
  console.log('PASS: administrator receives editable Russian draft without auto-saving');
  assert.equal((await owner('/cases/random')).status,200);
  console.log('PASS: student page is served; samples saved in local-ai/verification/russian-cases.json');
} finally {
  if (admin) for (const id of cases) await admin(`/api/backend/cases/${id}`,{method:'DELETE',headers:{Origin:base}}).catch(()=>{});
  if (users.length) await prisma.user.deleteMany({where:{id:{in:users}}});
  await prisma.$disconnect();
}
