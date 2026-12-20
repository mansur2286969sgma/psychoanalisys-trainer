"use client";

import { useState } from "react";
import { useLocale } from "@/lib/locale";

type Passage = { title: string; year: number; translator: string; text: string };
type Result = { available: boolean; terms: string[]; passages: Passage[]; answer: string | null; error?: string };

const EXAMPLES = ["Почему сновидение — исполнение желания?", "Что Фрейд писал о переносе?", "Как толпа влияет на человека?"];

/** Ссылки [1], [2] в ответе становятся переходами к фрагментам ниже. */
function withCitations(text: string, count: number) {
  return text.split(/(\[\d+\])/).map((part, i) => {
    const n = Number(part.slice(1, -1));
    return /^\[\d+\]$/.test(part) && n >= 1 && n <= count ? <a key={i} href={`#passage-${n}`} className="citation">{part}</a> : part;
  });
}

export default function FreudPage() {
  const { t, locale } = useLocale();
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  async function ask(text: string) {
    setQuestion(text); setBusy(true); setError(""); setResult(null);
    try {
      const response = await fetch("/api/expert/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Language": locale },
        body: JSON.stringify({ question: text }),
      });
      const data = await response.json();
      if (!response.ok && !data.passages) throw new Error(data.error ?? "Не удалось получить ответ");
      setResult(data);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  return <div className="content-page freud-page">
    <div className="page-heading">
      <p className="eyebrow">{t("ТЕКСТЫ ФРЕЙДА")}</p>
      <h1>{t("Спросить тексты Фрейда")}</h1>
      <p>{t("Вопрос ищется в 16 работах Фрейда (английские переводы начала XX века). ИИ отвечает только по найденным отрывкам и ссылается на них.")}</p>
    </div>
    <form className="freud-ask" onSubmit={event => { event.preventDefault(); if (question.trim()) void ask(question.trim()); }}>
      <input value={question} onChange={event => setQuestion(event.target.value)} maxLength={500} placeholder={t("Например: что Фрейд писал о забывании имён?")} aria-label={t("Ваш вопрос")} />
      <button type="submit" className="button-primary" disabled={busy || question.trim().length < 3}>{t(busy ? "Ищем…" : "Спросить")}</button>
    </form>
    <div className="freud-examples">{EXAMPLES.map(example => <button key={example} type="button" className="quote-toggle" disabled={busy} onClick={() => void ask(t(example))}>{t(example)}</button>)}</div>
    {error && <p role="alert" className="error-panel">{t(error)}</p>}
    {result && !result.available && <p className="inline-notice">{t("Библиотека трудов Фрейда не подключена на этом сервере.")}</p>}
    {result?.available && result.passages.length === 0 && <p className="inline-notice">{t("Не нашлось подходящих отрывков. Попробуйте назвать понятие: сновидение, перенос, вытеснение, тревога, табу.")}</p>}
    {result && result.passages.length > 0 && <>
      {result.answer
        ? <section className="freud-answer"><p>{withCitations(result.answer, result.passages.length)}</p>
            <small>{t("Ответ составлен ИИ только по отрывкам ниже. Проверяйте по ссылкам; взгляды Фрейда — исторические, а не современный клинический консенсус.")}</small></section>
        : <p className="inline-notice">{t(result.error ?? "ИИ не подключён — ниже самые близкие отрывки.")}</p>}
      <ol className="freud-passages">{result.passages.map((passage, i) => <li key={i} id={`passage-${i + 1}`}>
        <cite>[{i + 1}] {passage.title} ({passage.year}){passage.translator ? `, trans. ${passage.translator}` : ""}</cite>
        <blockquote lang="en">{passage.text}{passage.text.length >= 1500 ? "…" : ""}</blockquote>
      </li>)}</ol>
      <p className="freud-terms">{t("Искали по терминам")}: {result.terms.join(", ")}</p>
    </>}
  </div>;
}
