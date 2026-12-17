"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { useLocale } from "@/lib/locale";

const KEY = "aisana-onboarding-done";
const EVENT = "aisana-onboarding";
const STEPS = [
  ["Поговорите с пациентом", "Открытые и бережные вопросы повышают доверие, наводящие и грубые — сопротивление."],
  ["Отмечайте его слова", "Кнопка «+ наблюдение» на реплике пациента добавляет её в разбор как доказательство."],
  ["Постройте гипотезу и альтернативу", "Опирайтесь на цитаты, предложите другое объяснение и вопрос, который их различит."],
  ["Сравните уверенность с оценкой", "Укажите, насколько уверены, и посмотрите, совпадает ли это с результатом."],
];

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  return () => window.removeEventListener(EVENT, callback);
}
function isDone() {
  try { return localStorage.getItem(KEY) === "1"; } catch { return true; }
}

/** Короткая инструкция для первого входа; скрывается навсегда кнопкой «Понятно». */
export function Onboarding() {
  const { t } = useLocale();
  const done = useSyncExternalStore(subscribe, isDone, () => true);
  if (done) return null;
  function dismiss() {
    try { localStorage.setItem(KEY, "1"); } catch { /* Storage may be disabled. */ }
    window.dispatchEvent(new Event(EVENT));
  }
  return <section className="onboarding" aria-label={t("Как работать с тренажёром")}>
    <p className="eyebrow">{t("КАК РАБОТАТЬ С ТРЕНАЖЁРОМ")}</p>
    <ol>{STEPS.map(([title, text]) => <li key={title}><strong>{t(title)}</strong><span>{t(text)}</span></li>)}</ol>
    <div className="practice-toolbar">
      <Link className="button-primary" href="/cases">{t("Выбрать кейс")}</Link>
      <button type="button" className="button-secondary" onClick={dismiss}>{t("Понятно")}</button>
    </div>
  </section>;
}
