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
    /// Средний итоговый балл: оценка преподавателя важнее автоматической.
    pub mean_score: Option<f64>,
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
    let final_score = |e: &Evaluation| e.teacher_review.as_ref().and_then(|r| r.score).unwrap_or(e.score);
    let scores: i64 = evaluations.iter().map(final_score).sum();
    let gaps: Vec<f64> = evaluations
        .iter()
        .filter_map(|e| {
            let confidence = e.reasoning.as_ref()?.confidence? as i64;
            Some((confidence - final_score(e)) as f64)
        })
        .collect();
    Analytics {
        answers: evaluations.len(),
        students,
        mean_score: (!evaluations.is_empty())
            .then(|| round1(scores as f64 / evaluations.len() as f64)),
        agreement,
        calibration_gap: (!gaps.is_empty())
            .then(|| round1(gaps.iter().sum::<f64>() / gaps.len() as f64)),
        calibrated_answers: gaps.len(),
        question_types,
    }
}

/// Стабильный псевдоним студента для экспорта (FNV-1a): без имени и почты, но один студент — один код.
pub fn pseudonym(student_id: &str) -> String {
    let hash = student_id.bytes().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| {
        (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
    });
    format!("S-{:08x}", hash >> 32)
}

/// Типы вопросов пациенту в порядке столбцов экспорта.
pub const QUESTION_TYPES: [&str; 5] = ["open", "empathic", "closed", "leading", "rude"];

/// Одна строка обезличенного экспорта: только числа и коды, без текстов ответов.
pub fn export_row(
    student_id: &str,
    case_id: &str,
    created_at: &str,
    evaluation: &Evaluation,
    questions: &[i64; 5],
) -> String {
    let reasoning = evaluation.reasoning.as_ref();
    let opt = |v: Option<i64>| v.map(|n| n.to_string()).unwrap_or_default();
    let mut cells = vec![
        pseudonym(student_id),
        case_id.to_owned(),
        created_at.to_owned(),
        evaluation.assessment_mode.clone(),
        evaluation.method.clone().unwrap_or_default(),
        evaluation.score.to_string(),
        opt(evaluation.teacher_review.as_ref().and_then(|r| r.score)),
        opt(reasoning.and_then(|r| r.confidence).map(i64::from)),
        opt(reasoning.map(|r| r.concept_ids.len() as i64)),
        opt(reasoning.map(|r| r.observation_indices.len() as i64)),
        opt(reasoning.map(|r| r.dialogue_quotes.len() as i64)),
        questions.iter().sum::<i64>().to_string(),
    ];
    cells.extend(questions.iter().map(i64::to_string));
    cells.join(",")
}

pub const EXPORT_HEADER: &str = "student,case_id,created_at,mode,method,ai_score,teacher_score,confidence,concepts,case_quotes,dialogue_quotes,questions_total,q_open,q_empathic,q_closed,q_leading,q_rude";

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
    fn export_is_anonymous_and_stable() {
        let a = pseudonym("user-123");
        assert_eq!(a, pseudonym("user-123"));
        assert_ne!(a, pseudonym("user-124"));
        assert!(a.starts_with("S-") && a.len() == 10);
        let row = export_row("user-123", "case-1", "2026-12-20 10:00:00", &eval(80, Some(70), Some(90)), &[2, 1, 0, 1, 0]);
        assert_eq!(row, format!("{a},case-1,2026-12-20 10:00:00,learning,,80,70,90,0,0,0,4,2,1,0,1,0"));
        assert_eq!(row.split(',').count(), EXPORT_HEADER.split(',').count());
        assert!(!row.contains("user-123"));
    }

    #[test]
    fn empty_data_gives_neutral_summary() {
        let result = summarize(&[], 0, vec![]);
        assert_eq!(result.agreement, Agreement::default());
        assert_eq!(result.calibration_gap, None);
    }
}
