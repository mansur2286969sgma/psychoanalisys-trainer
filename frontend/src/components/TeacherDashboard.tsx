"use client";
import { useLocale } from "@/lib/locale";
import Feedback from "@/components/Feedback";
import ReviewEditor from "@/components/ReviewEditor";
import { AnalyticsPanel } from "@/components/AnalyticsPanel";
import { SuggestionsPanel } from "@/components/SuggestionsPanel";
import { SessionReview } from "@/components/SessionReview";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { api, type AdminActivity, type Answer, type CaseItem, type HintLogItem, type PatientMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/dates";
import { useActiveRole } from "@/app/providers";

export type DashboardView = "unreviewed" | "drafts" | "suggestions";

/** Кейсы и ответы студентов. `show` — с чем пришёл преподаватель с главной. */
export function TeacherDashboard({ show }: { show?: DashboardView }) {
  const { t, locale } = useLocale();
  const { role } = useActiveRole();
  const { data: session } = useSession();
  const isGoogleAdmin = session?.user.role === "admin" && session?.user.authProvider === "google";
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [answers, setAnswers] = useState<Record<string, Answer[]>>({});
  const [patientChats, setPatientChats] = useState<Record<string, PatientMessage[]>>({});
  const [answerHints, setAnswerHints] = useState<Record<string, HintLogItem[]>>({});
  const [loadingChatId, setLoadingChatId] = useState<string | null>(null);
  const [activity, setActivity] = useState<AdminActivity | null>(null);
  const [showActivity, setShowActivity] = useState(false);
  const [loadingActivity, setLoadingActivity] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "draft">(show === "drafts" ? "draft" : "all");
  const [onlyUnreviewed, setOnlyUnreviewed] = useState(show === "unreviewed");
  const [unreviewed, setUnreviewed] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ title: "", difficulty: "intermediate", presentingProblem: "", background: "", hiddenConflict: "" });
  const [savingEdit, setSavingEdit] = useState(false);
  const [error, setError] = useState("");

  const load = () => {
    api.getCases().then(setCases).catch((reason: Error) => setError(reason.message));
  };

  useEffect(() => {
    if (role !== "teacher") return;
    let cancelled = false;
    Promise.all([api.getCases(), api.getUnreviewed()])
      .then(async ([items, { counts, next }]) => {
        if (cancelled) return;
        setCases(items); setUnreviewed(counts);
        if (show !== "unreviewed") return;
        // Пришли проверять: раскрываем кейс с самым давним ответом и ещё несколько.
        const first = items.filter((item) => counts[item.id]).sort((a, b) => Number(b.id === next?.caseId) - Number(a.id === next?.caseId)).slice(0, 5);
        const loaded = await Promise.all(first.map(async (item) => [item.id, await api.getAnswers(item.id)] as const));
        if (!cancelled) setAnswers(Object.fromEntries(loaded));
      })
      .catch((reason: Error) => { if (!cancelled) setError(reason.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [role, show]);

  // Ссылка с главной ведёт к одному ответу: он появляется только после загрузки.
  const opened = Object.keys(answers).length > 0;
  useEffect(() => {
    if (opened && window.location.hash.startsWith("#answer-")) document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [opened]);

  const togglePublish = async (id: string) => {
    const item = cases.find((candidate) => candidate.id === id);
    if (!item) return;
    try {
      await api.updateCase(id, { isPublished: !item.isPublished });
      load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Не удалось изменить публикацию"));
    }
  };

  const toggleAnswers = async (id: string) => {
    if (id in answers) {
      setAnswers((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      return;
    }
    try {
      const loadedAnswers = await api.getAnswers(id);
      setAnswers((current) => ({ ...current, [id]: loadedAnswers }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Не удалось загрузить ответы"));
    }
  };

  const toggleActivity = async () => {
    if (showActivity) {
      setShowActivity(false);
      return;
    }
    setShowActivity(true);
    setLoadingActivity(true);
    try {
      setActivity(await api.getAdminActivity());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Не удалось загрузить журнал"));
    } finally {
      setLoadingActivity(false);
    }
  };

  const togglePatientChat = async (answerId: string) => {
    if (answerId in patientChats) {
      setPatientChats((current) => {
        const next = { ...current };
        delete next[answerId];
        return next;
      });
      setAnswerHints((current) => {
        const next = { ...current };
        delete next[answerId];
        return next;
      });
      return;
    }
    setLoadingChatId(answerId);
    try {
      const [messages, hints] = await Promise.all([
        api.getAnswerPatientChat(answerId),
        api.getAnswerHints(answerId),
      ]);
      setPatientChats((current) => ({ ...current, [answerId]: messages }));
      setAnswerHints((current) => ({ ...current, [answerId]: hints }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Не удалось загрузить диалог"));
    } finally {
      setLoadingChatId(null);
    }
  };

  const startEdit = (item: CaseItem) => {
    setEditingId(item.id);
    setEditForm({
      title: item.title,
      difficulty: item.difficulty,
      presentingProblem: item.presentingProblem,
      background: item.background ?? "",
      hiddenConflict: item.hiddenConflict ?? "",
    });
  };

  const saveEdit = async (event: React.FormEvent, id: string) => {
    event.preventDefault();
    setSavingEdit(true);
    setError("");
    try {
      await api.updateCase(id, {
        title: editForm.title.trim(),
        difficulty: editForm.difficulty,
        presentingProblem: editForm.presentingProblem.trim(),
        background: editForm.background.trim(),
        hiddenConflict: editForm.hiddenConflict.trim(),
      });
      setEditingId(null);
      load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Не удалось обновить кейс"));
    } finally {
      setSavingEdit(false);
    }
  };

  const removeCase = async (item: CaseItem) => {
    if (!window.confirm(`${t("Удалить кейс")} «${item.title}»?`)) return;
    setError("");
    try {
      await api.deleteCase(item.id);
      if (editingId === item.id) setEditingId(null);
      load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Не удалось удалить кейс"));
    }
  };

  const visibleCases = cases.filter((item) =>
    (statusFilter === "all" || (statusFilter === "published" ? item.isPublished : !item.isPublished && !item.isPersonal))
    && (!onlyUnreviewed || unreviewed[item.id] > 0 || item.id in answers)
  );

  return (
    <div className="content-page">
      {role === "teacher" ? <>
      <div className="teacher-heading">
        <div><p className="eyebrow">{t("ПРЕПОДАВАТЕЛЬСКАЯ")}</p><h1>{t("Кейсы и ответы")}</h1></div>
        <Link href="/teacher/cases/new" className="button-primary">{t("Новый кейс")}</Link>
      </div>

      <AnalyticsPanel />
      <SuggestionsPanel open={show === "suggestions"} />

      <div className="case-filters">
        <select aria-label={t("Статус публикации")} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | "published" | "draft")}>
          <option value="all">{t("Все статусы")}</option>
          <option value="published">{t("Опубликован")}</option>
          <option value="draft">{t("Черновик")}</option>
        </select>
        <label className="concept-choice">
          <input type="checkbox" checked={onlyUnreviewed} onChange={(e) => setOnlyUnreviewed(e.target.checked)} />
          <span>{t("Только непроверенные ответы")}</span>
        </label>
      </div>

      {error && <p role="alert" className="error-panel">{t(error)}</p>}

      <div className="teacher-list">
        {visibleCases.map((c) => {
          const caseAnswers = answers[c.id]?.filter((a) => !onlyUnreviewed || !a.evaluation.teacherReview);
          return (
          <article key={c.id} className="teacher-case">
            <div className="teacher-case-top">
              <div>
                <p className="teacher-case-title">{c.title}</p>
                <p className="teacher-case-meta">{t(c.difficulty)} · {c.isPersonal ? t("Личный кейс студента") : c.source === "ai" ? t("Сгенерированный кейс") : t("Преподаватель")} · {c.concepts.map((concept) => t(concept.name)).join(", ") || t("без концепций")}</p>
              </div>
              <div className="teacher-actions">
                <button
                  onClick={() => togglePublish(c.id)}
                  className={c.isPublished ? "published" : ""}
                >
                  {c.isPublished ? t("Опубликован") : t("Черновик")}
                </button>
                <button type="button" onClick={() => (editingId === c.id ? setEditingId(null) : startEdit(c))}>
                  {editingId === c.id ? t("Отмена") : t("Редактировать")}
                </button>
                <button onClick={() => toggleAnswers(c.id)}>
                  {c.id in answers ? t("Скрыть ответы") : t("Ответы")}{unreviewed[c.id] > 0 && ` · ${t("не проверено")}: ${unreviewed[c.id]}`}
                </button>
                <button type="button" onClick={() => removeCase(c)}>
                  {t("Удалить")}
                </button>
              </div>
            </div>
            {editingId === c.id && (
              <form onSubmit={(e) => saveEdit(e, c.id)} className="reasoning-form">
                <label>{t("Название")}<input required value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} /></label>
                <label>{t("Сложность")}
                  <select value={editForm.difficulty} onChange={(e) => setEditForm({ ...editForm, difficulty: e.target.value })}>
                    <option value="beginner">{t("Начальная")}</option>
                    <option value="intermediate">{t("Средняя")}</option>
                    <option value="advanced">{t("Продвинутая")}</option>
                  </select>
                </label>
                <label>{t("Публичное описание")}<textarea required value={editForm.presentingProblem} onChange={(e) => setEditForm({ ...editForm, presentingProblem: e.target.value })} /></label>
                <label>{t("История:")}<textarea value={editForm.background} onChange={(e) => setEditForm({ ...editForm, background: e.target.value })} /></label>
                <label>{t("Скрытый конфликт:")}<textarea value={editForm.hiddenConflict} onChange={(e) => setEditForm({ ...editForm, hiddenConflict: e.target.value })} /></label>
                <div className="practice-toolbar">
                  <button type="submit" className="button-primary" disabled={savingEdit}>{t(savingEdit ? "Сохраняем…" : "Сохранить изменения")}</button>
                  <button type="button" className="button-secondary" onClick={() => setEditingId(null)}>{t("Отмена")}</button>
                </div>
              </form>
            )}
            {caseAnswers?.map((answer) => (
              <div key={answer.id} id={`answer-${answer.id}`} className="teacher-answer">
                <p><strong>{t("Гипотеза:")}</strong> {answer.hypothesis}</p>
                <div className="teacher-actions">
                  <button type="button" onClick={() => togglePatientChat(answer.id)} disabled={loadingChatId === answer.id}>
                    {loadingChatId === answer.id ? t("Загрузка диалога…") : answer.id in patientChats ? t("Скрыть диалог") : t("Диалог с пациентом")}
                  </button>
                </div>
                {answer.id in patientChats && (
                  <>
                    {patientChats[answer.id].length === 0 ? (
                      <p className="inline-notice">{t("Диалог с пациентом не вёлся.")}</p>
                    ) : (
                      <div className="chat-transcript">
                        {patientChats[answer.id].map((msg) => (
                          <p className={`chat-line ${msg.role}`} key={msg.id}>
                            <strong>{msg.role === "student" ? t("Студент") : t("Пациент")}:</strong> {msg.content}
                          </p>
                        ))}
                      </div>
                    )}
                    <LastSessionReview messages={patientChats[answer.id]} />
                    <div className="hint-log-list">
                      <p><strong>{t("Подсказки студенту")}:</strong></p>
                      {(answerHints[answer.id] ?? []).length === 0 ? (
                        <p className="inline-notice">{t("Подсказки не запрашивались.")}</p>
                      ) : (
                        <ul>
                          {answerHints[answer.id].map((hint) => (
                            <li key={hint.id}>
                              <strong>{t("Шаг")} {hint.step}:</strong> {hint.question}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </>
                )}
                <Feedback evaluation={answer.evaluation}/>
                <ReviewEditor answer={answer} onSaved={evaluation=>{if(!answer.evaluation.teacherReview)setUnreviewed(current=>({...current,[c.id]:current[c.id]-1}));setAnswers(current=>({...current,[c.id]:current[c.id].map(item=>item.id===answer.id?{...item,evaluation}:item)}));}}/>
              </div>
            ))}
            {c.id in answers && caseAnswers?.length === 0 && (
              <p className="inline-notice">{t(onlyUnreviewed ? "Непроверенных ответов нет." : "Ответов пока нет.")}</p>
            )}
          </article>
          );
        })}
        {visibleCases.length === 0 && cases.length > 0 && <p className="inline-notice">{t(onlyUnreviewed ? "Непроверенных ответов нет." : "По этим фильтрам ничего не найдено")}</p>}
        {cases.length === 0 && !loading && !error && <div className="empty-state"><h2>{t("Кейсов пока нет")}</h2><p>{t("Создайте или сгенерируйте первый черновик.")}</p><Link className="button-primary" href="/teacher/cases/new">{t("Создать кейс")}</Link></div>}
      </div>
      {isGoogleAdmin && (
        <section className="expert-knowledge">
          <div className="teacher-heading">
            <h2>{t("Журнал активности")}</h2>
            <button type="button" className="button-secondary" onClick={toggleActivity} disabled={loadingActivity}>
              {loadingActivity ? t("Загрузка журнала…") : showActivity ? t("Скрыть журнал") : t("Показать журнал")}
            </button>
          </div>
          {showActivity && activity && (
            <div className="record-list">
              <details open>
                <summary>{t("Генерации ИИ-кейсов")} ({activity.generatedCases.length})</summary>
                {activity.generatedCases.map((item) => (
                  <div className="record-row" key={item.id}>
                    <div className="record-topline">
                      <strong>{item.title}</strong>
                      <span>{item.studentEmail || item.studentName || item.studentId} · {formatDateTime(item.createdAt, locale)}</span>
                    </div>
                  </div>
                ))}
              </details>
              <details>
                <summary>{t("Вопросы в чат с пациентом")} ({activity.patientChats.length})</summary>
                {activity.patientChats.map((msg) => (
                  <div className="record-row" key={msg.id}>
                    <div className="record-topline">
                      <strong>{msg.caseTitle || msg.caseId} ({msg.role})</strong>
                      <span>{msg.studentEmail || msg.studentName || msg.studentId} · {formatDateTime(msg.createdAt, locale)}</span>
                    </div>
                    <p className="record-hypothesis">{msg.text}</p>
                  </div>
                ))}
              </details>
              <details>
                <summary>{t("Отправленные гипотезы")} ({activity.answers.length})</summary>
                {activity.answers.map((ans) => (
                  <div className="record-row" key={ans.id}>
                    <div className="record-topline">
                      <strong>{ans.caseTitle || ans.caseId}</strong>
                      <span>{ans.studentEmail || ans.studentName || ans.studentId} · {formatDateTime(ans.createdAt, locale)}</span>
                    </div>
                    <p className="record-hypothesis">{ans.hypothesis}</p>
                  </div>
                ))}
              </details>
              <details>
                <summary>{t("Пользователи")} ({activity.students.length})</summary>
                {activity.students.map((st) => (
                  <div className="record-row" key={st.id}>
                    <div className="record-topline">
                      <strong>{st.name || st.id}</strong>
                      <span>{st.email || "—"} · {st.role} · {formatDateTime(st.updatedAt, locale)}</span>
                    </div>
                  </div>
                ))}
              </details>
            </div>
          )}
        </section>
      )}
      </> : <div className="empty-state"><h2>{t("Вход администратора")}</h2><p>{t("Панель управления доступна только администратору.")}</p></div>}
    </div>
  );
}

/** Разбор последней сессии студента: тот же график, что видит сам студент. */
function LastSessionReview({ messages }: { messages: PatientMessage[] }) {
  const last = messages.at(-1)?.sessionId;
  const asked = messages.filter(m => m.sessionId === last && m.role === "student" && m.trust !== undefined);
  return <SessionReview
    points={asked.map(m => ({ questionType: m.questionType ?? "closed", trust: m.trust ?? 0, resistance: m.resistance ?? 0 }))}
    questions={asked.map(m => m.content)}
  />;
}
