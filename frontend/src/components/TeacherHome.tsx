"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { HomeSections } from "@/components/HomeSections";
import { api } from "@/lib/api";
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
const TASKS = [
  { show: "unreviewed", title: "Ответы студентов без вашей оценки", action: "Проверить ответы", done: "Всё проверено" },
  { show: "drafts", title: "Неопубликованные черновики кейсов", action: "Открыть черновики", done: "Черновиков нет" },
  { show: "suggestions", title: "Новые предложения от пользователей", action: "Прочитать", done: "Новых сообщений нет" },
] as const;
type Counts = Record<(typeof TASKS)[number]["show"], number>;

/** Главная преподавателя: что ждёт его решения, ниже — все разделы. */
export function TeacherHome() {
  const { t } = useLocale();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getUnreviewed(), api.getCases(), fetchSuggestions()])
      .then(([unreviewed, cases, suggestions]) => {
        if (cancelled) return;
        setCounts({
          unreviewed: Object.values(unreviewed).reduce((sum, count) => sum + count, 0),
          drafts: cases.filter(item => !item.isPublished && !item.isPersonal).length,
          suggestions: suggestions.filter(item => item.status === "new").length,
        });
      })
      .catch((reason: Error) => { if (!cancelled) setError(reason.message); });
    return () => { cancelled = true; };
  }, []);

  return <div className="content-page">
    <h1 className="home-title">{t("Что требует внимания")}</h1>
    {error ? <p role="alert" className="error-panel">{t(error)}</p>
      : !counts ? <div className="skeleton-list" aria-label={t("Загрузка кейсов")}><span /></div>
      : <div className="home-tasks">{TASKS.map(({ show, title, action, done }) => <section key={show} className="home-card">
        <p className="home-score">{counts[show]}</p>
        <p>{t(title)}</p>
        {counts[show] > 0 ? <Link href={`/teacher/dashboard?show=${show}`}>{t(action)}</Link> : <p className="home-done">{t(done)}</p>}
      </section>)}</div>}
    <HomeSections items={SECTIONS} />
  </div>;
}
