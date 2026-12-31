"use client";

import Link from "next/link";
import { useLocale } from "@/lib/locale";

/** Список разделов на главной: адрес, название, пояснение. */
export function HomeSections({ items }: { items: string[][] }) {
  const { t } = useLocale();
  return <>
    <h2 className="home-subtitle">{t("Все разделы")}</h2>
    <nav className="home-sections" aria-label={t("Разделы тренажёра")}>{items.map(([href, title, detail]) => <Link key={href} href={href}>
      <span><strong>{t(title)}</strong><span>{t(detail)}</span></span><span aria-hidden="true">→</span>
    </Link>)}</nav>
  </>;
}
