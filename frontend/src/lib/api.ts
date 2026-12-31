const apiBaseUrl = "/api/backend";

export type Role = "teacher" | "student";

export type Concept = {
  id: string;
  name: string;
  description: string;
  category: string;
};

export type CaseInput = {
  generationMode?: "templates" | "external" | "local";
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
  background?: string;
  hiddenConflict?: string;
  createdAt: string;
};

export type Evaluation = {
  assessmentMode?: "learning" | "exam";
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
  agreement: { reviewed: number; meanAbsDiff: number; within10Pct: number };
  calibrationGap: number | null;
  calibratedAnswers: number;
  questionTypes: [string, number][];
};
export type LiveMoment = "silence" | "tears" | "anger" | "doubt";
export type LiveSessionItem = { id: string; caseId: string; caseTitle: string; anxietyBefore: number; anxietyAfter: number; durationSeconds: number; questions: number; startedAt: string };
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

async function request<T>(path: string, role: Role, init: RequestInit = {}, studentId?: string): Promise<T> {
  const headers = new Headers(init.headers);
  if (typeof window !== "undefined") {
    headers.set("X-Language", window.localStorage.getItem("aisana-locale") ?? "ru");
    const viewRole=window.localStorage.getItem("aisana-admin-view-role");
    if(viewRole==="student"||viewRole==="teacher")headers.set("X-View-Role",viewRole);
  }
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  // Role and student identity are derived from the session by the server, never from browser storage.
  void role; void studentId;
  const response = await fetch(`${apiBaseUrl}${path}`, { ...init, headers });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(payload?.error ?? `Ошибка API (${response.status})`, response.status);
  }
  return (await response.json()) as T;
}

async function requireCurrentBackend() {
  const health = await request<{ version?: string }>("/health", "student", { cache: "no-store" });
  if (health.version !== "trainer-1.3") throw new Error("Запущен устаревший backend. Перезапустите Rust API.");
}

export const api = {
  getLearning: (caseId: string, studentId?: string) => request<LearningMaterial>(`/cases/${caseId}/learning`, "student", {}, studentId),
  reviewAnswer: (answerId: string, comment: string, score: number | null) => request<Evaluation>(`/answers/${answerId}/review`, "teacher", { method: "PUT", body: JSON.stringify({comment,score}) }),
  getHealth: () => request<{ version?: string; generationMode?: "templates" | "external" | "local"; modelName?: string; capabilities?: string[] }>("/health", "teacher", { signal: AbortSignal.timeout(8000) }),
  getCases: (role: Role) => request<CaseItem[]>("/cases", role),
  getConcepts: (role: Role) => request<Concept[]>("/concepts", role, { signal: AbortSignal.timeout(8000) }),
  createCase: (data: CaseInput) => request<CaseItem>("/cases", "teacher", {
    method: "POST",
    body: JSON.stringify(data),
  }),
  updateCase: (id: string, data: Partial<CaseInput> & { isPublished?: boolean }) => request<CaseItem>(`/cases/${id}`, "teacher", {
    method: "PUT",
    body: JSON.stringify(data),
  }),
  deleteCase: (id: string) => request<{ deleted: boolean }>(`/cases/${id}`, "teacher", {
    method: "DELETE",
  }),
  generateCase: async (data: { topic: string; concept: string; difficulty: string }) => { await requireCurrentBackend(); return request<CaseInput>("/cases/generate", "teacher", {
    method: "POST",
    body: JSON.stringify(data),
  }); },
  generatePracticeCase: async (data: { topic: string; concept: string; difficulty: string }) => {
    const health = await api.getHealth();
    if (!health.capabilities?.includes("personal-cases")) throw new Error("Генератор ещё не подключён. Запустите local-ai/start.ps1.");
    return request<CaseItem>("/cases/practice", "student", {method:"POST",body:JSON.stringify(data)});
  },
  getRandomAiCase: () => request<CaseItem>("/cases/random-ai", "student"),
  submitAnswer: async (caseId: string, hypothesis: string, studentId?: string, reasoning?: Reasoning, assessmentMode: "learning" | "exam" = "learning") => { await requireCurrentBackend(); return request<Answer>(`/cases/${caseId}/answers`, "student", {
    method: "POST",
    body: JSON.stringify({ hypothesis, reasoning, assessmentMode }),
  }, studentId); },
  patientChat: (caseId: string, message: string, history: ChatTurn[] = [], live = false) => request<{ reply: string; stateLabel: PatientMood; point: TrajectoryPoint; moment?: LiveMoment; revealed: number; hiddenTotal: number }>(`/cases/${caseId}/patient-chat`, "student", {
    method: "POST", body: JSON.stringify({ message, history, live }),
  }),
  getPatientChatHistory: (caseId: string) => request<PatientChatHistory>(`/cases/${caseId}/patient-chat/history`, "student"),
  resetPatientChat: (caseId: string, assessmentMode: "learning" | "exam" = "learning") => request<{ stateLabel: PatientMood; sessionId: number }>(`/cases/${caseId}/patient-chat/reset`, "student", {
    method: "POST", body: JSON.stringify({ assessmentMode }),
  }),
  startLiveSession: (caseId: string, anxietyBefore: number) => request<{ id: string }>("/live-sessions", "student", {
    method: "POST", body: JSON.stringify({ caseId, anxietyBefore }),
  }),
  finishLiveSession: (id: string, anxietyAfter: number) => request<{ ok: boolean }>(`/live-sessions/${id}/finish`, "student", {
    method: "POST", body: JSON.stringify({ anxietyAfter }),
  }),
  getLiveSessions: () => request<LiveSessionItem[]>("/live-sessions", "student"),
  getAnalytics: () => request<Analytics>("/analytics", "teacher"),
  getSupervision: (caseId: string) => request<{ note: string }>(`/cases/${caseId}/patient-chat/supervision`, "student"),
  getAnswerPatientChat: (answerId: string) => request<PatientMessage[]>(`/answers/${answerId}/patient-chat`, "teacher"),
  requestHint: (caseId: string, step: number, draft: HintDraft, assessmentMode: "learning" | "exam" = "learning") => request<{ question: string }>(`/cases/${caseId}/hint`, "student", {
    method: "POST", body: JSON.stringify({ step, draft, assessmentMode }),
  }),
  getAnswerHints: (answerId: string) => request<HintLogItem[]>(`/answers/${answerId}/hints`, "teacher"),
  getAdminActivity: () => request<AdminActivity>("/admin/activity", "teacher"),
  getAnswers: (caseId: string) => request<Answer[]>(`/cases/${caseId}/answers`, "teacher"),
  getMyAnswers: (studentId?: string) => request<HistoryItem[]>("/answers/mine", "student", {}, studentId),
  getProgress: (studentId?: string) => request<ProgressItem[]>("/progress", "student", {}, studentId),
};
