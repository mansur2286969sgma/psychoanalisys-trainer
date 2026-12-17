"use client";
import { useLocale } from "@/lib/locale";

import { useActiveRole } from "@/app/providers";
import StudentProgress from "./StudentProgress";
import { Onboarding } from "@/components/Onboarding";

export default function DashboardPage() {
  const { t } = useLocale();
  const { role } = useActiveRole();
  return (
    <div className="content-page">
      <div className="page-heading">
        <p className="eyebrow">{t("МОЯ ПРАКТИКА")}</p>
        <h1>{t("Прогресс по концепциям")}</h1>
        <p>{t("Повторяющиеся попытки помогают увидеть, какие объяснения вы замечаете чаще.")}</p>
      </div>
      {role === "student" && <Onboarding />}
      {role === "student" ? <StudentProgress /> : <p className="inline-notice">{t("Личный прогресс доступен в аккаунте студента.")}</p>}
    </div>
  );
}
