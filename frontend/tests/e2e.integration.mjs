// Сквозной сценарий против запущенных frontend (:3000) и backend (:8081, OFFLINE_ONLY=1):
// преподаватель публикует кейс → демо-студент беседует с пациентом, получает записку супервизора,
// отправляет разбор с цитатой из диалога → преподаватель видит ответ в аналитике.
// Запуск: npm run test:e2e (нужны DEMO_ENABLED=true и ADMIN_PASSWORD).
import assert from "node:assert/strict";

const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";

function client() {
  const cookies = new Map();
  return async (path, options = {}) => {
    const headers = new Headers(options.headers);
    headers.set("cookie", [...cookies].map(([k, v]) => `${k}=${v}`).join("; "));
    if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    const response = await fetch(`${base}${path}`, { ...options, headers, redirect: "manual" });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";")[0];
      const index = pair.indexOf("=");
      cookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
    return response;
  };
}

async function signIn(request, provider, fields = {}) {
  const { csrfToken } = await (await request("/api/auth/csrf")).json();
  await request(`/api/auth/callback/${provider}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Auth-Return-Redirect": "1" },
    body: new URLSearchParams({ csrfToken, callbackUrl: base, ...fields }),
  });
  return (await request("/api/auth/session")).json();
}

async function json(response, status = 200) {
  const text = await response.text();
  assert.equal(response.status, status, text);
  return JSON.parse(text);
}

const teacher = client();
const admin = await signIn(teacher, "credentials", {
  email: process.env.ADMIN_LOGIN ?? "admin",
  password: process.env.ADMIN_PASSWORD,
  admin: "true",
});
assert.equal(admin.user.role, "admin");

const created = await json(await teacher("/api/backend/cases", {
  method: "POST",
  body: JSON.stringify({
    title: "E2E: трудное решение",
    difficulty: "beginner",
    patientAge: 29,
    patientGender: "не указан",
    patientOccupation: "инженер",
    presentingProblem: "Пациент откладывает переезд. Он говорит, что боится подвести семью. Ночью ему снится пустой вокзал.",
    background: "Вымышленная история для автоматического теста.",
    hiddenConflict: "Желание самостоятельности и страх потерять одобрение отца",
    patientBehaviorRules: ["Отвечает коротко"],
    forbiddenRevelations: ["Злость на отца за давний переезд семьи"],
    evidence: [],
    possibleInterpretations: [],
    conceptIds: ["conflict"],
  }),
}));
const caseId = created.id;
await json(await teacher(`/api/backend/cases/${caseId}`, { method: "PUT", body: JSON.stringify({ isPublished: true }) }));

const student = client();
const demo = await signIn(student, "demo");
assert.equal(demo.user.role, "student", "demo login gives a student account");
assert.match(demo.user.email, /@demo\.local$/);

const cases = await json(await student("/api/backend/cases"));
assert.ok(cases.some(c => c.id === caseId), "published case is visible to the student");

const chat = await json(await student(`/api/backend/cases/${caseId}/patient-chat`, {
  method: "POST",
  body: JSON.stringify({ message: "Что вы чувствуете, когда думаете о переезде?" }),
}));
assert.ok(chat.reply.length > 0, "patient replies");
assert.equal(chat.hiddenTotal, 1, "disclosure ladder knows the hidden detail");
assert.ok(["open", "empathic", "closed", "leading", "rude"].includes(chat.point.questionType));

const history = await json(await student(`/api/backend/cases/${caseId}/patient-chat/history`));
assert.equal(history.trajectory.length, 1, "session trajectory has one point per question");

const note = await json(await student(`/api/backend/cases/${caseId}/patient-chat/supervision`));
assert.ok(note.note.length > 20, "supervisor's note is written");

const reasoning = {
  conceptIds: ["conflict"],
  observationIndices: [0],
  dialogueQuotes: [chat.reply],
  alternative: "Возможно, это обычная усталость и неопределённость с работой",
  question: "Что изменится в отношениях с отцом, если вы переедете?",
  confidence: 70,
};
const answer = await json(await student(`/api/backend/cases/${caseId}/answers`, {
  method: "POST",
  body: JSON.stringify({ hypothesis: "Пациента удерживает конфликт между самостоятельностью и страхом потерять одобрение семьи.", reasoning }),
}));
assert.ok(answer.evaluation.supportingEvidence.some(e => e.startsWith("Пациент:")), "dialogue quote is used as evidence");
assert.equal(answer.evaluation.reasoning.confidence, 70);

const forged = await student(`/api/backend/cases/${caseId}/answers`, {
  method: "POST",
  body: JSON.stringify({ hypothesis: "Гипотеза на выдуманной цитате пациента", reasoning: { ...reasoning, dialogueQuotes: ["Я ненавижу своего отца"] } }),
});
assert.equal(forged.status, 400, "invented dialogue quote is rejected");

const mine = await json(await student("/api/backend/answers/mine"));
assert.equal(mine.length, 1);

// Первая консультация: тревога до и после, трудный момент на третьей реплике.
const live = await json(await student("/api/backend/live-sessions", { method: "POST", body: JSON.stringify({ caseId, anxietyBefore: 8 }) }));
let third;
for (let i = 0; i < 3; i++) {
  const response = await student(`/api/backend/live-sessions/${live.id}/say`, { method: "POST", body: JSON.stringify({ message: "Что вы чувствуете?" }) });
  assert.equal(response.status, 200);
  third = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
}
assert.ok(third.some(event => event.type === "say" && event.text), "patient speaks sentence by sentence");
assert.equal(third.at(-1).type, "done");
assert.ok(["silence", "tears", "anger", "doubt"].includes(third[0].moment), "third reply is a difficult moment");
await json(await student(`/api/backend/live-sessions/${live.id}/finish`, { method: "POST", body: JSON.stringify({ anxietyAfter: 5 }) }));
const sessions = await json(await student("/api/backend/live-sessions"));
assert.deepEqual([sessions[0].anxietyBefore, sessions[0].anxietyAfter, sessions[0].questions], [8, 5, 3]);

assert.ok((await json(await teacher("/api/backend/answers/unreviewed"))).counts[caseId] >= 1, "teacher sees that the answer awaits review");
const analytics = await json(await teacher("/api/backend/analytics"));
assert.ok(analytics.answers >= 1 && analytics.students >= 1, "teacher analytics counts the answer");
assert.equal((await student("/api/backend/analytics")).status, 403, "students cannot read analytics");
const exportResponse = await teacher("/api/backend/analytics/export");
assert.equal(exportResponse.status, 200);
assert.match(exportResponse.headers.get("content-type") ?? "", /text\/csv/);
const csv = await exportResponse.text();
assert.ok(csv.startsWith("student,case_id,") && csv.includes(caseId), "export has the answer");
assert.ok(!csv.includes(demo.user.email) && !csv.includes(demo.user.id), "export is anonymized");
assert.equal((await student("/api/backend/analytics/export")).status, 403, "students cannot export");

// Предложения: принимаются от аккаунтов с почтой, демо получает отказ, преподаватель видит и отмечает.
const suggestion = { kind: "idea", message: "Добавьте кейс про сновидения и перенос", page: "/cases" };
assert.equal((await student("/api/feedback", { method: "POST", body: JSON.stringify(suggestion) })).status, 403, "demo accounts cannot suggest");
const member = client();
const email = `e2e-${Date.now()}@example.test`;
await json(await member("/api/register", { method: "POST", body: JSON.stringify({ email, password: "e2e-password-123" }) }), 201);
assert.equal((await signIn(member, "credentials", { email, password: "e2e-password-123", admin: "false" })).user.role, "student");
assert.equal((await member("/api/feedback", { method: "POST", headers: { Origin: "https://evil.example" }, body: JSON.stringify(suggestion) })).status, 403, "foreign origin is blocked");
assert.equal((await member("/api/feedback", { method: "POST", body: JSON.stringify({ kind: "idea", message: "коротко" }) })).status, 400);
await json(await member("/api/feedback", { method: "POST", body: JSON.stringify(suggestion) }), 201);
assert.equal((await member("/api/feedback")).status, 403, "students cannot read suggestions");
const inbox = await json(await teacher("/api/feedback"));
const saved = inbox.find(item => item.email === email);
assert.ok(saved && saved.status === "new" && saved.page === "/cases", "teacher sees the suggestion with the author's email");
assert.equal((await json(await teacher("/api/feedback", { method: "PATCH", body: JSON.stringify({ id: saved.id, status: "done" }) }))).status, "done");

// Тексты Фрейда: поиск по корпусу работает и без ИИ (в CI ответ ИИ отключён).
const freud = await json(await student("/api/expert/ask", { method: "POST", body: JSON.stringify({ question: "Почему сновидение — исполнение желания?" }) }));
if (process.env.E2E_EXPECT_LIBRARY === "1") {
  assert.equal(freud.available, true, "Freud library is installed");
  assert.deepEqual(freud.terms, ["dream", "wish"]);
  assert.ok(freud.passages.length > 0 && freud.passages.every(p => p.title && p.year && p.text), "passages come with title and year");
  assert.equal(freud.answer, null, "offline mode returns passages only");
}
assert.equal((await client()("/api/expert/ask", { method: "POST", body: JSON.stringify({ question: "сон" }) })).status, 401, "guests cannot ask");

for (const page of ["/dashboard", "/cases", "/history", "/feedback", "/freud", "/session"]) {
  assert.equal((await student(page)).status, 200, `student page ${page} renders`);
}
assert.equal((await teacher("/teacher/dashboard")).status, 200, "teacher dashboard renders");

console.log("PASS: teacher publishes a case; demo student chats, gets a supervisor's note, cites the dialogue; forged quote rejected; analytics updated; suggestions stored for email accounts only; Freud passages found; pages render.");
