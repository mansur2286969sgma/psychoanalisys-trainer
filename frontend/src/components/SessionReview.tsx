"use client";

import type { TrajectoryPoint } from "@/lib/api";
import { useLocale } from "@/lib/locale";

const TYPE_LABEL: Record<string, string> = {
  open: "Открытый",
  empathic: "Эмпатичный",
  closed: "Закрытый",
  leading: "Наводящий",
  rude: "Грубый",
};
const RISKY = new Set(["leading", "rude"]);
const W = 320, H = 110, PAD = 14;

/** Разбор сессии: как доверие и сопротивление пациента менялись после каждого вопроса. */
export function SessionReview({ points, questions }: { points: TrajectoryPoint[]; questions: string[] }) {
  const { t } = useLocale();
  if (points.length === 0) return null;
  const start = { trust: 1, resistance: 2 };
  const series = [start, ...points];
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / Math.max(series.length - 1, 1);
  const y = (v: number) => H - PAD - (v * (H - 2 * PAD)) / 4;
  const line = (key: "trust" | "resistance") => series.map((p, i) => `${x(i)},${y(p[key])}`).join(" ");
  const risky = points.map((p, i) => ({ ...p, i })).filter(p => RISKY.has(p.questionType));
  const helpful = points.filter(p => p.questionType === "open" || p.questionType === "empathic").length;

  return <details className="session-review" open>
    <summary>{t("Разбор сессии")}</summary>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("График доверия и сопротивления")}>
      <polyline className="trust" points={line("trust")} />
      <polyline className="resistance" points={line("resistance")} />
      {points.map((p, i) => <circle key={i} cx={x(i + 1)} cy={y(p.trust)} r={4} className={`q-${p.questionType}`}>
        <title>{`${i + 1}. ${t(TYPE_LABEL[p.questionType] ?? p.questionType)}: ${questions[i] ?? ""}`}</title>
      </circle>)}
    </svg>
    <p className="session-legend"><span className="trust">{t("Доверие")}</span> <span className="resistance">{t("Сопротивление")}</span></p>
    <p>{t("Открытые и эмпатичные вопросы")}: {helpful} / {points.length}</p>
    {risky.length > 0 && <>
      <p>{t("Эти вопросы усилили сопротивление пациента:")}</p>
      <ul>{risky.slice(0, 3).map(p => <li key={p.i}>
        <strong>{t(TYPE_LABEL[p.questionType])}</strong>: «{questions[p.i] ?? "…"}»
      </li>)}</ul>
    </>}
  </details>;
}
