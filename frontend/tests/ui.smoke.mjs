// Проверка в настоящем браузере (Chromium через Playwright) против запущенного сайта:
// ошибки JavaScript, ошибки гидратации и горизонтальная прокрутка на телефоне.
// Запуск в CI после test:e2e: npm i --no-save playwright && npx playwright install chromium && node tests/ui.smoke.mjs
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";

const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const viewports = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
];
const problems = [];
let audited = 0;
const a11y = new Map(); // правило axe → { impact, help, pages }

async function audit(page, label) {
  // Во время плавного появления страницы текст полупрозрачный: ждём конца анимаций.
  await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))));
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  for (const v of violations) {
    const entry = a11y.get(v.id) ?? { impact: v.impact, help: v.help, pages: new Set(), targets: new Set() };
    entry.pages.add(label);
    v.nodes.slice(0, 3).forEach(node => entry.targets.add(`${node.target.join(" ")} — ${(node.any[0]?.message ?? "").slice(0, 160)}`));
    a11y.set(v.id, entry);
  }
}

function watch(page, label) {
  page.on("pageerror", error => problems.push(`${label}: uncaught ${error.message}`));
  page.on("console", message => {
    if (message.type() === "error" && /hydrat/i.test(message.text())) problems.push(`${label}: ${message.text()}`);
  });
}

async function visit(context, viewport, path, expectText) {
  const page = await context.newPage();
  const label = `${viewport.name} ${path}`;
  watch(page, label);
  await page.goto(base + path, { waitUntil: "networkidle" });
  if (expectText) await page.getByText(expectText).first().waitFor({ timeout: 15000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) problems.push(`${label}: page is ${overflow}px wider than the screen`);
  await audit(page, label);
  audited += 1;
  await page.close();
}

async function staffLogin(context) {
  const { csrfToken } = await (await context.request.get(`${base}/api/auth/csrf`)).json();
  await context.request.post(`${base}/api/auth/callback/credentials`, {
    form: { csrfToken, email: process.env.ADMIN_LOGIN ?? "admin", password: process.env.ADMIN_PASSWORD ?? "", admin: "true", callbackUrl: base },
  });
}

const browser = await chromium.launch();
try {
  for (const viewport of viewports) {
    const student = await browser.newContext({ viewport });
    const page = await student.newPage();
    watch(page, `${viewport.name} /login`);
    await page.goto(`${base}/login`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Попробовать без регистрации" }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 30000 });
    await page.getByText("КАК РАБОТАТЬ С ТРЕНАЖЁРОМ").waitFor({ timeout: 15000 });
    await page.getByRole("button", { name: "Понятно" }).click();
    await page.getByText("КАК РАБОТАТЬ С ТРЕНАЖЁРОМ").waitFor({ state: "hidden" });
    await page.close();
    for (const path of ["/", "/dashboard", "/cases", "/history", "/expert", "/feedback", "/freud", "/session"]) await visit(student, viewport, path);

    // Самый сложный экран: открыть кейс, задать вопрос пациенту, отметить его ответ, запросить записку супервизора.
    const practice = await student.newPage();
    const label = `${viewport.name} case practice`;
    watch(practice, label);
    await practice.goto(`${base}/cases`, { waitUntil: "networkidle" });
    await practice.getByRole("button", { name: /E2E: трудное решение/ }).first().click();
    await practice.getByRole("textbox", { name: "Вопрос пациенту" }).fill("Что вы чувствуете, когда думаете о переезде?");
    await practice.getByRole("button", { name: "Задать вопрос" }).click();
    await practice.getByRole("button", { name: "+ наблюдение" }).first().waitFor({ timeout: 30000 });
    await practice.getByRole("button", { name: "+ наблюдение" }).first().click();
    await practice.getByText("Разбор сессии").first().waitFor();
    await practice.getByRole("button", { name: "Записка супервизора" }).click();
    await practice.getByText("Супервизор:").waitFor({ timeout: 30000 });
    const overflow = await practice.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 1) problems.push(`${label}: page is ${overflow}px wider than the screen`);
    await audit(practice, label);
    audited += 1;
    // Отмеченная реплика — начатый разбор: главная предлагает его продолжить.
    await practice.goto(base, { waitUntil: "networkidle" });
    await practice.getByText("Незаконченный разбор").waitFor({ timeout: 15000 });
    await audit(practice, `${viewport.name} home with a draft`);
    audited += 1;
    await practice.close();

    // Первая консультация текстом (в CI нет микрофона): до трудного момента и разбора.
    const live = await student.newPage();
    const liveLabel = `${viewport.name} first session`;
    watch(live, liveLabel);
    await live.goto(`${base}/session`, { waitUntil: "networkidle" });
    await live.getByRole("button", { name: /E2E: трудное решение/ }).first().click();
    await live.getByRole("button", { name: "Начать консультацию" }).click();
    for (let i = 0; i < 3; i++) {
      await live.getByRole("textbox", { name: "Реплика пациенту" }).fill("Что вы чувствуете?");
      await live.getByRole("button", { name: "Сказать" }).click();
      await live.getByText("Ваша очередь").waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
      await live.getByText("Ваша очередь").waitFor({ timeout: 40000 });
    }
    await audit(live, liveLabel);
    audited += 1;
    await live.getByRole("button", { name: "Завершить консультацию" }).click();
    await live.getByRole("button", { name: "Посмотреть разбор" }).click();
    await live.getByRole("heading", { name: "Трудные моменты" }).waitFor({ timeout: 15000 });
    const liveOverflow = await live.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (liveOverflow > 1) problems.push(`${liveLabel}: page is ${liveOverflow}px wider than the screen`);
    await audit(live, `${liveLabel} review`);
    audited += 1;
    await live.close();
    await student.close();

    const teacher = await browser.newContext({ viewport });
    await staffLogin(teacher);
    await visit(teacher, viewport, "/teacher/dashboard", "ТОЧНОСТЬ ИИ-ОЦЕНКИ");
    await visit(teacher, viewport, "/", "Что требует внимания");
    // С главной — сразу к раскрытым непроверенным ответам.
    const review = await teacher.newPage();
    watch(review, `${viewport.name} review from home`);
    await review.goto(base, { waitUntil: "networkidle" });
    await review.getByRole("link", { name: "Проверить этот ответ" }).click();
    await review.getByText("Проверка преподавателя").first().waitFor({ timeout: 15000 });
    await audit(review, `${viewport.name} review from home`);
    audited += 1;
    await review.close();
    await teacher.close();
  }
} finally {
  await browser.close();
}

for (const [id, v] of a11y) {
  console.log(`::warning title=a11y ${id} (${v.impact})::${v.help} | pages: ${[...v.pages].join(", ")} | e.g. ${[...v.targets].slice(0, 3).join(" ; ")}`);
}
console.log(`::notice title=a11y summary::${audited} pages audited (WCAG 2 A/AA), ${a11y.size} rules violated`);
if (process.env.A11Y_STRICT === "1") {
  for (const [id, v] of a11y) if (v.impact === "serious" || v.impact === "critical") problems.push(`a11y ${id}: ${v.help}`);
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("PASS: demo login and onboarding work in a real browser; no JS or hydration errors; no horizontal scroll on mobile.");
