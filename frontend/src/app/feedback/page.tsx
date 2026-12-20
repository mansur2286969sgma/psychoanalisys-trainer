"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useLocale } from "@/lib/locale";
import { canSuggest, type SuggestionKind } from "@/lib/suggestions";

const KINDS: [SuggestionKind, string][] = [["idea", "Идея или улучшение"], ["bug", "Ошибка на сайте"], ["case", "Предложение кейса"]];

export default function FeedbackPage() {
  const { t } = useLocale();
  const { data: session } = useSession();
  const [kind, setKind] = useState<SuggestionKind>("idea");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState("");
  const allowed = canSuggest(session?.user.email);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setState("busy"); setError("");
    const response = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, message, page: new URLSearchParams(window.location.search).get("from") }),
    }).catch(() => null);
    if (response?.ok) { setState("sent"); setMessage(""); return; }
    const payload = (await response?.json().catch(() => null)) as { error?: string } | null;
    setError(payload?.error ?? "Не удалось отправить. Попробуйте позже.");
    setState("idle");
  }

  return <div className="content-page">
    <div className="page-heading">
      <p className="eyebrow">{t("ОБРАТНАЯ СВЯЗЬ")}</p>
      <h1>{t("Предложить идею")}</h1>
      <p>{t("Расскажите, что улучшить, где ошибка или какой кейс добавить. Сообщения читает команда проекта.")}</p>
    </div>
    {!allowed ? <div className="inline-notice">
      <p>{t("Предложения принимаются от аккаунтов с почтой. Зарегистрируйтесь, чтобы отправить сообщение.")}</p>
      <Link className="button-primary" href="/register">{t("Регистрация")}</Link>
    </div> : state === "sent" ? <div className="inline-notice">
      <p>{t("Спасибо! Сообщение сохранено.")}</p>
      <button type="button" className="button-secondary" onClick={() => setState("idle")}>{t("Отправить ещё")}</button>
    </div> : <form className="feedback-form" onSubmit={submit}>
      <fieldset>
        <legend>{t("Тип сообщения")}</legend>
        {KINDS.map(([value, label]) => <label key={value}>
          <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} /> {t(label)}
        </label>)}
      </fieldset>
      <label>{t("Сообщение")}
        <textarea required minLength={10} maxLength={2000} rows={6} value={message} onChange={event => setMessage(event.target.value)} />
      </label>
      <small>{t("Вместе с сообщением сохраняется ваша почта, чтобы мы могли ответить.")}</small>
      {error && <p role="alert" className="error-panel">{t(error)}</p>}
      <button type="submit" className="button-primary" disabled={state === "busy"}>{t(state === "busy" ? "Отправляем…" : "Отправить")}</button>
    </form>}
  </div>;
}
