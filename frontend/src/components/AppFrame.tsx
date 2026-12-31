"use client";
import { useLocale } from "@/lib/locale";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {useSession,signOut} from "next-auth/react";
import { useActiveRole } from "@/app/providers";
import { localeNames } from "@/lib/locale";
import type { Locale } from "@/lib/expert";

const studentLinks = [
  { href: "/session", label: "Консультация" },
  { href: "/cases", label: "Каталог" },
  { href: "/cases/random", label: "Генератор кейсов" },
  { href: "/history", label: "Мои ответы" },
  { href: "/dashboard", label: "Прогресс" },
];

const teacherLinks = [
  { href: "/teacher/dashboard", label: "Кейсы и ответы" },
  { href: "/teacher/cases/new", label: "Создать кейс" },
];

const routeLabels: Record<string, string> = {
  "/expert": "Экспертная система",
  "/cases": "Каталог кейсов",
  "/cases/random": "Генератор кейсов",
  "/history": "Мои ответы",
  "/dashboard": "Прогресс",
  "/teacher/dashboard": "Кейсы и ответы студентов",
  "/teacher/cases/new": "Создание кейса",
  "/login": "Вход",
  "/register": "Регистрация",
  "/admin/login":"Вход администратора",
  "/feedback": "Предложить идею",
  "/freud": "Тексты Фрейда",
  "/session": "Первая консультация",
};

export default function AppFrame({ children }: { children: React.ReactNode }) {
  const { t, locale, setLocale } = useLocale();
  const pathname = usePathname();
  const { role, setViewRole, isAdmin } = useActiveRole();
  const router=useRouter();
  const {data:session,status}=useSession();
  const authenticated=!!session?.user.id;
  const [menuOpen, setMenuOpen] = useState(false);
  const links = [{ href: "/expert", label: "Экспертная система" }, { href: "/freud", label: "Тексты Фрейда" }, ...(role === "teacher" ? teacherLinks : studentLinks)];
  const currentLabel = routeLabels[pathname];

  return (
    <div className="app-frame">
      <header className="site-header">
        <div className="site-header-inner">
          <Link className="brand" href="/" aria-label={t("Психоаналитический тренажёр, главная")}>
            <span className="brand-mark" aria-hidden="true">{t("П")}</span>
            <span className="brand-copy"><strong>{t("Кабинет")}</strong><small>{t("учебный тренажёр")}</small></span>
          </Link>

          <nav className="primary-nav" aria-label={t("Основная навигация")}>
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={pathname === link.href ? "page" : undefined}
                className={pathname === link.href ? "nav-link is-active" : "nav-link"}
              >
                {t(link.label)}
              </Link>
            ))}
            {!authenticated&&<Link
              href="/login"
              aria-current={pathname === "/login" || pathname === "/register" ? "page" : undefined}
              className={pathname === "/login" || pathname === "/register" ? "nav-link auth-link is-active" : "nav-link auth-link"}
            > {t("Вход")} </Link>}
          </nav>

          <select className="language-select" aria-label={t("Язык")} value={locale} onChange={event => setLocale(event.target.value as Locale)}>
            {Object.entries(localeNames).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
          {authenticated&&<div className="account-control"><span>{t(role==="teacher"?"Администратор":"Студент")}</span><button type="button" className="button-secondary" onClick={()=>signOut({redirectTo:"/"})}>{t("Выйти")}</button></div>}
          {authenticated&&isAdmin&&<label className="view-role-control"><span>{t("Просмотр")}</span><select aria-label={t("Режим просмотра")} value={role} onChange={event=>{const next=event.target.value as "student"|"teacher";setViewRole(next);router.push(next==="student"?"/cases":"/teacher/dashboard");}}><option value="teacher">{t("Учитель")}</option><option value="student">{t("Студент")}</option></select></label>}
          {status==="unauthenticated"&&<Link className="admin-login-link" href="/admin/login">{t("Администратор")}</Link>}

          <button
            type="button"
            className="menu-toggle"
            aria-label={menuOpen ? t("Закрыть меню") : t("Открыть меню")}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span />
            <span />
            <span />
          </button>
        </div>
        {menuOpen && (
          <nav className="mobile-nav" aria-label={t("Мобильная навигация")}>
            {links.map((link) => (
              <Link key={link.href} href={link.href} onClick={() => setMenuOpen(false)}>
                {t(link.label)}
              </Link>
            ))}
            {!authenticated&&<Link href="/login" onClick={() => setMenuOpen(false)}>{t("Вход")}</Link>}
          </nav>
        )}
      </header>

      {currentLabel && (
        <div className="breadcrumb-wrap">
          <div className="breadcrumb"><Link href="/">{t("Главная")}</Link><span>/</span><span>{t(currentLabel)}</span></div>
        </div>
      )}

      <main className="page-main">{children}</main>
      <footer className="site-footer">
        <p>{t("Учебный тренажёр. Кейсы вымышлены и не заменяют клиническую практику.")}</p>
        <p><Link href={`/feedback?from=${encodeURIComponent(pathname)}`}>{t("Предложить идею или сообщить об ошибке")}</Link></p>
      </footer>
    </div>
  );
}
