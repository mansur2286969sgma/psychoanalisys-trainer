"use client";
import { useLocale } from "@/lib/locale";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type CaseInput, type Concept } from "@/lib/api";
import { useActiveRole } from "@/app/providers";

export default function NewCasePage() {
  const { t } = useLocale();
  const router = useRouter();
  const { role } = useActiveRole();
  const [concepts, setConcepts] = useState<Concept[]>([]);
  const [selectedConcepts, setSelectedConcepts] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [generationTopic, setGenerationTopic] = useState("");
  const [generationConcept, setGenerationConcept] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generationMode, setGenerationMode] = useState<string | null>(null);
  const [generated, setGenerated] = useState(false);

  const [form, setForm] = useState({
    title: "",
    difficulty: "beginner",
    patientAge: "",
    patientGender: "",
    patientOccupation: "",
    presentingProblem: "",
    background: "",
    hiddenConflict: "",
    patientBehaviorRules: "",
    forbiddenRevelations: "",
    evidence: "",
    possibleInterpretations: "",
  });

  useEffect(() => {
    api.getHealth().then(info => setGenerationMode(info.generationMode ?? "outdated")).catch(() => setGenerationMode("unavailable"));
    api.getConcepts("teacher").then((items) => {
      setConcepts(items);
      setGenerationConcept((current) => current || items[0]?.id || "");
    }).catch((reason: Error) => setError(reason.message));
  }, []);

  const handleChange = (field: string, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const toggleConcept = (id: string) => {
    setSelectedConcepts((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const generateDraft = async () => {
    const concept = concepts.find((item) => item.id === generationConcept);
    if (!concept || !generationTopic.trim()) {
      setError(t("Укажите тему и концепцию для генерации"));
      return;
    }
    setGenerating(true);
    setError("");
    try {
      const draft = await api.generateCase({ topic: generationTopic, concept: concept.id, difficulty: form.difficulty });
      setGenerationMode(draft.generationMode ?? "outdated");
      setGenerated(true);
      setForm({
        title: draft.title,
        difficulty: draft.difficulty,
        patientAge: String(draft.patientAge),
        patientGender: draft.patientGender,
        patientOccupation: draft.patientOccupation,
        presentingProblem: draft.presentingProblem,
        background: draft.background,
        hiddenConflict: draft.hiddenConflict,
        patientBehaviorRules: draft.patientBehaviorRules.join("\n"),
        forbiddenRevelations: draft.forbiddenRevelations.join("\n"),
        evidence: draft.evidence.join("\n"),
        possibleInterpretations: draft.possibleInterpretations.join("\n"),
      });
      setSelectedConcepts([generationConcept]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Не удалось сгенерировать черновик"));
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!selectedConcepts.length) {
      setError(t("Выберите хотя бы одну концепцию для оценивания"));
      return;
    }

    const toArray = (text: string) =>
      text.split("\n").map((s) => s.trim()).filter(Boolean);

    try {
      const payload: CaseInput = {
        ...form,
        patientAge: Number(form.patientAge) || 0,
        patientBehaviorRules: toArray(form.patientBehaviorRules),
        forbiddenRevelations: toArray(form.forbiddenRevelations),
        evidence: toArray(form.evidence),
        possibleInterpretations: toArray(form.possibleInterpretations),
        conceptIds: selectedConcepts,
      };
      await api.createCase(payload);
      router.push("/teacher/dashboard");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Ошибка создания кейса"));
      return;
    }
  };

  return (
    <div className="form-page">
      {role === "teacher" ? <>
      <div className="page-heading"><p className="eyebrow">{t("СОЗДАНИЕ МАТЕРИАЛА")}</p><h1>{t("Новый кейс")}</h1><p>{t("Кейс сохраняется как черновик; публикацию можно включить в списке материалов.")}</p></div>
      <form onSubmit={handleSubmit}>
        <section className="form-section">
          <h2>{t("Генератор кейсов")}</h2>
          <p className="inline-notice">{generationMode === "local" ? t("Локальная модель · кейсы по Фрейду на русском") : generationMode === "external" ? t("Генерация через подключённую модель") : generationMode === "templates" ? t("Шаблонная генерация без API-ключа. Тема задаёт заголовок; сюжет выбирается по концепции.") : generationMode === "outdated" ? t("Запущен устаревший backend. Перезапустите Rust API.") : generationMode === "unavailable" ? t("Backend недоступен. Запустите Rust API.") : t("Проверяем режим генерации…")}</p>
          <div className="generation-row">
            <input
              value={generationTopic}
              onChange={(event) => setGenerationTopic(event.target.value)}
              placeholder={t("Тема кейса")}
            />
            <select aria-label={t("Концепция для генерации")} value={generationConcept} onChange={(event) => setGenerationConcept(event.target.value)}>
              {concepts.map((concept) => <option key={concept.id} value={concept.id}>{t(concept.name)}</option>)}
            </select>
            <button type="button" onClick={generateDraft} disabled={generating || !generationTopic.trim() || !generationConcept} className="button-secondary">
              {generating ? t("Модель пишет кейс…") : t("Сгенерировать")}
            </button>
          </div>
          {generated && <p role="status">{t("Черновик заполнен. Проверьте поля и нажмите «Создать кейс», затем опубликуйте его в списке.")}</p>}
        </section>
        <label>{t("Название кейса")} <input placeholder={t("Например, «Решение, которое откладывают»")} value={form.title} onChange={(e) => handleChange("title", e.target.value)} required />
        </label>

        <label>{t("Сложность")} <select value={form.difficulty} onChange={(e) => handleChange("difficulty", e.target.value)}>
            <option value="beginner">{t("Начальная")}</option>
            <option value="intermediate">{t("Средняя")}</option>
            <option value="advanced">{t("Продвинутая")}</option>
          </select>
        </label>

        <div className="form-grid">
          <input
            placeholder={t("Возраст пациента")}
            type="number"
            value={form.patientAge}
            onChange={(e) => handleChange("patientAge", e.target.value)}
          />
          <input
            placeholder={t("Пол")}
            value={form.patientGender}
            onChange={(e) => handleChange("patientGender", e.target.value)}
          />
          <input
            placeholder={t("Профессия")}
            value={form.patientOccupation}
            onChange={(e) => handleChange("patientOccupation", e.target.value)}
          />
        </div>

        <section className="form-section">
          <h2>{t("Описание для студента")}</h2>
          <label>{t("Предъявляемая проблема")} <textarea placeholder={t("Текст, который будет виден студенту")} value={form.presentingProblem} onChange={(e) => handleChange("presentingProblem", e.target.value)} required />
          </label>
        </section>

        <section className="form-section">
          <h2>{t("Материал преподавателя")}</h2>
          <label>{t("Предыстория")} <textarea placeholder={t("Вымышленная история пациента")} value={form.background} onChange={(e) => handleChange("background", e.target.value)} required />
          </label>
          <label>{t("Скрытый конфликт")} <textarea placeholder={t("Рабочая формулировка внутреннего противоречия")} value={form.hiddenConflict} onChange={(e) => handleChange("hiddenConflict", e.target.value)} required />
          </label>
          <label>{t("Правила поведения ИИ-пациента, по одному на строку")} <textarea placeholder={t("Отвечать сдержанно…")} value={form.patientBehaviorRules} onChange={(e) => handleChange("patientBehaviorRules", e.target.value)} />
          </label>
          <label>{t("Что не раскрывать напрямую, по одному на строку")} <textarea value={form.forbiddenRevelations} onChange={(e) => handleChange("forbiddenRevelations", e.target.value)} />
          </label>
          <label>{t("Наблюдения и улики, по одному на строку")} <textarea value={form.evidence} onChange={(e) => handleChange("evidence", e.target.value)} />
          </label>
          <label>{t("Возможные интерпретации, по одной на строку")} <textarea value={form.possibleInterpretations} onChange={(e) => handleChange("possibleInterpretations", e.target.value)} />
          </label>
        </section>

        <section className="form-section">
          <h2>{t("Связанные концепции")}</h2>
          <div className="concept-picker">
            {concepts.map((c) => (
              <button
                type="button"
                key={c.id}
                onClick={() => toggleConcept(c.id)}
                aria-pressed={selectedConcepts.includes(c.id)}
              >
                {t(c.name)}
              </button>
            ))}
          </div>
        </section>

        {error && <p role="alert" className="error-panel">{t(error)}</p>}
        <button type="submit" className="button-primary"> {t("Создать кейс")} </button>
      </form>
      </> : <div className="empty-state"><h2>{t("Вход администратора")}</h2><p>{t("Панель управления доступна только администратору.")}</p></div>}
    </div>
  );
}
