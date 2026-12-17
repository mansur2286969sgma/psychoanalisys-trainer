"use client";
import { useLocale } from "@/lib/locale";
import Link from "next/link";

export default function NotFound() {
  const { t } = useLocale();
  return (
    <div className="empty-state not-found-state">
      <p className="eyebrow">{t("ОШИБКА 404")}</p>
      <h1>{t("Такого раздела нет")}</h1>
      <p>{t("Вернитесь в рабочее пространство и выберите нужный маршрут.")}</p>
      <Link className="button-primary" href="/">{t("На главную")}</Link>
    </div>
  );
}
