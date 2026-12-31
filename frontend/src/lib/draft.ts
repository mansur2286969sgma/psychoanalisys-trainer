// Черновик разбора хранится в браузере, отдельно для каждого пользователя и кейса.
import type { Reasoning } from "./api";

export type Draft = Reasoning & { hypothesis: string };
type Stored = { draft: Draft; savedAt: number; submitted: boolean };

export const DRAFT_STEPS = ["Концепции", "Цитаты", "Гипотеза", "Альтернатива", "Вопрос"];
export const emptyDraft = (): Draft => ({ hypothesis: "", conceptIds: [], observationIndices: [], alternative: "", question: "", dialogueQuotes: [] });
const storageKey = (userId: string, caseId: string) => `aisana-reasoning:${userId}:${caseId}`;

const isStrings = (value: unknown) => Array.isArray(value) && value.every(item => typeof item === "string");

export function parseDraft(raw: string | null): Stored | null {
  try {
    const { savedAt, submitted, ...draft } = JSON.parse(raw ?? "null");
    const valid = [draft.hypothesis, draft.alternative, draft.question].every(text => typeof text === "string")
      && isStrings(draft.conceptIds) && isStrings(draft.dialogueQuotes ?? [])
      && Array.isArray(draft.observationIndices) && draft.observationIndices.every(Number.isInteger);
    return valid ? { draft, savedAt: Number(savedAt) || 0, submitted: submitted === true } : null;
  } catch { return null; }
}

export function loadDraft(userId: string, caseId: string): Stored | null {
  try { return parseDraft(localStorage.getItem(storageKey(userId, caseId))); } catch { return null; }
}
/** false — хранилище браузера недоступно или переполнено. */
export function saveDraft(userId: string, caseId: string, draft: Draft, submitted = false): boolean {
  try { localStorage.setItem(storageKey(userId, caseId), JSON.stringify({ ...draft, savedAt: Date.now(), submitted })); return true; } catch { return false; }
}
export function removeDraft(userId: string, caseId: string) {
  try { localStorage.removeItem(storageKey(userId, caseId)); } catch { /* Черновик необязателен. */ }
}

/** Первый незаполненный шаг разбора; длина списка — заполнено всё. */
export function draftStep(draft: Draft): number {
  const filled = [draft.conceptIds.length > 0, draft.observationIndices.length > 0 || Boolean(draft.dialogueQuotes?.length), ...[draft.hypothesis, draft.alternative, draft.question].map(text => text.trim() !== "")];
  const step = filled.indexOf(false);
  return step === -1 ? filled.length : step;
}
