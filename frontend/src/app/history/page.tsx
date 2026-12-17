"use client";
import { useLocale } from "@/lib/locale";
import Feedback from "@/components/Feedback";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { api, type HistoryItem } from "@/lib/api";

export default function HistoryPage() {
  const { t, locale } = useLocale();
  const { data: session } = useSession();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api.getMyAnswers(session?.user.id)
      .then((loadedItems) => { if (!cancelled) setItems(loadedItems); })
      .catch((reason: Error) => { if (!cancelled) setError(reason.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [session?.user.id]);

  return (
    <div className="content-page">
      <div className="page-heading">
        <p className="eyebrow">{t("ЗАПИСИ РАЗБОРА")}</p>
        <h1>{t("Мои ответы")}</h1>
        <p>{t("Ваши гипотезы и обратная связь по вымышленным учебным кейсам.")}</p>
      </div>
      {error && <p className="error-panel" role="alert">{error}</p>}
      {loading ? (
        <div className="skeleton-list" aria-label={t("Загрузка ответов")}><span /><span /><span /></div>
      ) : items.length === 0 && !error ? (
        <div className="empty-state"><h2>{t("Пока нет отправленных гипотез")}</h2><p>{t("Выберите кейс и сохраните первое наблюдение.")}</p><Link className="button-primary" href="/cases">{t("Открыть каталог")}</Link></div>
      ) : (
        <div className="record-list">
          {items.map((item) => (
            <article className="record-row" key={item.id}>
              <div className="record-topline"><Link href={`/cases#${item.caseId}`}>{item.caseTitle}</Link><span>{new Date(item.createdAt).toLocaleDateString(locale)}</span></div>
              <p className="record-hypothesis">{item.hypothesis}</p>
              <Feedback evaluation={item.evaluation}/>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
