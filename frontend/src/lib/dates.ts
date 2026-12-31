/** SQLite хранит время в UTC без пометки («2026-12-31 20:00:00»): без неё браузер принял бы его за местное. */
export function parseDate(value: string): Date {
  return new Date(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value) ? `${value.replace(" ", "T")}Z` : value);
}
export const formatDate = (value: string, locale: string) => parseDate(value).toLocaleDateString(locale);
export const formatDateTime = (value: string, locale: string) => parseDate(value).toLocaleString(locale, { dateStyle: "short", timeStyle: "short" });
