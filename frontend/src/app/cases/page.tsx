"use client";
import { useLocale } from "@/lib/locale";
import CasePractice from "@/components/CasePractice";

import { useEffect, useState } from "react";
import Link from "next/link";

import { api, type CaseItem } from "@/lib/api";
import { useActiveRole } from "@/app/providers";

export default function CasesPage() {
  const { t } = useLocale();
  const { role } = useActiveRole();
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [activeCase, setActiveCase] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search,setSearch]=useState("");
  const [difficulty,setDifficulty]=useState("");
  const [conceptFilter,setConceptFilter]=useState("");
  const [sourceFilter,setSourceFilter]=useState("");

  useEffect(() => {
    let cancelled = false;
    api.getCases(role)
      .then((items) => {
        if (cancelled) return;
        setCases(items);
        // Ссылка вида /cases#id открывает нужный кейс.
        const linked = window.location.hash.slice(1);
        if (items.some(item => item.id === linked)) {
          setActiveCase(linked);
          requestAnimationFrame(() => document.getElementById(linked)?.scrollIntoView());
        }
      })
      .catch((reason: Error) => { if (!cancelled) setError(reason.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [role]);

  const visibleCases=cases.filter(item=>(!difficulty||item.difficulty===difficulty)&&(!conceptFilter||item.concepts.some(concept=>concept.id===conceptFilter))&&(!sourceFilter||(sourceFilter==="ai"?item.source==="ai":item.source!=="ai"))&&`${item.title} ${item.presentingProblem} ${item.concepts.map(concept=>t(concept.name)).join(" ")}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const availableConcepts=[...new Map(cases.flatMap(item=>item.concepts).map(concept=>[concept.id,concept])).values()];
  return (
    <div className="content-page">
      <div className="page-heading page-heading-inline">
        <div><p className="eyebrow">{t("КАТАЛОГ ·")} {role === "teacher" ? t("ПРЕПОДАВАТЕЛЬ") : t("СТУДЕНТ")}</p><h1>{role === "teacher" ? t("Кейсы") : t("Доступные кейсы")}</h1></div>
        {role === "student" && <Link href="/cases/random" className="button-secondary">{t("Генератор кейсов")}</Link>}
      </div>
      {error && <p role="alert" className="error-panel">{t(error)}</p>}
      <div className="case-filters"><input aria-label={t("Поиск кейсов")} placeholder={t("Поиск по названию и описанию")} value={search} onChange={event=>setSearch(event.target.value)}/><select aria-label={t("Сложность")} value={difficulty} onChange={event=>setDifficulty(event.target.value)}><option value="">{t("Любая сложность")}</option>{["beginner","intermediate","advanced"].map(value=><option key={value} value={value}>{t(value)}</option>)}</select><select aria-label={t("Фильтр по концепции")} value={conceptFilter} onChange={event=>setConceptFilter(event.target.value)}><option value="">{t("Все концепции")}</option>{availableConcepts.map(concept=><option key={concept.id} value={concept.id}>{t(concept.name)}</option>)}</select><select aria-label={t("Источник")} value={sourceFilter} onChange={event=>setSourceFilter(event.target.value)}><option value="">{t("Все источники")}</option><option value="teacher">{t("Преподаватель")}</option><option value="ai">{t("Сгенерированный кейс")}</option></select></div>
      {!loading&&<p className="search-count" aria-live="polite">{t("Найдено кейсов")}: {visibleCases.length}</p>}
      {loading ? <div className="skeleton-list" aria-label={t("Загрузка кейсов")}><span /><span /><span /></div> : <div className="case-list">
        {visibleCases.map((c) => (
          <article key={c.id} id={c.id} className="case-card">
            <button
              type="button"
              onClick={() => {
                setActiveCase(activeCase === c.id ? null : c.id);
              }}
              className="case-toggle"
              aria-expanded={activeCase === c.id}
            >
              <span className="case-heading-line">
                <span><span className={`source-tag ${c.source === "ai" ? "source-ai" : ""}`}>{c.source === "ai" ? t("Сгенерированный кейс") : t("Преподаватель")}</span> <span className="difficulty-tag">{t(c.difficulty)}</span></span>
                <span className="case-demographic">{c.patientAge} {t("лет ·")} {c.patientOccupation || t("профессия не указана")}</span>
              </span>
              <span className="case-title">{c.title}</span>
              <span className="case-summary">{c.presentingProblem}</span>
              <span className="concept-tags">{c.concepts.map((concept) => <span key={concept.id}>{t(concept.name)}</span>)}</span>
            </button>
            {activeCase === c.id && (
              <div className="case-detail">
                {role === "student" ? <>
                  <CasePractice caseItem={c} />
                </> : <>
                  <p><strong>{t("История:")}</strong> {c.background || t("Доступна преподавателю в редакторе кейса.")}</p>
                  <p><strong>{t("Скрытый конфликт:")}</strong> {c.hiddenConflict || t("Не указан.")}</p>
                </>}
              </div>
            )}
          </article>
        ))}
        {cases.length>0&&visibleCases.length===0&&<div className="empty-state"><p>{t("По этим фильтрам ничего не найдено")}</p><button type="button" className="button-secondary" onClick={()=>{setSearch("");setDifficulty("");setConceptFilter("");setSourceFilter("");}}>{t("Сбросить фильтры")}</button></div>}
        {cases.length === 0 && !error && <div className="empty-state"><h2>{t("Кейсов пока нет")}</h2><p>{role === "teacher" ? t("Создайте первый учебный материал.") : t("Когда преподаватель опубликует кейс, он появится здесь.")}</p>{role === "teacher" && <a className="button-primary" href="/teacher/cases/new">{t("Создать кейс")}</a>}</div>}
      </div>}
    </div>
  );
}
