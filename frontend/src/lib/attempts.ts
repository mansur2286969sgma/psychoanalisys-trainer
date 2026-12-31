// Защита входа и регистрации от перебора. Счётчики в памяти: для одного сервера этого достаточно.
const seen = new Map<string, number[]>();

/** Записывает попытку и отвечает, сколько их было за окно вместе с этой. */
export function countAttempt(key: string, windowMs: number, now = Date.now()): number {
  if (seen.size > 1000) for (const [other, times] of seen) if (now - times[times.length - 1] > windowMs) seen.delete(other);
  const recent = recentAttempts(key, windowMs, now);
  recent.push(now);
  seen.set(key, recent);
  return recent.length;
}
export function recentAttempts(key: string, windowMs: number, now = Date.now()): number[] {
  return (seen.get(key) ?? []).filter(time => now - time < windowMs);
}

/** Адрес посетителя, который дописал наш reverse proxy (последний в списке: остальные мог подставить клиент). */
export function clientAddress(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";
}
