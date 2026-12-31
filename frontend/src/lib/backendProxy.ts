import { isForeignOrigin, requireAuth } from "./authGuard";
import { resolveViewRole } from "./viewRole";

const ROOTS = new Set(["health", "concepts", "cases", "answers", "progress", "admin", "analytics", "freud", "live-sessions"]);
// Что может отправлять студент. Всё остальное меняют только преподаватель и администратор.
const STUDENT_POSTS = [
  /^cases\/practice$/,
  /^cases\/[^/]+\/(answers|hint|patient-chat)$/,
  /^cases\/[^/]+\/patient-chat\/reset$/,
  /^freud\/answer$/,
  /^live-sessions$/,
  /^live-sessions\/[^/]+\/(say|finish)$/,
];
// Ответ пишет ИИ, локальной модели нужны минуты.
const USES_AI = [
  /^cases\/(practice|generate)$/,
  /^cases\/[^/]+\/(answers|hint|patient-chat)$/,
  /^cases\/[^/]+\/patient-chat\/supervision$/,
  /^freud\/answer$/,
  /^live-sessions\/[^/]+\/say$/,
];
const matches = (rules: RegExp[], path: string) => rules.some(rule => rule.test(path));
const refuse = (error: string, status: number) => Response.json({ error }, { status });

export async function backendProxy(request: Request, segments: string[]) {
  const session = await requireAuth();
  if (!session) return refuse("Войдите в аккаунт", 401);
  if (!ROOTS.has(segments[0]) || segments.some(part => part === "." || part === ".." || /[/\\]/.test(part))) return refuse("Маршрут не найден", 404);
  if (isForeignOrigin(request)) return refuse("Недопустимый источник запроса", 403);

  const { user } = session;
  const path = segments.join("/");
  const reads = request.method === "GET" || request.method === "HEAD";
  const isStaff = user.role === "admin" || user.role === "teacher";
  if (!isStaff && !reads && !(request.method === "POST" && matches(STUDENT_POSTS, path))) return refuse("Доступ только для администратора", 403);

  const secret = process.env.BACKEND_SERVICE_TOKEN;
  if (!secret) return refuse("Сервер не настроен", 503);
  const viewRole = resolveViewRole(user.role, request.headers.get("x-view-role"));
  const language = request.headers.get("x-language");
  const headers = new Headers({
    Authorization: `Bearer ${secret}`,
    "X-Role": viewRole,
    "X-Super-Admin": String(user.role === "admin" && user.authProvider === "google"),
    // Преподаватель в режиме студента тренируется отдельно от своего основного профиля.
    "X-Student-Id": viewRole === "student" && isStaff ? `${user.id}:preview-student` : user.id,
    "X-Student-Name": encodeURIComponent(user.name ?? ""),
    "X-Student-Email": encodeURIComponent(user.email ?? ""),
    "X-Language": language === "en" || language === "kk" ? language : "ru",
  });
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("Content-Type", contentType);

  const root = (process.env.BACKEND_API_URL ?? "http://127.0.0.1:8081/api").replace(/\/$/, "");
  try {
    const result = await fetch(`${root}/${segments.map(encodeURIComponent).join("/")}${new URL(request.url).search}`, {
      method: request.method,
      headers,
      cache: "no-store",
      body: reads ? undefined : await request.text(),
      signal: AbortSignal.timeout(matches(USES_AI, path) ? 330_000 : 30_000),
    });
    // no-transform: сжатие задержало бы предложения живой консультации до конца ответа.
    return new Response(result.body, { status: result.status, headers: { "Content-Type": result.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store, no-transform" } });
  } catch (error) {
    console.error("[backend]", request.method, path, error);
    return refuse("Сервер не отвечает. Повторите через минуту.", 502);
  }
}
