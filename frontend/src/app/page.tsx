"use client";
import { useLocale } from "@/lib/locale";

import Link from "next/link";
import { StudentHome } from "@/components/StudentHome";
import { useActiveRole } from "./providers";

export default function Home() {
  const { t } = useLocale();
  const { role,status } = useActiveRole();
  if (status === "authenticated" && role === "student") return <StudentHome />;
  const roleSections = role === "teacher"
    ? [
        { number: "01", title: t("Кейсы и ответы"), detail: t("Публикация материалов и разбор гипотез студентов"), href: "/teacher/dashboard", tone: "green" },
        { number: "02", title: t("Создать кейс"), detail: t("Собрать вымышленную ситуацию или подготовить ИИ-черновик"), href: "/teacher/cases/new", tone: "coral" },
        { number: "03", title: t("Каталог"), detail: t("Посмотреть опубликованные учебные кейсы"), href: "/cases", tone: "blue" },
      ]
    : [
        { number: "01", title: t("Первая консультация"), detail: t("Разговор с пациентом голосом и на время"), href: "/session", tone: "green" },
        { number: "02", title: t("Каталог кейсов"), detail: t("Выбрать ситуацию и сформулировать гипотезу"), href: "/cases", tone: "green" },
        { number: "03", title: t("Генератор кейсов"), detail: t("Создать кейс по Фрейду"), href: "/cases/random", tone: "coral" },
        { number: "04", title: t("Мои ответы"), detail: t("Вернуться к отправленным гипотезам и обратной связи"), href: "/history", tone: "blue" },
        { number: "05", title: t("Прогресс"), detail: t("Сравнить попытки по психоаналитическим концепциям"), href: "/dashboard", tone: "gold" },
      ];

  const sections = [{ number: "00", title: t("Экспертная система"), detail: t("База знаний Фрейда и объяснимый разбор"), href: "/expert", tone: "gold" }, ...roleSections];
  return (
    <div className="hub-page">
      <section className="hub-intro">
        <div>
          <p className="eyebrow">{t("ПРАКТИКА · НАБЛЮДЕНИЕ · ГИПОТЕЗА")}</p>
          <h1>{t("Мышление начинается")}<br className="desktop-break" /> {t("с внимательного вопроса.")}</h1>
          <p className="intro-copy">{t("Тренируйтесь замечать связи, проверять интерпретации и оставаться любопытными к внутреннему опыту.")}</p>
        </div>
        <div className="hub-index" aria-label={t("Текущий режим")}>
          <span className="index-rule" />
          <span className="index-label">{t("РАБОЧЕЕ ПРОСТРАНСТВО")}</span>
          <strong>{status!=="authenticated"?t("Гость"):role==="teacher"?t("Администратор"):t("Студент")}</strong>
          <span className="index-note">{t(status==="authenticated"?"Учётная запись":"Войдите, чтобы начать")}</span>
        </div>
      </section>

      <section className="section-heading">
        <div><p className="eyebrow">{t("РАЗДЕЛЫ")}</p><h2>{t("Куда продолжить")}</h2></div>
      </section>

      <section className="hub-grid" aria-label={t("Разделы тренажёра")}>
        {sections.map((section) => (
          <Link className={`hub-card tone-${section.tone}`} href={section.href} key={section.href}>
            <span className="hub-card-number">{section.number}</span>
            <span className="hub-card-arrow" aria-hidden="true">↗</span>
            <span className="hub-card-body"><strong>{section.title}</strong><span>{section.detail}</span></span>
          </Link>
        ))}
      </section>

      <section className="hub-note">
        <span className="note-mark" aria-hidden="true">i</span>
        <p><strong>{t("Учебная рамка.")}</strong> {t("Разбирайте только вымышленные ситуации; гипотеза остаётся рабочим вопросом, а не диагнозом.")}</p>
      </section>
    </div>
  );
}
