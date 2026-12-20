"use client";
import { useLocale } from "@/lib/locale";
import Feedback from "@/components/Feedback";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { api, type HistoryItem } from "@/lib/api";
import { finalScore, summarize } from "@/lib/calibration";
import { ProgressChart } from "@/components/ProgressChart";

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
        <>
        <div className="print-actions"><button type="button" className="button-secondary" onClick={() => window.print()}>{t("Печать / PDF")}</button></div>
        <ProgressChart items={items} />
        <CalibrationPanel items={items} />
        <div className="record-list">
          {items.map((item) => (
            <article className="record-row" key={item.id}>
              <div className="record-topline"><Link href={`/cases#${item.caseId}`}>{item.caseTitle}</Link><span>{new Date(item.createdAt).toLocaleDateString(locale)}</span></div>
              <p className="record-hypothesis">{item.hypothesis}</p>
              <Feedback evaluation={item.evaluation}/>
            </article>
          ))}
        </div>
        </>
      )}
    </div>
  );
}

function CalibrationPanel({ items }: { items: HistoryItem[] }) {
  const { t } = useLocale();
  const summary = summarize(items.flatMap(item => {
    const confidence = item.evaluation.reasoning?.confidence;
    return confidence === undefined ? [] : [{ confidence, score: finalScore(item.evaluation) }];
  }));
  if (!summary) return null;
  const verdict = {
    few: "Нужно минимум 3 разбора с указанной уверенностью, чтобы увидеть закономерность.",
    overconfident: "Вы систематически уверены сильнее, чем подтверждают оценки. Попробуйте чаще проверять альтернативу.",
    underconfident: "Ваши разборы лучше, чем вы думаете. Можно доверять своим наблюдениям смелее.",
    calibrated: "Ваша уверенность хорошо совпадает с оценками.",
  }[summary.verdict];
  return <section className="calibration-panel">
    <p className="eyebrow">{t("КАЛИБРОВКА УВЕРЕННОСТИ")}</p>
    <p><strong>{t("Средняя уверенность")}:</strong> {summary.confidence}% · <strong>{t("Средняя оценка")}:</strong> {summary.score}/100 · {t("Разборов")}: {summary.count}</p>
    <p>{t(verdict)}</p>
  </section>;
}
