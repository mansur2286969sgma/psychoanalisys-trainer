//! Сводная аналитика для преподавателя: согласие ИИ с преподавателем,
//! калибровка уверенности студентов и стиль вопросов пациенту.
use serde::Serialize;

use crate::models::Evaluation;

#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Agreement {
    /// Сколько ответов проверено преподавателем с баллом.
    pub reviewed: usize,
    /// Среднее абсолютное расхождение автоматического и итогового балла.
    pub mean_abs_diff: f64,
    /// Доля ответов, где расхождение не больше 10 баллов, %.
    pub within_10_pct: f64,
}

#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Analytics {
    pub answers: usize,
    pub students: usize,
    pub agreement: Agreement,
    /// Средняя разница «уверенность − итоговый балл»; положительная — переоценка.
    pub calibration_gap: Option<f64>,
    pub calibrated_answers: usize,
    /// Число вопросов пациенту по типам: open, empathic, closed, leading, rude.
    pub question_types: Vec<(String, i64)>,
}

fn round1(value: f64) -> f64 {
    (value * 10.0).round() / 10.0
}

pub fn summarize(
    evaluations: &[Evaluation],
    students: usize,
    question_types: Vec<(String, i64)>,
) -> Analytics {
    let reviewed: Vec<(i64, i64)> = evaluations
        .iter()
        .filter_map(|e| Some((e.score, e.teacher_review.as_ref()?.score?)))
        .collect();
    let diffs: Vec<f64> = reviewed.iter().map(|(a, t)| (a - t).abs() as f64).collect();
    let agreement = if diffs.is_empty() {
        Agreement::default()
    } else {
        Agreement {
            reviewed: diffs.len(),
            mean_abs_diff: round1(diffs.iter().sum::<f64>() / diffs.len() as f64),
            within_10_pct: round1(
                100.0 * diffs.iter().filter(|d| **d <= 10.0).count() as f64 / diffs.len() as f64,
            ),
        }
    };
    let gaps: Vec<f64> = evaluations
        .iter()
        .filter_map(|e| {
            let confidence = e.reasoning.as_ref()?.confidence? as i64;
            let score = e
                .teacher_review
                .as_ref()
                .and_then(|r| r.score)
                .unwrap_or(e.score);
            Some((confidence - score) as f64)
        })
        .collect();
    Analytics {
        answers: evaluations.len(),
        students,
        agreement,
        calibration_gap: (!gaps.is_empty())
            .then(|| round1(gaps.iter().sum::<f64>() / gaps.len() as f64)),
        calibrated_answers: gaps.len(),
        question_types,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn eval(score: i64, teacher: Option<i64>, confidence: Option<u8>) -> Evaluation {
        serde_json::from_value(serde_json::json!({
            "score": score,
            "feedback": "",
            "nextQuestion": "",
            "identifiedConcepts": [],
            "missedConcepts": [],
            "supportingEvidence": [],
            "teacherReview": teacher.map(|s| serde_json::json!({"comment": "", "score": s, "reviewedAt": ""})),
            "reasoning": confidence.map(|c| serde_json::json!({"conceptIds": [], "observationIndices": [], "alternative": "", "question": "", "confidence": c})),
        }))
        .unwrap()
    }

    #[test]
    fn agreement_and_calibration() {
        let data = [
            eval(80, Some(75), Some(90)),
            eval(60, Some(85), Some(50)),
            eval(40, None, Some(70)),
            eval(90, None, None),
        ];
        let result = summarize(&data, 3, vec![("open".into(), 4)]);
        assert_eq!(result.answers, 4);
        assert_eq!(result.agreement.reviewed, 2);
        assert_eq!(result.agreement.mean_abs_diff, 15.0);
        assert_eq!(result.agreement.within_10_pct, 50.0);
        // (90-75) + (50-85) + (70-40) = 15 - 35 + 30 = 10 → 10 / 3
        assert_eq!(result.calibration_gap, Some(3.3));
        assert_eq!(result.calibrated_answers, 3);
        let json = serde_json::to_value(&result).unwrap();
        assert_eq!(json["agreement"]["within10Pct"], 50.0);
        assert_eq!(json["questionTypes"][0], serde_json::json!(["open", 4]));
    }

    #[test]
    fn empty_data_gives_neutral_summary() {
        let result = summarize(&[], 0, vec![]);
        assert_eq!(result.agreement, Agreement::default());
        assert_eq!(result.calibration_gap, None);
    }
}
