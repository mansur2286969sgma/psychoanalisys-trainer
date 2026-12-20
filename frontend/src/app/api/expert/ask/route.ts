import { NextResponse } from "next/server";
import { backendProxy } from "@/lib/backendProxy";
import { isForeignOrigin, requireAuth } from "@/lib/authGuard";
import { findPassages, openLibrary } from "@/lib/freudLibrary";

// Вопрос о трудах Фрейда: фрагменты ищутся здесь (библиотека лежит рядом с frontend),
// а ответ по ним пишет backend — с теми же проверками входа и лимитами ИИ, что и остальные запросы.
export async function POST(request: Request) {
  if (isForeignOrigin(request)) return NextResponse.json({ error: "Недопустимый источник запроса" }, { status: 403 });
  if (!(await requireAuth())) return NextResponse.json({ error: "Войдите в аккаунт" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { question?: unknown } | null;
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (question.length < 3 || question.length > 500) return NextResponse.json({ error: "Вопрос должен быть от 3 до 500 символов" }, { status: 400 });

  const db = openLibrary();
  if (!db) return NextResponse.json({ available: false, terms: [], passages: [], answer: null });
  let found;
  try { found = findPassages(db, question); } finally { db.close(); }
  if (found.passages.length === 0) return NextResponse.json({ available: true, ...found, answer: null });

  const headers = new Headers({ "Content-Type": "application/json" });
  const language = request.headers.get("x-language");
  if (language) headers.set("X-Language", language);
  const forwarded = new Request(new URL("/api/backend/freud/answer", request.url), {
    method: "POST",
    headers,
    body: JSON.stringify({ question, passages: found.passages }),
  });
  const result = await backendProxy(forwarded, ["freud", "answer"]);
  const payload = (await result.json().catch(() => null)) as { answer?: string | null; error?: string } | null;
  if (!result.ok) return NextResponse.json({ available: true, ...found, answer: null, error: payload?.error ?? "ИИ недоступен" }, { status: result.status === 429 ? 429 : 200 });
  return NextResponse.json({ available: true, ...found, answer: payload?.answer ?? null });
}
