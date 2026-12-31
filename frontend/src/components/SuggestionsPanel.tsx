"use client";

import { useEffect, useRef, useState } from "react";
import { formatDate } from "@/lib/dates";
import { useLocale } from "@/lib/locale";
import { fetchSuggestions, type Suggestion } from "@/lib/suggestions";

const KIND_LABEL: Record<string, string> = { idea: "Идея или улучшение", bug: "Ошибка на сайте", case: "Предложение кейса" };

/** Предложения пользователей для администратора: новые сверху, отметка «учтено». */
export function SuggestionsPanel({ open = false }: { open?: boolean }) {
  const { t, locale } = useLocale();
  const [items, setItems] = useState<Suggestion[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchSuggestions().then(data => { if (!cancelled) setItems(data); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  const panel = useRef<HTMLDetailsElement>(null);
  const ready = items !== null;
  useEffect(() => { if (open && ready) panel.current?.scrollIntoView({ block: "start" }); }, [open, ready]);
  if (!items) return null;
  const fresh = items.filter(item => item.status === "new").length;

  async function toggle(item: Suggestion) {
    const status = item.status === "new" ? "done" : "new";
    const response = await fetch("/api/feedback", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id, status }) });
    if (response.ok) setItems(list => list?.map(other => other.id === item.id ? { ...other, status } : other) ?? null);
  }

  return <details ref={panel} className="suggestions-panel" open={open}>
    <summary>{t("Предложения пользователей")} · {t("новых")}: {fresh} / {items.length}</summary>
    {items.length === 0 ? <p>{t("Пока нет сообщений.")}</p> : <ul>{items.map(item => <li key={item.id} className={item.status === "done" ? "is-done" : ""}>
      <p className="suggestion-meta"><strong>{t(KIND_LABEL[item.kind] ?? item.kind)}</strong> · {item.email} · {formatDate(item.createdAt, locale)}{item.page ? ` · ${item.page}` : ""}</p>
      <p>{item.message}</p>
      <button type="button" className="button-secondary" onClick={() => toggle(item)}>{t(item.status === "new" ? "Отметить учтённым" : "Вернуть в новые")}</button>
    </li>)}</ul>}
  </details>;
}
