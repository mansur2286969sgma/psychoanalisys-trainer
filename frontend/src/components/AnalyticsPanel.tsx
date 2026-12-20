"use client";

import { useEffect, useState } from "react";
import { api, type Analytics } from "@/lib/api";
import { useLocale } from "@/lib/locale";
import { GAP_THRESHOLD } from "@/lib/calibration";

const TYPE_LABEL: Record<string, string> = {
  open: "Открытый", empathic: "Эмпатичный", closed: "Закрытый", leading: "Наводящий", rude: "Грубый",
};

/** Сводка для преподавателя: точность ИИ-оценки, калибровка группы, стиль вопросов. */
export function AnalyticsPanel() {
  const { t } = useLocale();
  const [data, setData] = useState<Analytics | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.getAnalytics().then(result => { if (!cancelled) setData(result); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  if (!data) return null;

  async function download() {
    const response = await fetch("/api/backend/analytics/export", { headers: { "X-Language": "ru" } });
    if (!response.ok) return;
    const url = URL.createObjectURL(await response.blob());
    const link = Object.assign(document.createElement("a"), { href: url, download: "trainer-research-export.csv" });
    link.click();
    URL.revokeObjectURL(url);
  }
  const { agreement, calibrationGap: gap } = data;
  const totalQuestions = data.questionTypes.reduce((sum, [, count]) => sum + count, 0);
  const gapText = gap === null ? t("Студенты ещё не указывали уверенность.")
    : gap > GAP_THRESHOLD ? t("Группа переоценивает свои гипотезы.")
    : gap < -GAP_THRESHOLD ? t("Группа недооценивает свои разборы.")
    : t("Уверенность группы совпадает с оценками.");

  return <>
  <section className="analytics-panel" aria-label={t("Аналитика группы")}>
    <article>
      <p className="eyebrow">{t("ТОЧНОСТЬ ИИ-ОЦЕНКИ")}</p>
      {agreement.reviewed > 0 ? <>
        <p className="analytics-number">{agreement.within10Pct}%</p>
        <p>{t("оценок ИИ отличаются от вашей не больше чем на 10 баллов")}</p>
        <small>{t("Среднее расхождение")}: {agreement.meanAbsDiff} · {t("проверено")}: {agreement.reviewed}</small>
      </> : <p>{t("Поставьте итоговый балл нескольким ответам — здесь появится точность ИИ.")}</p>}
    </article>
    <article>
      <p className="eyebrow">{t("КАЛИБРОВКА ГРУППЫ")}</p>
      {gap !== null && <p className="analytics-number">{gap > 0 ? "+" : ""}{gap}</p>}
      <p>{gapText}</p>
      <small>{t("Ответов")}: {data.answers} · {t("студентов")}: {data.students}</small>
    </article>
    <article>
      <p className="eyebrow">{t("ВОПРОСЫ ПАЦИЕНТУ")}</p>
      {totalQuestions === 0 ? <p>{t("Диалогов пока не было.")}</p> :
        <ul className="analytics-bars">{data.questionTypes.map(([type, count]) => {
          const pct = Math.round((100 * count) / totalQuestions);
          return <li key={type}><span>{t(TYPE_LABEL[type] ?? type)}</span><span className={`bar q-${type}`} style={{ width: `${pct}%` }} /><span>{pct}%</span></li>;
        })}</ul>}
    </article>
  </section>
  {data.answers > 0 && <p className="analytics-export">
    <button type="button" className="button-secondary" onClick={download}>{t("Скачать данные для исследования (CSV)")}</button>
    <small>{t("Обезличено: вместо студентов — коды, без имён, почты и текстов ответов.")}</small>
  </p>}
  </>;
}
