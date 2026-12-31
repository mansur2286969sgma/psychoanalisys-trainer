import { readLines } from "./ndjson";

const apiBaseUrl = "/api/backend";

export type AssessmentMode = "learning" | "exam";
export type GenerationMode = "templates" | "external" | "local";
export type GenerationRequest = { topic: string; concept: string; difficulty: string };

export type Concept = {
  id: string;
  name: string;
  description: string;
  category: string;
};

export type CaseInput = {
  generationMode?: GenerationMode;
  title: string;
  difficulty: string;
  patientAge: number | string;
  patientGender: string;
  patientOccupation: string;
  presentingProblem: string;
  background: string;
  hiddenConflict: string;
  patientBehaviorRules: string[];
  forbiddenRevelations: string[];
  evidence: string[];
  possibleInterpretations: string[];
  conceptIds: string[];
};

export type CaseItem = {
  id: string;
  title: string;
  difficulty: string;
  patientAge: number;
  patientGender: string;
  patientOccupation: string;
  presentingProblem: string;
  concepts: Concept[];
  source: string;
  isPublished: boolean;
  /** Кейс, который студент сгенерировал для себя. */
  isPersonal: boolean;
  background?: string;
  hiddenConflict?: string;
  createdAt: string;
};

export type Evaluation = {
  assessmentMode?: AssessmentMode;
  method?: "terms-v1" | "structured-v1";
  rubric?: { id: string; points: number; maximum: number }[];
  reasoning?: Reasoning;
  teacherReview?: { comment: string; score: number | null; reviewedAt: string };
  identifiedConcepts: string[];
  missedConcepts: string[];
  supportingEvidence: string[];
  feedback: string;
  score: number;
  nextQuestion: string;
};

export type Answer = {
  id: string;
  caseId: string;
  hypothesis: string;
  evaluation: Evaluation;
  createdAt: string;
};

export type Reasoning = { conceptIds: string[]; observationIndices: number[]; alternative: string; question: string; confidence?: number; dialogueQuotes?: string[] };
export type ChatTurn = { role: "student" | "patient"; content: string };
export type PatientMood = "замкнут" | "настороже" | "открыт";
export type PatientMessage = ChatTurn & { id: string; questionType?: string; sessionId: number; createdAt: string; trust?: number; resistance?: number };
export type Analytics = {
  answers: number;
  students: number;
  meanScore: number | null;
  agreement: { reviewed: number; meanAbsDiff: number; within10Pct: number };
  calibrationGap: number | null;
  calibratedAnswers: number;
  questionTypes: [string, number][];
};
export type LiveMoment = "silence" | "tears" | "anger" | "doubt";
export type LiveSessionItem = { id: string; caseId: string; caseTitle: string; anxietyBefore: number; anxietyAfter: number; durationSeconds: number; questions: number; startedAt: string };
export type LiveEvent = { type: "start"; moment?: LiveMoment } | { type: "say"; text: string };
export type PatientReply = { reply: string; stateLabel: PatientMood; point: TrajectoryPoint; revealed: number; hiddenTotal: number };
export type TrajectoryPoint = { questionType: string; trust: number; resistance: number };
export type PatientChatHistory = { messages: PatientMessage[]; stateLabel: PatientMood; trajectory: TrajectoryPoint[]; revealed: number; hiddenTotal: number };
export type AdminActivity = {
  students: { id: string; name: string; email: string; role: string; updatedAt: string }[];
  generatedCases: { id: string; title: string; difficulty: string; createdAt: string; studentId: string; studentName: string; studentEmail: string }[];
  patientChats: { id: string; caseId: string; caseTitle: string; studentId: string; studentName: string; studentEmail: string; role: string; text: string; createdAt: string }[];
  answers: { id: string; caseId: string; caseTitle: string; studentId: string; studentName: string; studentEmail: string; hypothesis: string; createdAt: string }[];
};
export type LearningMaterial = {
  observations: string[]; exampleUnlocked: boolean;
  workedExample?: { background: string; conflict: string; evidence: string[]; interpretations: string[]; concepts: Concept[] };
};

export type HistoryItem = Answer & {
  caseTitle: string;
};

export type HintDraft = {
  concepts: string[];
  quotes: string[];
  hypothesis: string;
  alternative: string;
  question: string;
};
export type HintLogItem = { id: string; step: number; question: string; createdAt: string };

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type ProgressItem = {
  conceptId: string;
  conceptName: string;
  attempts: number;
  averageScore: number;
};

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("X-Language", window.localStorage.getItem("aisana-locale") ?? "ru");
  // Только просьба показать сайт глазами студента: права сервер берёт из сессии.
  const viewRole = window.localStorage.getItem("aisana-admin-view-role");
  if (viewRole === "student" || viewRole === "teacher") headers.set("X-View-Role", viewRole);
  if (init.body) headers.set("Content-Type", "application/json");
  const response = await fetch(`${apiBaseUrl}${path}`, { ...init, headers });
  if (response.ok) return response;
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  // Наши 404 всегда с пояснением; пустой ответ значит, что backend не знает этого запроса.
  const fallback = response.status === 404 ? "Запущен устаревший backend. Пересоберите его." : `Ошибка API (${response.status})`;
  throw new ApiError(payload?.error ?? fallback, response.status);
}

