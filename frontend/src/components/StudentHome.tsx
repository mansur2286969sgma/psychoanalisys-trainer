"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { api, type CaseItem, type HistoryItem } from "@/lib/api";
import { finalScore, GAP_THRESHOLD } from "@/lib/calibration";
import { DRAFT_STEPS, draftStep, emptyDraft, loadDraft } from "@/lib/draft";
import { useLocale } from "@/lib/locale";

const SECTIONS = [
  ["/session", "Первая консультация", "Разговор с пациентом голосом и на время"],
  ["/cases", "Каталог кейсов", "Готовые ситуации от преподавателя"],
  ["/cases/random", "Генератор кейсов", "Создать новый кейс с помощью ИИ"],
  ["/history", "Мои ответы", "Гипотезы и обратная связь"],
  ["/dashboard", "Прогресс", "Попытки по концепциям"],
  ["/freud", "Тексты Фрейда", "Вопрос и отрывки из его работ"],
  ["/expert", "Экспертная система", "Разбор по правилам, без ИИ"],
];

/** Последний начатый и не отправленный разбор. */
function findUnfinished(userId: string, cases: CaseItem[], answers: HistoryItem[]) {
  return cases.flatMap(item => {
    const stored = loadDraft(userId, item.id);
    if (!stored || stored.submitted || JSON.stringify({ ...stored.draft, confidence: undefined }) === JSON.stringify(emptyDraft())) return [];
    // У старых черновиков нет отметки об отправке: если ответ есть, разбор уже закончен.
    if (!stored.savedAt && answers.some(answer => answer.caseId === item.id)) return [];
    return [{ item, savedAt: stored.savedAt, step: draftStep(stored.draft) }];
  }).sort((a, b) => b.savedAt - a.savedAt)[0];
}

/** Главная студента: начатая работа и последняя оценка, ниже — все разделы. */
export function StudentHome() {
  const { t } = useLocale();
  const { data: session } = useSession();
  const userId = session?.user.id ?? "";
  const [data, setData] = useState<{ cases: CaseItem[]; answers: HistoryItem[] } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getCases(), api.getMyAnswers()])
      .then(([cases, answers]) => { if (!cancelled) setData({ cases, answers }); })
      .catch((reason: Error) => { if (!cancelled) setError(reason.message); });
    return () => { cancelled = true; };
  }, []);

  return <div className="content-page">
    <h1 className="home-title">{t("С чего продолжить")}</h1>
    {error ? <p role="alert" className="error-panel">{t(error)}</p>
      : !data ? <div className="skeleton-list" aria-label={t("Загрузка кейсов")}><span /></div>
      : <div className="home-now"><NextStep userId={userId} {...data} /><LastScore answer={data.answers[0]} /></div>}
    <h2 className="home-subtitle">{t("Все разделы")}</h2>
    <nav className="home-sections" aria-label={t("Разделы тренажёра")}>{SECTIONS.map(([href, title, detail]) => <Link key={href} href={href}>
      <span><strong>{t(title)}</strong><span>{t(detail)}</span></span><span aria-hidden="true">→</span>
    </Link>)}</nav>
    <p className="home-frame">{t("Все ситуации вымышлены. Гипотеза остаётся рабочим вопросом, а не диагнозом.")}</p>
  </div>;
}

function NextStep({ userId, cases, answers }: { userId: string; cases: CaseItem[]; answers: HistoryItem[] }) {
  const { t } = useLocale();
  const unfinished = findUnfinished(userId, cases, answers);
  if (unfinished) {
    const { item, step } = unfinished;
    return <section className="home-card home-next">
      <p>{t("Незаконченный разбор")}</p>
      <h2>{item.title}</h2>
      <ol className="home-steps">{DRAFT_STEPS.map((name, index) => <li key={name} className={index < step ? "is-done" : index === step ? "is-current" : ""} aria-current={index === step ? "step" : undefined}>{t(name)}</li>)}</ol>
      <div className="live-actions">
        <Link className="button-primary" href={`/cases#${item.id}`}>{step < DRAFT_STEPS.length ? `${t("Продолжить")}: ${t(DRAFT_STEPS[step]).toLocaleLowerCase()}` : t("Проверить и отправить")}</Link>
        <Link href="/cases">{t("Выбрать другой кейс")}</Link>
      </div>
    </section>;
  }
  const fresh = cases.find(item => !answers.some(answer => answer.caseId === item.id));
  return <section className="home-card home-next">
    <p>{t(!fresh ? "Новых кейсов нет" : answers.length ? "Следующий кейс" : "Ваш первый кейс")}</p>
    <h2>{fresh?.title ?? t("Создайте свой")}</h2>
    <p className="home-summary">{fresh?.presentingProblem ?? t("Генератор придумает ситуацию по вашей теме.")}</p>
    <div className="live-actions">
      <Link className="button-primary" href={fresh ? `/cases#${fresh.id}` : "/cases/random"}>{t(fresh ? "Открыть кейс" : "Генератор кейсов")}</Link>
      <Link href="/cases">{t("Выбрать другой кейс")}</Link>
    </div>
  </section>;
}

function LastScore({ answer }: { answer?: HistoryItem }) {
  const { t } = useLocale();
  if (!answer) return <section className="home-card">
    <p>{t("Репетиция")}</p>
    <h2>{t("Первая консультация")}</h2>
    <p>{t("Поговорите с пациентом голосом и посмотрите, как изменится ваша тревога.")}</p>
    <Link href="/session">{t("Начать консультацию")}</Link>
  </section>;
  const score = finalScore(answer.evaluation);
  const confidence = answer.evaluation.reasoning?.confidence;
  const gap = confidence === undefined ? 0 : confidence - score;
  return <section className="home-card">
    <p>{t("Последняя оценка")}</p>
    <p className="home-score">{score} <small>{t("из 100")}</small></p>
    {confidence !== undefined && <p>{t("Ваша уверенность")}: {confidence}%. {t(gap > GAP_THRESHOLD ? "Проверьте, что упустили." : gap < -GAP_THRESHOLD ? "Вы справились лучше, чем ожидали." : "Она близка к оценке.")}</p>}
    <Link href="/history">{t("Открыть обратную связь")}</Link>
  </section>;
}
