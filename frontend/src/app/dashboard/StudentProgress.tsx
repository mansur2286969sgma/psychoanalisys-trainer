"use client";
import { useLocale } from "@/lib/locale";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { api, type ProgressItem } from "@/lib/api";

export default function StudentProgress() {
  const { t } = useLocale();
  const { data: session } = useSession();
  const [progress, setProgress] = useState<ProgressItem[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    api.getProgress(session?.user.id)
      .then((items) => { if (!cancelled) setProgress(items); })
      .catch((reason: Error) => { if (!cancelled) setError(reason.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [session?.user.id]);

  return (
    <section className="progress-section">
      {error && <p role="alert" className="error-panel">{error}</p>}
      {loading ? <div className="skeleton-list" aria-label={t("Загрузка прогресса")}><span /><span /><span /></div> : progress.length === 0 ? <div className="empty-state"><h2>{t("Нет данных о попытках")}</h2><p>{t("После отправки первой гипотезы здесь появится ваш прогресс.")}</p></div> : <div className="progress-list">
        {progress.map((item) => (
          <div key={item.conceptId} className="progress-row">
            <span>{t(item.conceptName)}</span>
            <span>{item.attempts} {t("ответов ·")} {Math.round(item.averageScore)} {t("баллов")}</span>
            <meter min={0} max={100} value={Math.max(0,Math.min(100,item.averageScore))} aria-label={t(item.conceptName)}/>
          </div>
        ))}
      </div>}
    </section>
  );
}
