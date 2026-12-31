//! Режим «Первая консультация»: сессия на время, тревога студента до и после.
use super::*;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct StartRequest {
    case_id: String,
    anxiety_before: i64,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct FinishRequest {
    anxiety_after: i64,
}

#[derive(serde::Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub(super) struct LiveSessionView {
    id: String,
    case_id: String,
    case_title: String,
    anxiety_before: i64,
    anxiety_after: i64,
    duration_seconds: i64,
    questions: i64,
    started_at: String,
}

fn check_anxiety(value: i64) -> Result<(), AppError> {
    if (0..=10).contains(&value) {
        Ok(())
    } else {
        Err(AppError::BadRequest("Тревога указывается от 0 до 10".into()))
    }
}

/// Начинает новую сессию с пациентом: доверие и сопротивление возвращаются к исходным.
pub(super) async fn start(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<StartRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    require_role(&headers, "student")?;
    check_anxiety(request.anxiety_before)?;
    let row = load_case_row(&state.pool, &request.case_id).await?;
    if !can_read_case(&state.pool, &row, &headers).await? {
        return Err(AppError::NotFound);
    }
    let student = student_id(&headers);
    let session = new_patient_session(&state.pool, &request.case_id, &student).await?;
    let id = Uuid::new_v4().to_string();
    sqlx::query("INSERT INTO live_sessions (id, case_id, student_id, patient_session_id, anxiety_before) VALUES (?, ?, ?, ?, ?)")
        .bind(&id)
        .bind(&request.case_id)
        .bind(&student)
        .bind(session)
        .bind(request.anxiety_before)
        .execute(&state.pool)
        .await?;
    // Пока студент собирается с мыслями, модель уже читает кейс.
    let lang = language(&headers);
    let (provider, context) = (state.provider.clone(), patient_context(&row, lang));
    tokio::spawn(async move { crate::ai::warm_up_patient(provider.as_ref(), &context, lang).await });
    Ok(Json(serde_json::json!({ "id": id })))
}

pub(super) async fn finish(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(request): Json<FinishRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    require_role(&headers, "student")?;
    check_anxiety(request.anxiety_after)?;
    let updated = sqlx::query("UPDATE live_sessions SET anxiety_after=?, finished_at=CURRENT_TIMESTAMP WHERE id=? AND student_id=? AND finished_at IS NULL")
        .bind(request.anxiety_after)
        .bind(&id)
        .bind(student_id(&headers))
        .execute(&state.pool)
        .await?;
    if updated.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(Json(serde_json::json!({ "ok": true })))
}

/// Завершённые сессии студента, от старых к новым.
pub(super) async fn list(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<LiveSessionView>>, AppError> {
    require_role(&headers, "student")?;
    let items = sqlx::query_as::<_, LiveSessionView>(
        "SELECT l.id, l.case_id, c.title AS case_title, l.anxiety_before, l.anxiety_after,
                CAST(ROUND((julianday(l.finished_at) - julianday(l.started_at)) * 86400) AS INTEGER) AS duration_seconds,
                (SELECT COUNT(*) FROM patient_messages m WHERE m.case_id=l.case_id AND m.student_id=l.student_id
                   AND m.session_id=l.patient_session_id AND m.role='student') AS questions,
                l.started_at
         FROM live_sessions l JOIN cases c ON c.id=l.case_id
         WHERE l.student_id=? AND l.finished_at IS NOT NULL ORDER BY l.started_at, l.rowid",
    )
    .bind(student_id(&headers))
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(items))
}

/// Была ли сессия с пациентом живой консультацией (тогда в ней случались трудные моменты).
pub(super) async fn is_live(
    pool: &SqlitePool,
    case_id: &str,
    student: &str,
    session: i64,
) -> Result<bool, AppError> {
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM live_sessions WHERE case_id=? AND student_id=? AND patient_session_id=?")
        .bind(case_id)
        .bind(student)
        .bind(session)
        .fetch_one(pool)
        .await?;
    Ok(count > 0)
}
