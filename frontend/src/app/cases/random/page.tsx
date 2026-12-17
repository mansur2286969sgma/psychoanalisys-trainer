"use client";
import { useLocale } from "@/lib/locale";
import CasePractice from "@/components/CasePractice";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type CaseItem, type Concept } from "@/lib/api";

const fallbackConcepts: Concept[] = [
  { id: "unconscious", name: "Бессознательное", description: "", category: "structure" },
  { id: "id", name: "Id (Оно)", description: "", category: "structure" },
  { id: "ego", name: "Ego (Я)", description: "", category: "structure" },
  { id: "superego", name: "Super-Ego (Сверх-Я)", description: "", category: "structure" },
  { id: "repression", name: "Вытеснение", description: "", category: "defense_mechanism" },
  { id: "defenses", name: "Защитные механизмы", description: "", category: "defense_mechanism" },
  { id: "conflict", name: "Бессознательный конфликт", description: "", category: "process" },
  { id: "dreams", name: "Сновидения", description: "", category: "process" },
  { id: "free-association", name: "Свободные ассоциации", description: "", category: "method" },
  { id: "transference", name: "Перенос (трансфер)", description: "", category: "process" },
  { id: "development", name: "Психосексуальное развитие", description: "", category: "development" },
  { id: "interpretation", name: "Психоаналитическая интерпретация", description: "", category: "method" },
];

export default function RandomCasePage() {
  const { t } = useLocale();
  const [caseItem, setCaseItem] = useState<CaseItem | null>(null);
  const [concepts, setConcepts] = useState<Concept[]>([]);
  const [conceptsLoaded, setConceptsLoaded] = useState(false);
  const [concept, setConcept] = useState("");
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState("intermediate");
  const [caseGenerationMode, setCaseGenerationMode] = useState("");
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [mode, setMode] = useState("");
  const [error, setError] = useState("");
  const generationAvailable = mode === "local" || mode === "external" || mode === "templates";

  useEffect(() => {
    let cancelled = false;
    api.getConcepts("student")
      .then(items => {
        if (!cancelled) {
          if (items.length) {
            setConcepts(items);
            setConcept(items[0].id);
            setConceptsLoaded(true);
          } else {
            setConcepts(fallbackConcepts);
            setConcept(fallbackConcepts[0].id);
            setError("Список концепций не загрузился. Перезапустите Rust API.");
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setConcepts(fallbackConcepts);
          setConcept(fallbackConcepts[0].id);
          setError("Список концепций не загрузился. Перезапустите Rust API.");
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    api.getHealth()
      .then(health => { if (!cancelled) setMode(health.generationMode ?? "outdated"); })
      .catch(() => { if (!cancelled) setMode("unavailable"); });
    return () => { cancelled = true; };
  }, []);

  async function generate(event: React.FormEvent) {
    event.preventDefault();
    if (generating) return;
    setGenerating(true); setError("");
    try {
      const item = await api.generatePracticeCase({topic: topic.trim(), concept, difficulty});
      setCaseItem(item);
      setCaseGenerationMode(mode);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Не удалось сгенерировать кейс"));
    } finally { setGenerating(false); }
  }

  const generateLabel = generating
    ? mode === "templates" ? "Подбираем сценарий…" : "Модель пишет кейс…"
    : "Сгенерировать новый кейс";

  return <div className="content-page">
    <div className="page-heading"><p className="eyebrow">{t("ТРЕНИРОВКА · КЕЙС ДЛЯ РАЗБОРА")}</p><h1>{t("Случай для разбора")}</h1></div>
    <section className="form-section">
      <h2>{t("Создать кейс по Фрейду")}</h2>
      <p className="inline-notice">{t("Новый вымышленный случай: выберите тему, концепцию и сложность. Кейс сохранится для вашей практики.")}</p>
      <form onSubmit={generate}>
        <fieldset className="generation-fields">
          <label>{t("Тема кейса")}<input value={topic} maxLength={300} required placeholder={t("Например: страх ошибки и ожидания родителей")} onChange={event => setTopic(event.target.value)} /></label>
          <div className="form-grid">
            <label>{t("Концепция для генерации")}<select value={concept} onChange={event => setConcept(event.target.value)}>{concepts.map(item => <option key={item.id} value={item.id}>{t(item.name)}</option>)}</select></label>
            <label>{t("Сложность")}<select value={difficulty} onChange={event => setDifficulty(event.target.value)}><option value="beginner">{t("Начальная")}</option><option value="intermediate">{t("Средняя")}</option><option value="advanced">{t("Продвинутая")}</option></select></label>
          </div>
          <button className="button-primary" type="submit" disabled={loading || !conceptsLoaded || generating || !topic.trim() || !concept || !generationAvailable}>{t(generateLabel)}</button>
        </fieldset>
      </form>
      {generating && <p role="status" aria-live="polite">{t(mode === "templates" ? "Подбираем сценарий…" : "Готовим историю и учебный разбор. Первый запрос может занять до трёх минут.")}</p>}
      {mode === "local" && <p role="status">{t("Локальная модель · кейсы по Фрейду на русском")}</p>}
      {mode === "external" && <p role="status">{t("Генерация через подключённую модель")}</p>}
      {mode === "templates" && <p role="status">{t("Шаблонная генерация без API-ключа. Тема задаёт заголовок; сюжет выбирается по концепции.")}</p>}
      {mode === "unavailable" && <p role="status">{t("Backend недоступен. Запустите Rust API.")}</p>}
      {mode === "outdated" && <p role="status">{t("Запущен устаревший backend. Перезапустите Rust API.")}</p>}
      {!mode && <p role="status">{t("Проверяем режим генерации…")}</p>}
      <p className="inline-notice">{t(mode === "templates" ? "Шаблонный сценарий выбирается по концепции и может быть менее разнообразным; проверьте материал перед использованием." : "Кейс и его разбор созданы моделью и могут содержать ошибки. Это учебная гипотеза, а не диагноз и не подлинный случай Фрейда.")}</p>
    </section>
    {error && <p className="error-panel" role="alert">{t(error)}</p>}
    {loading ? <div className="skeleton-case"><span /><span /><span /></div> : caseItem ? <article className="practice-case" aria-busy={generating}>
      <div className="case-heading-line"><div><span className={`source-tag ${caseGenerationMode === "templates" ? "" : "source-ai"}`}>{t(caseGenerationMode === "templates" ? "Шаблонный кейс" : "Сгенерированный кейс")}</span><span className="difficulty-tag">{t(caseItem.difficulty)}</span></div><span className="case-demographic">{caseItem.patientAge} {t("лет ·")} {caseItem.patientOccupation}</span></div>
      <h2>{caseItem.title}</h2><p className="case-description">{caseItem.presentingProblem}</p>
      <div className="concept-tags">{caseItem.concepts.map(item => <span key={item.id}>{t(item.name)}</span>)}</div>
      <CasePractice caseItem={caseItem} />
    </article> : <div className="empty-state"><h2>{t("Ваш первый кейс")}</h2><p>{t("Задайте тему выше и создайте случай для самостоятельного разбора.")}</p><Link href="/cases">{t("Перейти в каталог")}</Link></div>}
  </div>;
}
