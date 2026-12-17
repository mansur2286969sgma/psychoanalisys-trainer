"use client";
import { useLocale } from "@/lib/locale";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function RegisterPage() {
  const { t } = useLocale();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy,setBusy]=useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try{
    const res = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    if (!res.ok) {
      const data = await res.json();
      setError(t(data.error || "Ошибка регистрации"));
      return;
    }

    router.push("/login");
    }catch{setError(t("Ошибка регистрации"));}finally{setBusy(false);}
  };

  return (
    <div className="auth-card">
      <h1>{t("Регистрация студента")}</h1>
      <p>{t("Регистрация доступна только студентам. Роль администратора назначается отдельно.")}</p>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <input
          type="email"
          aria-label="Email"
          maxLength={254}
          autoComplete="username"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="border rounded p-2"
          required
        />
        <input
          type="password"
          aria-label={t("Пароль")}
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          placeholder={t("Пароль")}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="border rounded p-2"
          required
        />
        <small>{t("Пароль — не менее 8 символов")}</small>
        {error && <p className="error-panel" role="alert">{error}</p>}
        <button type="submit" className="button-primary" disabled={busy}> {t("Зарегистрироваться")} </button>
      </form>
      <button type="button" className="button-secondary" disabled={busy} onClick={() => signIn("google", { callbackUrl: "/dashboard" })}>
        {t("Зарегистрироваться через Google")}
      </button>
      <div className="auth-links"><Link href="/login">{t("Вход студента")}</Link></div>
    </div>
  );
}
