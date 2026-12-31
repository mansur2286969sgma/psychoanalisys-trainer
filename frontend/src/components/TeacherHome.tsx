"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { HomeSections } from "@/components/HomeSections";
import { api, type Analytics, type CaseItem, type HistoryItem } from "@/lib/api";
import { GAP_THRESHOLD } from "@/lib/calibration";
import { useLocale } from "@/lib/locale";
import { fetchSuggestions } from "@/lib/suggestions";

const SECTIONS = [
  ["/teacher/dashboard", "Кейсы и ответы", "Разбор гипотез студентов"],
  ["/teacher/cases/new", "Создать кейс", "Самому или из черновика ИИ"],
  ["/teacher/dashboard#analytics", "Аналитика группы", "Точность ИИ, уверенность, стиль вопросов"],
  ["/cases", "Каталог", "Поиск и фильтры по всем кейсам"],
  ["/freud", "Тексты Фрейда", "Вопрос и отрывки из его работ"],
  ["/expert", "Экспертная система", "Разбор по правилам, без ИИ"],
];
type Data = { next: HistoryItem | null; waiting: number; analytics: Analytics; drafts: CaseItem[]; suggestions: number };

/** Главная преподавателя: следующий ответ на проверку и итоги группы, ниже — все разделы. */
export function TeacherHome() {
  const { t } = useLocale();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getUnreviewed(), api.getAnalytics(), api.getCases(), fetchSuggestions()])
      .then(([{ counts, next }, analytics, cases, suggestions]) => {
        if (cancelled) return;
        setData({
          next,
          waiting: Object.values(counts).reduce((sum, count) => sum + count, 0),
          analytics,
          drafts: cases.filter(item => !item.isPublished && !item.isPersonal),
          suggestions: suggestions.filter(item => item.status === "new").length,
        });
      })
      .catch((reason: Error) => { if (!cancelled) setError(reason.message); });
    return () => { cancelled = true; };
  }, []);

  return <div className="content-page">
    <h1 className="home-title">{t("Что требует внимания")}</h1>
    {error ? <p role="alert" className="error-panel">{t(error)}</p>
      : !data ? <div className="skeleton-list" aria-label={t("Загрузка кейсов")}><span /></div>
      : <>
        <div className="home-now"><NextTask {...data} /><GroupScore analytics={data.analytics} /></div>
        {(data.drafts.length > 0 || data.suggestions > 0) && <div className="home-more">
          {data.drafts.length > 0 && <Link href="/teacher/dashboard?show=drafts"><span>{t("Неопубликованные черновики кейсов")}</span><strong>{data.drafts.length}</strong></Link>}
          {data.suggestions > 0 && <Link href="/teacher/dashboard?show=suggestions"><span>{t("Новые предложения от пользователей")}</span><strong>{data.suggestions}</strong></Link>}
        </div>}
      </>}
    <HomeSections items={SECTIONS} />
  </div>;
}

function NextTask({ next, waiting, analytics, drafts }: Data) {
  const { t } = useLocale();
  if (next) {
    const reviewed = analytics.answers - waiting;
    const confidence = next.evaluation.reasoning?.confidence;
    return <section className="home-card home-next">
      <p>{t("Ждёт вашей оценки")}</p>
      <h2>{next.caseTitle}</h2>
      <blockquote className="home-summary">{next.hypothesis}</blockquote>
      <p>{t("Автоматическая оценка")}: {next.evaluation.score}{confidence !== undefined && <> · {t("уверенность студента")}: {confidence}%</>}</p>
      <div className="home-progress"><span style={{ width: `${100 * reviewed / analytics.answers}%` }} /></div>
      <p>{t("Проверено")}: {reviewed} {t("из")} {analytics.answers}</p>
      <div className="live-actions">
        <Link className="button-primary" href={`/teacher/dashboard?show=unreviewed#answer-${next.id}`}>{t("Проверить этот ответ")}</Link>
        <Link href="/teacher/dashboard?show=unreviewed">{t("Все непроверенные")}: {waiting}</Link>
      </div>
    </section>;
  }
  const draft = drafts[0];
  return <section className="home-card home-next">
    <p>{t(analytics.answers ? "Все ответы проверены" : "Ответов пока нет")}</p>
    <h2>{draft?.title ?? t("Добавьте новый кейс")}</h2>
    <p className="home-summary">{draft?.presentingProblem ?? t("Напишите ситуацию сами или возьмите черновик от ИИ.")}</p>
    <div className="live-actions">
      <Link className="button-primary" href={draft ? "/teacher/dashboard?show=drafts" : "/teacher/cases/new"}>{t(draft ? "Открыть черновик" : "Создать кейс")}</Link>
      <Link href="/teacher/dashboard">{t("Кейсы и ответы")}</Link>
    </div>
  </section>;
}

function GroupScore({ analytics }: { analytics: Analytics }) {
  const { t } = useLocale();
  const { meanScore, calibrationGap: gap, students } = analytics;
  return <section className="home-card">
    <p>{t("Средняя оценка группы")}</p>
    {meanScore === null
      ? <p>{t("Появится после первого ответа студента.")}</p>
      : <p className="home-score">{Math.round(meanScore)} <small>{t("из 100")}</small></p>}
    {gap !== null && <p>{t(gap > GAP_THRESHOLD ? "Студенты уверены в себе больше, чем показывают ответы." : gap < -GAP_THRESHOLD ? "Студенты справляются лучше, чем думают." : "Уверенность студентов близка к оценкам.")}</p>}
    {students > 0 && <p>{t("Студентов")}: {students}</p>}
    <Link href="/teacher/dashboard#analytics">{t("Открыть аналитику")}</Link>
  </section>;
}
