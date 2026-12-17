"use client";
import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import type { Locale } from "./expert";
import { translations } from "./translations";

export const localeNames = { ru: "Русский", en: "English", kk: "Қазақша" };
const LocaleContext = createContext<Locale>("ru");
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("aisana-locale", callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener("aisana-locale", callback); };
}
function snapshot(): Locale {
  try { const value = localStorage.getItem("aisana-locale"); return value === "en" || value === "kk" ? value : "ru"; } catch { return "ru"; }
}
export function setLocale(locale: Locale) {
  try { localStorage.setItem("aisana-locale", locale); } catch { /* Browser storage may be disabled. */ }
  document.cookie = `aisana-locale=${locale}; Path=/; SameSite=Lax; Max-Age=31536000`;
  window.dispatchEvent(new Event("aisana-locale"));
}
export function LocaleProvider({ children, initialLocale = "ru" }: { children: React.ReactNode; initialLocale?: Locale }) {
  const locale = useSyncExternalStore(subscribe, snapshot, () => initialLocale);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}
export function useLocale() {
  const locale = useContext(LocaleContext);
  const russianLabels: Record<string,string> = {beginner:"Начальная",intermediate:"Средняя",advanced:"Продвинутая"};
  const t = (key: string) => locale === "ru" ? russianLabels[key] ?? key : translations[key]?.[locale] ?? key;
  return { locale, t, setLocale };
}
