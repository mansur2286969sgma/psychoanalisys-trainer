import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isForeignOrigin, requireAuth, requireTeacher } from "@/lib/authGuard";
import { DAILY_LIMIT, canSuggest, parseSuggestion } from "@/lib/suggestions";

// Пользователь отправляет предложение или сообщение об ошибке.
export async function POST(request: Request) {
  if (isForeignOrigin(request)) return NextResponse.json({ error: "Недопустимый источник запроса" }, { status: 403 });
  const session = await requireAuth();
  if (!session) return NextResponse.json({ error: "Войдите в аккаунт" }, { status: 401 });
  const email = session.user.email;
  if (!email || !canSuggest(email)) {
    return NextResponse.json({ error: "Предложения принимаются от аккаунтов с почтой. Зарегистрируйтесь, чтобы отправить сообщение." }, { status: 403 });
  }
  const parsed = parseSuggestion(await request.json().catch(() => null));
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const recent = await prisma.suggestion.count({
    where: { userId: session.user.id, createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
  });
  if (recent >= DAILY_LIMIT) return NextResponse.json({ error: "Не больше 10 сообщений в сутки. Спасибо за активность!" }, { status: 429 });
  const created = await prisma.suggestion.create({ data: { ...parsed, userId: session.user.id, email } });
  return NextResponse.json({ id: created.id }, { status: 201 });
}

// Преподаватель или администратор читает предложения.
export async function GET() {
  if (!(await requireTeacher())) return NextResponse.json({ error: "Доступ только для преподавателя" }, { status: 403 });
  const items = await prisma.suggestion.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  return NextResponse.json(items);
}

// Отметить предложение как учтённое или вернуть в новые.
export async function PATCH(request: Request) {
  if (isForeignOrigin(request)) return NextResponse.json({ error: "Недопустимый источник запроса" }, { status: 403 });
  if (!(await requireTeacher())) return NextResponse.json({ error: "Доступ только для преподавателя" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { id?: unknown; status?: unknown } | null;
  if (typeof body?.id !== "string" || (body.status !== "new" && body.status !== "done")) {
    return NextResponse.json({ error: "Некорректные данные" }, { status: 400 });
  }
  const updated = await prisma.suggestion.update({ where: { id: body.id }, data: { status: body.status } }).catch(() => null);
  return updated ? NextResponse.json(updated) : NextResponse.json({ error: "Не найдено" }, { status: 404 });
}