const get = async <T>(path: string, timeout?: number) =>
  (await send(path, timeout ? { signal: AbortSignal.timeout(timeout) } : {})).json() as Promise<T>;
const post = async <T>(path: string, body: unknown, method = "POST") =>
  (await send(path, { method, body: JSON.stringify(body) })).json() as Promise<T>;

/** Реплика в живой консультации: `onEvent` получает предложения пациента, пока ответ ещё пишется. */
async function sayLive(sessionId: string, message: string, onEvent: (event: LiveEvent) => void): Promise<PatientReply> {
  const response = await send(`/live-sessions/${sessionId}/say`, { method: "POST", body: JSON.stringify({ message }) });
  let result: PatientReply | null = null;
  for await (const event of readLines<LiveEvent | ({ type: "done" } & PatientReply) | { type: "error"; error: string }>(response)) {
    if (event.type === "error") throw new ApiError(event.error, 500);
    if (event.type === "done") result = event;
    else onEvent(event);
  }
  if (!result) throw new ApiError("Связь прервалась. Повторите реплику.", 502);
  return result;
}

export const api = {
  getHealth: () => get<{ version?: string; generationMode?: GenerationMode; modelName?: string }>("/health", 8000),
  getCases: () => get<CaseItem[]>("/cases"),
  getConcepts: () => get<Concept[]>("/concepts", 8000),
  createCase: (data: CaseInput) => post<CaseItem>("/cases", data),
  updateCase: (id: string, data: Partial<CaseInput> & { isPublished?: boolean }) => post<CaseItem>(`/cases/${id}`, data, "PUT"),
  deleteCase: async (id: string) => { await send(`/cases/${id}`, { method: "DELETE" }); },
  generateCase: (data: GenerationRequest) => post<CaseInput>("/cases/generate", data),
  generatePracticeCase: (data: GenerationRequest) => post<CaseItem>("/cases/practice", data),
  getLearning: (caseId: string) => get<LearningMaterial>(`/cases/${caseId}/learning`),
  submitAnswer: (caseId: string, hypothesis: string, reasoning: Reasoning, assessmentMode: AssessmentMode) => post<Answer>(`/cases/${caseId}/answers`, { hypothesis, reasoning, assessmentMode }),
  requestHint: (caseId: string, step: number, draft: HintDraft, assessmentMode: AssessmentMode) => post<{ question: string }>(`/cases/${caseId}/hint`, { step, draft, assessmentMode }),
  patientChat: (caseId: string, message: string) => post<PatientReply>(`/cases/${caseId}/patient-chat`, { message }),
  getPatientChatHistory: (caseId: string) => get<PatientChatHistory>(`/cases/${caseId}/patient-chat/history`),
  resetPatientChat: (caseId: string, assessmentMode: AssessmentMode) => post<{ stateLabel: PatientMood; sessionId: number }>(`/cases/${caseId}/patient-chat/reset`, { assessmentMode }),
  getSupervision: (caseId: string) => get<{ note: string }>(`/cases/${caseId}/patient-chat/supervision`),
  startLiveSession: (caseId: string, anxietyBefore: number) => post<{ id: string }>("/live-sessions", { caseId, anxietyBefore }),
  sayLive,
  finishLiveSession: (id: string, anxietyAfter: number) => post<{ ok: boolean }>(`/live-sessions/${id}/finish`, { anxietyAfter }),
  getLiveSessions: () => get<LiveSessionItem[]>("/live-sessions"),
  getMyAnswers: () => get<HistoryItem[]>("/answers/mine"),
  getProgress: () => get<ProgressItem[]>("/progress"),
  getAnswers: (caseId: string) => get<Answer[]>(`/cases/${caseId}/answers`),
  getUnreviewed: () => get<{ counts: Record<string, number>; next: HistoryItem | null }>("/answers/unreviewed"),
  reviewAnswer: (answerId: string, comment: string, score: number | null) => post<Evaluation>(`/answers/${answerId}/review`, { comment, score }, "PUT"),
  getAnswerPatientChat: (answerId: string) => get<PatientMessage[]>(`/answers/${answerId}/patient-chat`),
  getAnswerHints: (answerId: string) => get<HintLogItem[]>(`/answers/${answerId}/hints`),
  getAnalytics: () => get<Analytics>("/analytics"),
  exportAnalytics: async () => (await send("/analytics/export")).blob(),
  getAdminActivity: () => get<AdminActivity>("/admin/activity"),
};
