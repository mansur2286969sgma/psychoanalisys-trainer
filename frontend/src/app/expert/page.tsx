"use client";
import { useRef, useState } from "react";
import { useLocale } from "@/lib/locale";
import { facts, rules, sources, text, knowledgeVersion, type FactId, type Observation, type infer, type evaluateHypothesis } from "@/lib/expert";
import { expertCases } from "@/lib/expert-cases";

const copy = {
  title: text("Экспертная система Фрейда", "Freud expert system", "Фрейд сараптамалық жүйесі"),
  subtitle: text("Выберите учебный случай или укажите наблюдения. Система сопоставит факты с правилами и покажет основания каждой гипотезы.", "Choose a learning case or enter observations. The system matches facts against rules and explains the basis of each hypothesis.", "Оқу кейсін таңдаңыз немесе бақылауларды белгілеңіз. Жүйе фактілерді ережелермен салыстырып, әр болжамның негізін көрсетеді."),
  scope: text("Учебная модель исторической теории. Результаты — гипотезы для обсуждения, не диагноз и не клиническая оценка. Неизвестный факт не считается отсутствующим.", "An educational model of a historical theory. Results are discussion hypotheses, not diagnoses or clinical assessments. An unknown fact is not treated as absent.", "Тарихи теорияның оқу моделі. Нәтижелер — диагноз не клиникалық баға емес, талқылауға арналған болжамдар. Белгісіз факт жоқ деп саналмайды."),
  cases: text("Учебные примеры", "Learning examples", "Оқу мысалдары"),
  facts: text("Наблюдения", "Observations", "Бақылаулар"),
  yes: text("Есть", "Present", "Бар"), no: text("Нет", "Absent", "Жоқ"), unknown: text("Неизвестно", "Unknown", "Белгісіз"),
  reset: text("Очистить", "Reset", "Тазарту"),
  analyze: text("Выполнить разбор", "Run analysis", "Талдау жүргізу"),
  busy: text("Анализируем…", "Analysing…", "Талдануда…"),
  hypothesis: text("Ваша гипотеза (необязательно)", "Your hypothesis (optional)", "Сіздің болжамыңыз (міндетті емес)"),
  results: text("Результат применения правил", "Rule results", "Ережелерді қолдану нәтижесі"),
  supported: text("Условия правила выполнены", "Rule conditions met", "Ереже шарттары орындалды"),
  insufficient: text("Недостаточно данных", "Insufficient information", "Мәлімет жеткіліксіз"),
  unsupported: text("Условия правила не выполнены", "Rule conditions not met", "Ереже шарттары орындалмады"),
  matched: text("Подтверждено наблюдениями", "Supported by observations", "Бақылаулармен расталған"),
  missing: text("Нужно уточнить", "Needs clarification", "Нақтылау қажет"),
  contradicted: text("Отмечено как отсутствующее", "Marked absent", "Жоқ деп белгіленген"),
  alternative: text("Альтернативное объяснение", "Alternative explanation", "Балама түсіндірме"),
  next: text("Вопрос для проверки", "Question to explore", "Тексеруге арналған сұрақ"),
  knowledge: text("База знаний", "Knowledge base", "Білім базасы"),
  source: text("Первоисточник и материал для чтения", "Original work and further reading", "Түпнұсқа еңбек және қосымша оқу материалы"),
  rubric: text("Совпадение терминов с применимыми правилами", "Term coverage for applicable rules", "Қолданылатын ережелерге сай терминдерді қамту"),
  rubricNote: text("Это проверка упоминания терминов, а не качества рассуждения. Отрицания и смысл текста автоматически не оцениваются.", "This checks term mentions, not reasoning quality. Negation and meaning are not evaluated automatically.", "Бұл — пайымдау сапасы емес, терминдердің аталуын тексеру. Терістеу мен мәтін мағынасы автоматты бағаланбайды."),
  error: text("Не удалось выполнить разбор. Попробуйте ещё раз.", "Analysis failed. Please try again.", "Талдау орындалмады. Қайталап көріңіз."),
  changed: text("Наблюдения изменены. Выполните разбор заново.", "Observations changed. Run analysis again.", "Бақылаулар өзгерді. Талдауды қайта жүргізіңіз."),
  libraryTitle: text("Поиск по трудам Фрейда (EN)", "Search Freud's works (EN)", "Фрейд еңбектерінен іздеу (EN)"),
  libraryNote: text("Полнотекстовый поиск по 16 произведениям из freud-library.sqlite (английский перевод, public domain).", "Full-text search across 16 works in freud-library.sqlite (English translation, public domain).", "freud-library.sqlite ішіндегі 16 еңбек бойынша толық мәтінді іздеу (ағылшын аудармасы, public domain)."),
  libraryPlaceholder: text("Например: repression dream resistance", "For example: repression dream resistance", "Мысалы: repression dream resistance"),
  librarySearch: text("Найти цитаты", "Search quotes", "Дәйексөз іздеу"),
  libraryEmpty: text("Совпадений не найдено.", "No matching passages found.", "Сәйкес үзінділер табылмады."),
  libraryUnavailable: text("Локальная библиотека freud-library.sqlite не подключена.", "Local freud-library.sqlite is not available.", "Жергілікті freud-library.sqlite кітапханасы қолжетімсіз."),
};
type LibraryResult = { workId: string; title: string; author: string; translator: string; year: number; source: string; snippet: string };
type Analysis = { version: string; results: ReturnType<typeof infer>; vocabulary: ReturnType<typeof evaluateHypothesis> | null };
export default function ExpertPage() {
  const { locale } = useLocale();
  const [observations, setObservations] = useState<Partial<Record<FactId, Observation["value"]>>>({});
  const [selectedCase, setSelectedCase] = useState("");
  const [hypothesis, setHypothesis] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [libraryQuery, setLibraryQuery] = useState("");
  const [libraryResults, setLibraryResults] = useState<LibraryResult[] | null>(null);
  const [libraryAvailable, setLibraryAvailable] = useState(true);
  const [libraryBusy, setLibraryBusy] = useState(false);
  const revision = useRef(0);
  const c = (key: keyof typeof copy) => copy[key][locale];
  function change() { revision.current++; setAnalysis(null); setError(false); }
  async function analyze(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(false);
    const currentRevision = revision.current;
    try {
      const response = await fetch("/api/expert", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ observations: Object.entries(observations).map(([fact, value]) => ({ fact, value })), hypothesis }) });
      if (!response.ok) throw new Error("analysis");
      const result: Analysis = await response.json();
      if (currentRevision === revision.current) setAnalysis(result);
    } catch { setError(true); } finally { setBusy(false); }
  }
  async function searchLibrary(event: React.FormEvent) {
    event.preventDefault();
    const q = libraryQuery.trim();
    if (!q || libraryBusy) return;
    setLibraryBusy(true);
    try {
      const response = await fetch(`/api/expert/library?q=${encodeURIComponent(q)}`);
      if (!response.ok) throw new Error("library");
      const data: { available: boolean; results: LibraryResult[] } = await response.json();
      setLibraryAvailable(data.available);
      setLibraryResults(data.results);
    } catch {
      setLibraryResults([]);
    } finally {
      setLibraryBusy(false);
    }
  }
  const activeCase = expertCases.find(item => item.id === selectedCase);
  return <div className="content-page expert-page">
    <div className="page-heading"><p className="eyebrow">FREUD · {knowledgeVersion} · RU / EN / KK</p><h1>{c("title")}</h1><p>{c("subtitle")}</p></div>
    <p className="inline-notice">{c("scope")}</p>
    <section className="form-section"><h2>{c("cases")}</h2><div className="expert-case-buttons">
      {expertCases.map(item => <button className="button-secondary" aria-pressed={selectedCase === item.id} key={item.id} onClick={() => {
        change(); setSelectedCase(item.id); setHypothesis(""); setObservations(Object.fromEntries(item.observations.map(o => [o.fact, o.value])));
      }}>{item.title[locale]}</button>)}
    </div>{activeCase && <p className="case-description">{activeCase.description[locale]}</p>}</section>
    <form onSubmit={analyze}>
      <div className="page-heading-inline"><h2>{c("facts")}</h2><button className="button-secondary" type="button" onClick={() => { change(); setSelectedCase(""); setObservations({}); setHypothesis(""); }}>{c("reset")}</button></div>
      <div className="expert-facts">{facts.map(fact => <label className="expert-fact" key={fact.id}><span>{fact.label[locale]}</span><select value={observations[fact.id] ?? "unknown"} onChange={event => {
        change(); setSelectedCase(""); setObservations(previous => ({ ...previous, [fact.id]: event.target.value as Observation["value"] }));
      }}><option value="unknown">{c("unknown")}</option><option value="yes">{c("yes")}</option><option value="no">{c("no")}</option></select></label>)}</div>
      <label className="answer-form">{c("hypothesis")}<textarea maxLength={10000} value={hypothesis} onChange={event => { change(); setHypothesis(event.target.value); }} /></label>
      <button className="button-primary" disabled={busy} type="submit">{c(busy ? "busy" : "analyze")}</button>
      {error && <p className="error-panel" role="alert">{c("error")}</p>}
    </form>
    {analysis && <section aria-live="polite" className="expert-results"><h2>{c("results")}</h2>
      {analysis.vocabulary && <div className="inline-notice"><strong>{c("rubric")}: {analysis.vocabulary.score}/100</strong><p>{c("rubricNote")}</p></div>}
      {[...analysis.results].sort((a,b) => Number(b.status === "supported") - Number(a.status === "supported")).map(result => {
        const rule = rules.find(r => r.id === result.ruleId)!;
        return <article className={`expert-result ${result.status}`} key={rule.id}>
          <div className="case-heading-line"><h3>{rule.name[locale]}</h3><span className="source-tag">{c(result.status as "supported" | "insufficient" | "unsupported")}</span></div>
          <p>{rule.required.map(id => facts.find(f => f.id === id)!.label[locale]).join(" + ")} → {rule.name[locale]}</p>
          {(["matched", "missing", "contradicted"] as const).map(key => result[key].length > 0 && <div key={key}><strong>{c(key)}</strong><ul>{result[key].map(id => <li key={id}>{facts.find(f => f.id === id)!.label[locale]}</li>)}</ul></div>)}
          <p>{rule.definition[locale]}</p><p><strong>{c("alternative")}:</strong> {rule.alternative[locale]}</p>
          <p><strong>{c("next")}:</strong> {rule.question[locale]}</p>
          <a href={sources[rule.source].url} target="_blank" rel="noreferrer">{sources[rule.source].title} ↗</a>
        </article>;
      })}</section>}
    <section className="expert-knowledge"><h2>{c("knowledge")} · {rules.length}</h2>{rules.map(rule => <details key={rule.id}><summary>{rule.name[locale]}</summary><p>{rule.definition[locale]}</p><p>{c("source")}: <a href={sources[rule.source].url} target="_blank" rel="noreferrer">{sources[rule.source].title}</a></p></details>)}</section>
    <section className="expert-knowledge">
      <h2>{c("libraryTitle")}</h2>
      <p className="inline-notice">{c("libraryNote")}</p>
      <form onSubmit={searchLibrary} className="chat-form">
        <input value={libraryQuery} maxLength={200} onChange={event => setLibraryQuery(event.target.value)} placeholder={c("libraryPlaceholder")} aria-label={c("libraryTitle")} />
        <button className="button-secondary" type="submit" disabled={libraryBusy || !libraryQuery.trim()}>{c("librarySearch")}</button>
      </form>
      {!libraryAvailable && <p className="inline-notice">{c("libraryUnavailable")}</p>}
      {libraryAvailable && libraryResults !== null && (libraryResults.length === 0
        ? <p className="inline-notice">{c("libraryEmpty")}</p>
        : <div className="record-list">{libraryResults.map((item, idx) => (
            <article className="record-row" key={`${item.workId}-${idx}`}>
              <div className="record-topline"><strong>{item.title}</strong><span>{item.year} · {item.translator}</span></div>
              <p className="record-hypothesis">{item.snippet}</p>
            </article>
          ))}</div>)}
    </section>
  </div>;
}
