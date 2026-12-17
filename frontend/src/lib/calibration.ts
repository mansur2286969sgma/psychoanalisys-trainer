// Калибровка: насколько уверенность студента в гипотезе совпадает с полученной оценкой.
export type Calibrated = { confidence: number; score: number };
export type CalibrationVerdict = "few" | "overconfident" | "underconfident" | "calibrated";
export type CalibrationSummary = { count: number; confidence: number; score: number; gap: number; verdict: CalibrationVerdict };

/** Порог в пунктах, после которого расхождение считаем систематическим. */
export const GAP_THRESHOLD = 15;

export function finalScore(evaluation: { score: number; teacherReview?: { score: number | null } }): number {
  return evaluation.teacherReview?.score ?? evaluation.score;
}

export function summarize(items: Calibrated[]): CalibrationSummary | null {
  if (items.length === 0) return null;
  const mean = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  const confidence = mean(items.map(i => i.confidence));
  const score = mean(items.map(i => i.score));
  const gap = confidence - score;
  const verdict: CalibrationVerdict = items.length < 3 ? "few"
    : gap > GAP_THRESHOLD ? "overconfident"
    : gap < -GAP_THRESHOLD ? "underconfident"
    : "calibrated";
  return { count: items.length, confidence, score, gap, verdict };
}
