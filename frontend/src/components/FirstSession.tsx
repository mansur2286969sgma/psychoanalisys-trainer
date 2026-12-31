"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useActiveRole } from "@/app/providers";
import { LiveSession } from "@/components/LiveSession";
import { api, type CaseItem, type LiveSessionItem } from "@/lib/api";
import { useLocale } from "@/lib/locale";
import { formatTime } from "@/lib/speech";

/** Страница «Первая консультация»: выбор пациента, сама сессия и история тревоги. */
export function FirstSession({ initialCaseId }: { initialCaseId: string }) {
  const { t, locale } = useLocale();
  const { role } = useActiveRole();
  const [cases, setCases] = useState<CaseItem[] | null>(null);
  const [past, setPast] = useState<LiveSessionItem[]>([]);
  const [caseId, setCaseId] = useState(initialCaseId);
  const [error, setError] = useState("");

  const loadPast = useCallback(() => { api.getLiveSessions().then(setPast).catch(() => {}); }, []);
  useEffect(() => {
    if (role !== "student") return;
    let cancelled = false;
    api.getCases("student").then(items => { if (!cancelled) setCases(items); }).catch((reason: Error) => { if (!cancelled) setError(reason.message); });
    loadPast();
    return () => { cancelled = true; };
  }, [role, loadPast]);

  const selected = cases?.find(item => item.id === caseId);
  return <div className="content-page">
    <div className="page-heading">
      <p className="eyebrow">{t("РЕПЕТИЦИЯ")}</p>
      <h1>{t("Первая консультация")}</h1>
      <p>{t("Живой разговор с вымышленным пациентом: на время, голосом и с трудными моментами.")}</p>
    </div>
    {role !== "student" && <p className="inline-notice">{t("Консультация доступна в режиме студента. Переключите просмотр в шапке.")}</p>}
    {error && <p role="alert" className="error-panel">{t(error)}</p>}
    {role === "student" && cases && (selected
      ? <LiveSession key={selected.id} caseItem={selected} past={past} onFinished={loadPast} onBack={() => setCaseId("")} />
      : cases.length === 0
        ? <div className="empty-state"><h2>{t("Кейсов пока нет")}</h2><p>{t("Создайте кейс в генераторе или дождитесь публикации от преподавателя.")}</p><Link className="button-primary" href="/cases/random">{t("Генератор кейсов")}</Link></div>
        : <section><h2 className="live-pick-title">{t("Выберите пациента")}</h2>
          <ul className="live-pick">{cases.map(item => <li key={item.id}><button type="button" onClick={() => setCaseId(item.id)}>
            <strong>{item.title}</strong><span>{item.patientAge} {t("лет ·")} {item.patientOccupation || t("профессия не указана")}</span>
          </button></li>)}</ul></section>)}
    {past.length > 0 && <section className="live-past">
      <h2>{t("Прошлые консультации")}</h2>
      <ul>{past.toReversed().slice(0, 10).map(item => <li key={item.id}>
        <span>{new Date(`${item.startedAt.replace(" ", "T")}Z`).toLocaleDateString(locale)} · {item.caseTitle}</span>
        <span>{t("Тревога")}: <strong>{item.anxietyBefore} → {item.anxietyAfter}</strong> · {formatTime(item.durationSeconds)} · {t("реплик")}: {item.questions}</span>
      </li>)}</ul>
    </section>}
  </div>;
}
