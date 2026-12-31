use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Clone, Debug, Deserialize, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Concept {
    pub id: String,
    pub name: String,
    pub description: String,
    pub category: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaseInput {
    pub title: String,
    pub difficulty: String,
    #[serde(default)]
    pub patient_age: i64,
    #[serde(default)]
    pub patient_gender: String,
    #[serde(default)]
    pub patient_occupation: String,
    pub presenting_problem: String,
    pub background: String,
    pub hidden_conflict: String,
    #[serde(default)]
    pub patient_behavior_rules: Vec<String>,
    #[serde(default)]
    pub forbidden_revelations: Vec<String>,
    #[serde(default)]
    pub evidence: Vec<String>,
    #[serde(default)]
    pub possible_interpretations: Vec<String>,
    #[serde(default)]
    pub concept_ids: Vec<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaseDraftRequest {
    pub topic: String,
    pub concept: String,
    pub difficulty: String,
}

#[derive(Clone, Debug, Deserialize, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CaseUpdate {
    pub title: Option<String>,
    pub difficulty: Option<String>,
    pub patient_age: Option<i64>,
    pub patient_gender: Option<String>,
    pub patient_occupation: Option<String>,
    pub presenting_problem: Option<String>,
    pub background: Option<String>,
    pub hidden_conflict: Option<String>,
    pub patient_behavior_rules: Option<Vec<String>>,
    pub forbidden_revelations: Option<Vec<String>>,
    pub evidence: Option<Vec<String>>,
    pub possible_interpretations: Option<Vec<String>>,
    pub concept_ids: Option<Vec<String>>,
    pub is_published: Option<bool>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaseView {
    pub id: String,
    pub title: String,
    pub difficulty: String,
    pub patient_age: i64,
    pub patient_gender: String,
    pub patient_occupation: String,
    pub presenting_problem: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hidden_conflict: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub patient_behavior_rules: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub forbidden_revelations: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub evidence: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub possible_interpretations: Option<Vec<String>>,
    pub concepts: Vec<Concept>,
    pub source: String,
    pub is_published: bool,
    pub created_at: String,
}

#[derive(Clone, Debug, FromRow)]
pub struct CaseRow {
    pub id: String,
    pub title: String,
    pub difficulty: String,
    pub patient_age: i64,
    pub patient_gender: String,
    pub patient_occupation: String,
    pub presenting_problem: String,
    pub background: String,
    pub hidden_conflict: String,
    pub patient_behavior_rules: String,
    pub forbidden_revelations: String,
    pub evidence: String,
    pub possible_interpretations: String,
    pub source: String,
    pub is_published: bool,
    pub created_at: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Evaluation {
    #[serde(default = "default_assessment_mode")]
    pub assessment_mode: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub method: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rubric: Vec<RubricItem>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reasoning: Option<Reasoning>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub teacher_review: Option<TeacherReview>,
    pub identified_concepts: Vec<String>,
    pub missed_concepts: Vec<String>,
    pub supporting_evidence: Vec<String>,
    pub feedback: String,
    pub score: i64,
    pub next_question: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnswerRequest {
    pub hypothesis: String,
    #[serde(default = "default_assessment_mode")]
    pub assessment_mode: String,
    #[serde(default)]
    pub reasoning: Option<Reasoning>,
}

fn default_assessment_mode() -> String {
    "learning".into()
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reasoning {
    pub concept_ids: Vec<String>,
    pub observation_indices: Vec<usize>,
    /// Реплики пациента из диалога, отмеченные студентом как наблюдения.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub dialogue_quotes: Vec<String>,
    pub alternative: String,
    pub question: String,
    /// Уверенность студента в гипотезе, 0–100 (для калибровки).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub confidence: Option<u8>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RubricItem {
    pub id: String,
    pub points: i64,
    pub maximum: i64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TeacherReview {
    pub comment: String,
    pub score: Option<i64>,
    pub reviewed_at: String,
}

#[derive(Deserialize)]
pub struct ReviewRequest {
    pub comment: String,
    pub score: Option<i64>,
}

#[derive(Clone, Debug, Deserialize, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ChatTurn {
    pub role: String,
    pub content: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PatientChatRequest {
    pub message: String,
    #[serde(default)]
    pub history: Vec<ChatTurn>,
    #[serde(default)]
    pub question_type: Option<String>,
    /// Живая консультация: устная речь и трудные моменты.
    #[serde(default)]
    pub live: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PatientMessageView {
    pub id: String,
    pub role: String,
    pub content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub question_type: Option<String>,
    pub session_id: i64,
    pub created_at: String,
    /// Состояние пациента после этого вопроса студента (для разбора сессии).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trust: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resistance: Option<i32>,
}

#[derive(Clone, Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct StudentSnapshot {
    pub id: String,
    pub name: String,
    pub email: String,
    pub role: String,
    pub updated_at: String,
}

#[derive(Clone, Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct GeneratedCaseLog {
    pub id: String,
    pub title: String,
    pub difficulty: String,
    pub created_at: String,
    pub student_id: String,
    pub student_name: String,
    pub student_email: String,
}

#[derive(Clone, Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PatientChatLog {
    pub id: String,
    pub case_id: String,
    pub case_title: String,
    pub student_id: String,
    pub student_name: String,
    pub student_email: String,
    pub role: String,
    pub text: String,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct AnswerLog {
    pub id: String,
    pub case_id: String,
    pub case_title: String,
    pub student_id: String,
    pub student_name: String,
    pub student_email: String,
    pub hypothesis: String,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminActivity {
    pub students: Vec<StudentSnapshot>,
    pub generated_cases: Vec<GeneratedCaseLog>,
    pub patient_chats: Vec<PatientChatLog>,
    pub answers: Vec<AnswerLog>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PatientChatResponse {
    pub reply: String,
    pub state_label: String,
    pub point: TrajectoryPoint,
    /// Трудный момент в этом ответе: silence, tears, anger, doubt.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub moment: Option<&'static str>,
    pub revealed: usize,
    pub hidden_total: usize,
}

/// Состояние пациента после одного вопроса студента — для разбора сессии.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrajectoryPoint {
    pub question_type: String,
    pub trust: i32,
    pub resistance: i32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PatientChatHistoryResponse {
    pub messages: Vec<PatientMessageView>,
    pub state_label: String,
    pub trajectory: Vec<TrajectoryPoint>,
    pub revealed: usize,
    pub hidden_total: usize,
}

#[derive(Clone, Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PatientChatResetRequest {
    #[serde(default)]
    pub assessment_mode: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PatientChatResetResponse {
    pub state_label: String,
    pub session_id: i64,
}

#[derive(Clone, Debug, Deserialize, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct HintDraft {
    #[serde(default)]
    pub concepts: Vec<String>,
    #[serde(default)]
    pub quotes: Vec<String>,
    #[serde(default)]
    pub hypothesis: String,
    #[serde(default)]
    pub alternative: String,
    #[serde(default)]
    pub question: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HintRequest {
    pub step: i64,
    #[serde(default)]
    pub draft: HintDraft,
    #[serde(default)]
    pub assessment_mode: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HintResponse {
    pub question: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HintLogView {
    pub id: String,
    pub step: i64,
    pub question: String,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnswerView {
    pub id: String,
    pub case_id: String,
    pub hypothesis: String,
    pub evaluation: Evaluation,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryItem {
    pub id: String,
    pub case_id: String,
    pub case_title: String,
    pub hypothesis: String,
    pub evaluation: Evaluation,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ProgressItem {
    pub concept_id: String,
    pub concept_name: String,
    pub attempts: i64,
    pub average_score: f64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GeneratedCase {
    pub title: String,
    pub difficulty: String,
    pub patient_age: i64,
    pub patient_gender: String,
    pub patient_occupation: String,
    pub presenting_problem: String,
    pub background: String,
    pub hidden_conflict: String,
    pub patient_behavior_rules: Vec<String>,
    pub forbidden_revelations: Vec<String>,
    pub evidence: Vec<String>,
    pub possible_interpretations: Vec<String>,
}

impl GeneratedCase {
    pub fn into_input(self, concept_id: Option<String>) -> CaseInput {
        CaseInput {
            title: self.title,
            difficulty: self.difficulty,
            patient_age: self.patient_age,
            patient_gender: self.patient_gender,
            patient_occupation: self.patient_occupation,
            presenting_problem: self.presenting_problem,
            background: self.background,
            hidden_conflict: self.hidden_conflict,
            patient_behavior_rules: self.patient_behavior_rules,
            forbidden_revelations: self.forbidden_revelations,
            evidence: self.evidence,
            possible_interpretations: self.possible_interpretations,
            concept_ids: concept_id.into_iter().collect(),
        }
    }
}
