"use client";

import { useState } from "react";
import { useLocale } from "@/lib/locale";

// Название концепции в базе → поисковый запрос по английскому переводу трудов Фрейда.
const TERMS: Record<string, string> = {
  "Бессознательное": "unconscious",
  "Id (Оно)": "pleasure principle",
  "Ego (Я)": "ego reality",
  // Термин «Сверх-Я» появился в 1923 г.; в корпусе (до 1921 г.) ему соответствует «идеал Я».
  "Super-Ego (Сверх-Я)": "ego ideal",
  "Вытеснение": "repression",
  "Защитные механизмы": "defence",
  "Бессознательный конфликт": "conflict unconscious",
  "Сновидения": "dream wish",
  "Свободные ассоциации": "free association",
  "Перенос (трансфер)": "transference",
  "Психосексуальное развитие": "sexual development",
  "Психоаналитическая интерпретация": "interpretation",
};

type Passage = { workId: string; title: string; year: number; translator: string; snippet: string };

/** Подлинные фрагменты Фрейда к концепциям разбора; грузятся только при раскрытии. */
export function FreudSources({ concepts }: { concepts: string[] }) {
  const { t } = useLocale();
  const known = concepts.filter(name => TERMS[name]).slice(0, 3);
  const [passages, setPassages] = useState<Record<string, Passage | null> | null>(null);
  if (known.length === 0) return null;

  async function load() {
    if (passages) return;
    const entries = await Promise.all(known.map(async name => {
      try {
        const response = await fetch(`/api/expert/library?q=${encodeURIComponent(TERMS[name])}`);
        const data: { results: Passage[] } = await response.json();
        return [name, data.results[0] ?? null] as const;
      } catch {
        return [name, null] as const;
      }
    }));
    setPassages(Object.fromEntries(entries));
  }

  return <details className="freud-sources" onToggle={event => { if ((event.target as HTMLDetailsElement).open) void load(); }}>
    <summary>{t("Что писал Фрейд")}</summary>
    {!passages ? <p>{t("Загрузка…")}</p> : known.map(name => {
      const passage = passages[name];
      return <blockquote key={name}>
        <strong>{t(name)}</strong>
        {passage ? <>
          <p>{passage.snippet.split(/(\[[^\]\d][^\]]*\])/).map((part, i) =>
            part.startsWith("[") ? <mark key={i}>{part.slice(1, -1)}</mark> : part)}</p>
          <cite>{passage.title} ({passage.year}){passage.translator ? `, trans. ${passage.translator}` : ""}</cite>
        </> : <p>{t("Подходящий фрагмент не найден.")}</p>}
      </blockquote>;
    })}
  </details>;
}
