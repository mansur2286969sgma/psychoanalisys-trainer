"use client";

import type { HistoryItem } from "@/lib/api";
import { finalScore } from "@/lib/calibration";
import { useLocale } from "@/lib/locale";

const W = 480, H = 140, PAD = 18;

/** Кривая роста: итоговый балл и уверенность по попыткам, от старых к новым. */
export function ProgressChart({ items }: { items: HistoryItem[] }) {
  const { t } = useLocale();
  if (items.length < 2) return null;
  const attempts = [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / (attempts.length - 1);
  const y = (v: number) => H - PAD - (v * (H - 2 * PAD)) / 100;
  const scores = attempts.map((item, i) => `${x(i)},${y(finalScore(item.evaluation))}`).join(" ");
  const confidence = attempts
    .map((item, i) => item.evaluation.reasoning?.confidence === undefined ? null : `${x(i)},${y(item.evaluation.reasoning.confidence)}`)
    .filter(Boolean)
    .join(" ");

  return <section className="progress-chart">
    <p className="eyebrow">{t("КРИВАЯ РОСТА")}</p>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Оценки по попыткам")}>
      {[0, 50, 100].map(v => <g key={v}>
        <line x1={PAD} x2={W - PAD} y1={y(v)} y2={y(v)} className="grid" />
        <text x={2} y={y(v) + 4}>{v}</text>
      </g>)}
      <polyline className="score" points={scores} />
      {confidence && <polyline className="confidence" points={confidence} />}
      {attempts.map((item, i) => <circle key={item.id} cx={x(i)} cy={y(finalScore(item.evaluation))} r={3.5}>
        <title>{`${item.caseTitle}: ${finalScore(item.evaluation)}/100`}</title>
      </circle>)}
    </svg>
    <p className="session-legend"><span className="score">{t("Оценка")}</span>{confidence && <span className="confidence">{t("Уверенность")}</span>}</p>
  </section>;
}
