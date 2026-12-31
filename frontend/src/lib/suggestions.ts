// Проверка предложений пользователей (общая для API и тестов).
export const SUGGESTION_KINDS = ["idea", "bug", "case"] as const;
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];
export const DAILY_LIMIT = 10;

export type Suggestion = { id: string; email: string; kind: string; message: string; page: string | null; status: string; createdAt: string };

export async function fetchSuggestions(): Promise<Suggestion[]> {
  const response = await fetch("/api/feedback");
  if (!response.ok) throw new Error(`Ошибка API (${response.status})`);
  return response.json();
}

export type SuggestionInput = { kind: SuggestionKind; message: string; page: string | null };

export function parseSuggestion(body: unknown): SuggestionInput | { error: string } {
  const value = (body ?? {}) as Record<string, unknown>;
  const kind = value.kind;
  const message = typeof value.message === "string" ? value.message.trim() : "";
  const page = typeof value.page === "string" && /^\/[\w\-/#?=&.%]{0,199}$/.test(value.page) ? value.page : null;
  if (!SUGGESTION_KINDS.includes(kind as SuggestionKind)) return { error: "Выберите тип сообщения" };
  if (message.length < 10 || message.length > 2000) return { error: "Сообщение должно быть от 10 до 2000 символов" };
  return { kind: kind as SuggestionKind, message, page };
}

/** Демо-аккаунты временные, поэтому предложения принимаются только от вошедших по почте. */
export function canSuggest(email: string | null | undefined): boolean {
  return Boolean(email) && !email!.endsWith("@demo.local");
}
