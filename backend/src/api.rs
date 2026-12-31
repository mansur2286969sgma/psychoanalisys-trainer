use std::sync::Arc;

use axum::{
    Json, Router,
    extract::Request,
    extract::{Path, Query, State},
    http::HeaderMap,
    middleware::{self, Next},
    response::Response,
    routing::{get, post, put},
};
use serde::Deserialize;
use sqlx::{QueryBuilder, Sqlite, SqlitePool};
use uuid::Uuid;

use crate::{
    ai::{AiProvider, evaluate_answer, generate_case, socratic_hint},
    error::AppError,
    models::{
        AdminActivity, AnswerLog, AnswerRequest, AnswerView, CaseDraftRequest, CaseInput, CaseRow,
        CaseUpdate, CaseView, Concept, Evaluation, GeneratedCaseLog, HintDraft, HintLogView,
        HintRequest, HintResponse, HistoryItem, PatientChatHistoryResponse, PatientChatLog,
        PatientChatRequest, PatientChatResetRequest, PatientChatResetResponse, PatientChatResponse,
        PatientMessageView, ProgressItem, ReviewRequest, Reasoning, StudentSnapshot, TeacherReview,
        TrajectoryPoint,
    },
};

#[derive(Clone)]
struct AppState {
    pool: SqlitePool,
    provider: Arc<dyn AiProvider>,
    limiter: Arc<crate::rate_limit::RateLimiter>,
}

/// Защита ключа ИИ от перерасхода: не больше `limit` запросов за 10 минут на пользователя.
fn ai_budget(state: &AppState, headers: &HeaderMap, action: &str, limit: usize) -> Result<(), AppError> {
    let window = std::time::Duration::from_secs(600);
    let key = format!("{action}:{}", student_id(headers));
    // Демо-аккаунты создаются на каждый вход, поэтому у них ещё и общий бюджет на всех.
    let is_demo = headers
        .get("x-student-email")
        .and_then(|v| v.to_str().ok())
        .map(decode_percent_header)
        .is_some_and(|email| email.ends_with("@demo.local"));
    let demo_ok = !is_demo || state.limiter.allow(&format!("demo:{action}"), limit * 5, window);
    if demo_ok && state.limiter.allow(&key, limit, window) {
        Ok(())
    } else {
        Err(AppError::TooManyRequests(
            "Слишком много запросов к ИИ. Подождите несколько минут.".into(),
        ))
    }
}

mod live;
mod patient;

use patient::{load_patient_messages, transcript};

pub fn router(pool: SqlitePool, provider: Arc<dyn AiProvider>, service_token: String) -> Router {
    let state = AppState {
        pool: pool.clone(),
        provider,
        limiter: Arc::default(),
    };
    Router::new()
        .route("/api/health", get(health))
        .route("/api/concepts", get(list_concepts))
        .route("/api/cases", get(list_cases).post(create_case))
        .route("/api/cases/generate", post(generate_draft))
        .route("/api/cases/practice", post(generate_practice))
        .route("/api/cases/random-ai", get(random_ai_case))
        .route(
            "/api/cases/{id}",
            get(get_case).put(update_case).delete(delete_case),
        )
        .route(
            "/api/cases/{id}/answers",
            get(list_answers).post(submit_answer),
        )
        .route("/api/cases/{id}/patient-chat", post(patient::patient_chat))
        .route(
            "/api/cases/{id}/patient-chat/history",
            get(patient::patient_chat_history),
        )
        .route(
            "/api/cases/{id}/patient-chat/reset",
            post(patient::reset_patient_chat),
        )
        .route(
            "/api/cases/{id}/patient-chat/supervision",
            get(patient::supervision),
        )
        .route("/api/live-sessions", get(live::list).post(live::start))
        .route("/api/live-sessions/{id}/say", post(live::say))
        .route("/api/live-sessions/{id}/finish", post(live::finish))
        .route("/api/answers/mine", get(list_my_answers))
        .route("/api/answers/unreviewed", get(list_unreviewed))
        .route("/api/answers/{id}/patient-chat", get(patient::answer_patient_chat))
        .route("/api/answers/{id}/hints", get(answer_hints))
        .route("/api/cases/{id}/hint", post(request_hint))
        .route("/api/progress", get(get_progress))
        .route("/api/cases/{id}/learning", get(learning_material))
        .route("/api/answers/{id}/review", put(review_answer))
        .route("/api/admin/activity", get(admin_activity))
        .route("/api/analytics", get(teacher_analytics))
        .route("/api/analytics/export", get(analytics_export))
        .route("/api/freud/answer", post(freud_answer))
        .with_state(state)
        .layer(middleware::from_fn_with_state(
            pool,
            sync_student_snapshot,
        ))
        .layer(middleware::from_fn_with_state(
            Arc::new(service_token),
            service_auth,
        ))
}

fn decode_percent_header(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len()
            && let (Some(hi), Some(lo)) = (
                (bytes[i + 1] as char).to_digit(16),
                (bytes[i + 2] as char).to_digit(16),
            ) {
                out.push(((hi << 4) | lo) as u8);
                i += 3;
                continue;
            }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8(out).unwrap_or_else(|_| raw.to_owned())
}

async fn sync_student_snapshot(
    State(pool): State<SqlitePool>,
    request: Request,
    next: Next,
) -> Result<Response, AppError> {
    if let Some(id) = request
        .headers()
        .get("x-student-id")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|v| !v.is_empty())
    {
        let name = request
            .headers()
            .get("x-student-name")
            .and_then(|v| v.to_str().ok())
            .map(decode_percent_header)
            .unwrap_or_default();
        let email = request
            .headers()
            .get("x-student-email")
            .and_then(|v| v.to_str().ok())
            .map(decode_percent_header)
            .unwrap_or_default();
        let user_role = request
            .headers()
            .get("x-role")
            .and_then(|v| v.to_str().ok())
            .filter(|v| matches!(*v, "student" | "teacher" | "admin"))
            .unwrap_or("student");
        sqlx::query(
            "INSERT INTO students (id, name, email, role, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT(id) DO UPDATE SET name=excluded.name, email=excluded.email, role=excluded.role, updated_at=CURRENT_TIMESTAMP
             WHERE name<>excluded.name OR email<>excluded.email OR role<>excluded.role OR updated_at < datetime('now', '-5 minutes')",
        )
        .bind(id)
        .bind(name)
        .bind(email)
        .bind(user_role)
        .execute(&pool)
        .await?;
    }
    Ok(next.run(request).await)
}

async fn service_auth(
    State(secret): State<Arc<String>>,
    request: Request,
    next: Next,
) -> Result<Response, AppError> {
    use subtle::ConstantTimeEq;
    let provided = request
        .headers()
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .unwrap_or("");
    if secret.len() < 32 || !bool::from(provided.as_bytes().ct_eq(secret.as_bytes())) {
        return Err(AppError::Unauthorized);
    }
    Ok(next.run(request).await)
}

async fn health(State(state): State<AppState>) -> Json<serde_json::Value> {
    Json(
        serde_json::json!({ "status": "ok", "version": env!("CARGO_PKG_VERSION"), "generationMode": state.provider.mode(), "modelName": state.provider.model_name() }),
    )
}

const CASE_COLUMNS: &str = "id, title, difficulty, patient_age, patient_gender, patient_occupation, presenting_problem, background, hidden_conflict, patient_behavior_rules, forbidden_revelations, evidence, possible_interpretations, source, is_published, created_at, owner_student_id IS NOT NULL AS is_personal";

#[derive(Deserialize, Default)]
struct CaseFilters {
    concept: Option<String>,
    difficulty: Option<String>,
    source: Option<String>,
}

fn require_role(headers: &HeaderMap, required: &'static str) -> Result<(), AppError> {
    let role = headers.get("x-role").and_then(|value| value.to_str().ok());
    match role {
        Some("teacher" | "student") if role == Some(required) => Ok(()),
        Some("teacher" | "student") => Err(AppError::Forbidden(required)),
        _ => Err(AppError::Unauthorized),
    }
}

fn role(headers: &HeaderMap) -> Result<&'static str, AppError> {
    match headers.get("x-role").and_then(|value| value.to_str().ok()) {
        Some("teacher") => Ok("teacher"),
        Some("student") => Ok("student"),
        _ => Err(AppError::Unauthorized),
    }
}

fn student_id(headers: &HeaderMap) -> String {
    headers
        .get("x-student-id")
        .and_then(|value| value.to_str().ok())
        .filter(|value| !value.trim().is_empty())
        .unwrap_or("anonymous")
        .to_owned()
}

fn language(headers: &HeaderMap) -> &'static str {
    match headers
        .get("x-language")
        .and_then(|value| value.to_str().ok())
    {
        Some("en") => "en",
        Some("kk") => "kk",
        _ => "ru",
    }
}

async fn list_concepts(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<Concept>>, AppError> {
    role(&headers)?;
    let concepts = sqlx::query_as::<_, Concept>(
        "SELECT id, name, description, category FROM concepts ORDER BY name",
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(concepts))
}

async fn list_cases(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(filters): Query<CaseFilters>,
) -> Result<Json<Vec<CaseView>>, AppError> {
    let caller_role = role(&headers)?;
    let mut query = QueryBuilder::<Sqlite>::new(format!("SELECT {CASE_COLUMNS} FROM cases c WHERE 1=1"));
    if caller_role == "student" {
        query
            .push(" AND (c.is_published = 1 OR c.owner_student_id = ")
            .push_bind(student_id(&headers))
            .push(")");
    }
    if let Some(difficulty) = filters.difficulty {
        query.push(" AND c.difficulty = ").push_bind(difficulty);
    }
    if let Some(source) = filters.source {
        query.push(" AND c.source = ").push_bind(source);
    }
    if let Some(concept) = filters.concept {
        query.push(" AND EXISTS (SELECT 1 FROM case_concepts cc JOIN concepts co ON co.id = cc.concept_id WHERE cc.case_id = c.id AND (co.id = ")
            .push_bind(concept.clone()).push(" OR lower(co.name) = lower(").push_bind(concept).push(")))");
    }
    query.push(" ORDER BY c.created_at DESC");
    let rows = query
        .build_query_as::<CaseRow>()
        .fetch_all(&state.pool)
        .await?;
    let mut cases = Vec::with_capacity(rows.len());
    for row in rows {
        cases.push(case_view(&state.pool, row, caller_role == "teacher").await?);
    }
    Ok(Json(cases))
}

async fn create_case(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<CaseInput>,
) -> Result<Json<CaseView>, AppError> {
    require_role(&headers, "teacher")?;
    validate_case(&input)?;
    let id = insert_case(&state.pool, &input, "manual", false).await?;
    let row = load_case_row(&state.pool, &id).await?;
    Ok(Json(case_view(&state.pool, row, true).await?))
}

async fn get_case(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<CaseView>, AppError> {
    let caller_role = role(&headers)?;
    let row = load_case_row(&state.pool, &id).await?;
    if !can_read_case(&state.pool, &row, &headers).await? {
        return Err(AppError::NotFound);
    }
    Ok(Json(
        case_view(&state.pool, row, caller_role == "teacher").await?,
    ))
}

async fn update_case(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(update): Json<CaseUpdate>,
) -> Result<Json<CaseView>, AppError> {
    require_role(&headers, "teacher")?;
    let existing = load_case_row(&state.pool, &id).await?;
    // Legacy drafts may lack concept labels. They must still be unpublishable.
    let unpublish_only = update.is_published == Some(false)
        && serde_json::to_value(&update)?
            .as_object()
            .is_some_and(|fields| {
                fields
                    .iter()
                    .all(|(key, value)| key == "isPublished" || value.is_null())
            });
    if unpublish_only {
        sqlx::query("UPDATE cases SET is_published=0 WHERE id=?")
            .bind(&id)
            .execute(&state.pool)
            .await?;
        return Ok(Json(
            case_view(&state.pool, load_case_row(&state.pool, &id).await?, true).await?,
        ));
    }
    let existing_concepts = load_concepts(&state.pool, &id)
        .await?
        .into_iter()
        .map(|item| item.id)
        .collect::<Vec<_>>();
    let input = CaseInput {
        title: update.title.unwrap_or(existing.title),
        difficulty: update.difficulty.unwrap_or(existing.difficulty),
        patient_age: update.patient_age.unwrap_or(existing.patient_age),
        patient_gender: update.patient_gender.unwrap_or(existing.patient_gender),
        patient_occupation: update
            .patient_occupation
            .unwrap_or(existing.patient_occupation),
        presenting_problem: update
            .presenting_problem
            .unwrap_or(existing.presenting_problem),
        background: update.background.unwrap_or(existing.background),
        hidden_conflict: update.hidden_conflict.unwrap_or(existing.hidden_conflict),
        patient_behavior_rules: update
            .patient_behavior_rules
            .unwrap_or(serde_json::from_str(&existing.patient_behavior_rules)?),
        forbidden_revelations: update
            .forbidden_revelations
            .unwrap_or(serde_json::from_str(&existing.forbidden_revelations)?),
        evidence: update
            .evidence
            .unwrap_or(serde_json::from_str(&existing.evidence)?),
        possible_interpretations: update
            .possible_interpretations
            .unwrap_or(serde_json::from_str(&existing.possible_interpretations)?),
        concept_ids: update.concept_ids.unwrap_or(existing_concepts),
    };
    validate_case(&input)?;
    let mut tx = state.pool.begin().await?;
    sqlx::query("UPDATE cases SET title=?, difficulty=?, patient_age=?, patient_gender=?, patient_occupation=?, presenting_problem=?, background=?, hidden_conflict=?, patient_behavior_rules=?, forbidden_revelations=?, evidence=?, possible_interpretations=?, is_published=COALESCE(?, is_published) WHERE id=?")
        .bind(input.title).bind(input.difficulty).bind(input.patient_age).bind(input.patient_gender)
        .bind(input.patient_occupation).bind(input.presenting_problem).bind(input.background).bind(input.hidden_conflict)
        .bind(serde_json::to_string(&input.patient_behavior_rules)?).bind(serde_json::to_string(&input.forbidden_revelations)?)
        .bind(serde_json::to_string(&input.evidence)?).bind(serde_json::to_string(&input.possible_interpretations)?)
        .bind(update.is_published).bind(&id).execute(&mut *tx).await?;
    sqlx::query("DELETE FROM case_concepts WHERE case_id=?")
        .bind(&id)
        .execute(&mut *tx)
        .await?;
    for concept_id in input.concept_ids {
        sqlx::query("INSERT INTO case_concepts (case_id, concept_id) VALUES (?, ?)")
            .bind(&id)
            .bind(concept_id)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    let row = load_case_row(&state.pool, &id).await?;
    Ok(Json(case_view(&state.pool, row, true).await?))
}

async fn delete_case(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    require_role(&headers, "teacher")?;
    let result = sqlx::query("DELETE FROM cases WHERE id=?")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(Json(serde_json::json!({ "deleted": true })))
}

async fn generate_draft(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<CaseDraftRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    require_role(&headers, "teacher")?;
    let input = generate_input(&state, &headers, request).await?;
    let mut value = serde_json::to_value(input)?;
    value["generationMode"] = serde_json::json!(state.provider.mode());
    Ok(Json(value))
}

async fn generate_input(
    state: &AppState,
    headers: &HeaderMap,
    request: CaseDraftRequest,
) -> Result<CaseInput, AppError> {
    ai_budget(state, headers, "generate", 6)?;
    if request.topic.trim().is_empty() || request.topic.chars().count() > 300 {
        return Err(AppError::BadRequest(
            "Укажите тему длиной до 300 символов".into(),
        ));
    }
    if !["beginner", "intermediate", "advanced"].contains(&request.difficulty.as_str()) {
        return Err(AppError::BadRequest("Некорректная сложность".into()));
    }
    let concept = sqlx::query_as::<_, Concept>(
        "SELECT id, name, description, category FROM concepts WHERE id=? OR name=?",
    )
    .bind(&request.concept)
    .bind(&request.concept)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| AppError::BadRequest("Выберите концепцию из справочника".into()))?;
    let output_language = language(headers);
    let variation = Uuid::new_v4();
    let bytes = variation.as_bytes();
    let occupations = [
        "архитектор",
        "школьный учитель",
        "врач-ординатор",
        "скрипач оркестра",
        "бухгалтер",
        "редактор издательства",
        "шеф-повар",
        "переводчик",
        "адвокат",
        "реставратор",
        "фармацевт",
        "фотограф",
        "инженер-энергетик",
        "тренер по плаванию",
        "библиотекарь",
        "пилот гражданской авиации",
    ];
    let angles = [
        "конфликт с руководством",
        "повторяющийся ночной сон",
        "оговорка на важном выступлении",
        "откладывание семейного решения",
        "потеря значимой вещи",
        "напряжение в отношениях с родителем",
        "тревога после неожиданной похвалы",
        "внезапная усталость перед повышением",
    ];
    let recent_titles = sqlx::query_scalar::<_, String>(
        "SELECT title FROM cases ORDER BY created_at DESC LIMIT 10",
    )
    .fetch_all(&state.pool)
    .await
    .unwrap_or_default();
    let prompt = serde_json::json!({
        "topic": request.topic,
        "concept": concept.id,
        "conceptName": concept.name,
        "difficulty": request.difficulty,
        "language": output_language,
        "variation": variation.to_string(),
        "avoidTitles": recent_titles,
        "creativeSeed": {
            "suggestedOccupation": occupations[(bytes[0] as usize) % occupations.len()],
            "suggestedAngle": angles[(bytes[1] as usize) % angles.len()]
        }
    })
    .to_string();
    let generated = generate_case(state.provider.as_ref(), &prompt, output_language)
        .await
        .map_err(AppError::Generation)?;
    let input = generated.into_input(Some(concept.id));
    validate_case(&input)?;
    if input.difficulty != request.difficulty {
        return Err(AppError::Generation(anyhow::anyhow!(
            "Модель изменила сложность. Повторите генерацию."
        )));
    }
    Ok(input)
}

async fn generate_practice(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<CaseDraftRequest>,
) -> Result<Json<CaseView>, AppError> {
    let caller = role(&headers)?;
    let owner = student_id(&headers);
    if owner == "anonymous" {
        return Err(AppError::Unauthorized);
    }
    let input = generate_input(&state, &headers, request).await?;
    let id = insert_owned_case(&state.pool, &input, "ai", false, Some(&owner)).await?;
    let row = load_case_row(&state.pool, &id).await?;
    Ok(Json(
        case_view(&state.pool, row, caller == "teacher").await?,
    ))
}

async fn random_ai_case(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<CaseView>, AppError> {
    let caller_role = role(&headers)?;
    let row = sqlx::query_as::<_, CaseRow>(&format!("SELECT {CASE_COLUMNS} FROM cases WHERE source='ai' AND (is_published=1 OR owner_student_id=?) ORDER BY random() LIMIT 1"))
        .bind(student_id(&headers)).fetch_optional(&state.pool).await?.ok_or(AppError::NotFound)?;
    Ok(Json(
        case_view(&state.pool, row, caller_role == "teacher").await?,
    ))
}

async fn submit_answer(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(request): Json<AnswerRequest>,
) -> Result<Json<AnswerView>, AppError> {
    require_role(&headers, "student")?;
    let AnswerRequest { hypothesis, reasoning, assessment_mode, .. } = request;
    if hypothesis.trim().is_empty() {
        return Err(AppError::BadRequest("Гипотеза не должна быть пустой".into()));
    }
    if hypothesis.chars().count() > 10000 {
        return Err(AppError::BadRequest("Ответ слишком длинный".into()));
    }
    if !matches!(assessment_mode.as_str(), "learning" | "exam") {
        return Err(AppError::BadRequest("Неизвестный режим оценки".into()));
    }
    let row = load_case_row(&state.pool, &id).await?;
    if !can_read_case(&state.pool, &row, &headers).await? {
        return Err(AppError::NotFound);
    }
    let student = student_id(&headers);
    let lang = language(&headers);
    let concepts = load_concepts(&state.pool, &id).await?;
    let dialogue = load_patient_messages(&state.pool, &id, &student, None).await?;
    let said: Vec<&str> = dialogue
        .iter()
        .filter(|m| m.role == "patient")
        .map(|m| m.content.as_str())
        .collect();
    let observations = crate::learning::observations(&row.presenting_problem);
    let known_concepts =
        sqlx::query_as::<_, Concept>("SELECT id, name, description, category FROM concepts")
            .fetch_all(&state.pool)
            .await?;
    if let Some(reasoning) = &reasoning {
        crate::learning::validate_reasoning(reasoning, observations.len())?;
        if reasoning.concept_ids.iter().any(|id| !known_concepts.iter().any(|c| &c.id == id)) {
            return Err(AppError::BadRequest("Неизвестная концепция".into()));
        }
        if reasoning.dialogue_quotes.iter().any(|q| !said.contains(&q.as_str())) {
            return Err(AppError::BadRequest(
                "Цитата из диалога не найдена в ответах пациента".into(),
            ));
        }
    }
    ai_budget(&state, &headers, "answer", 20)?;

    let mut sources = vec![row.presenting_problem.as_str()];
    sources.extend(&said);
    let alternative = reasoning.as_ref().map_or("", |r| r.alternative.as_str());
    let unverified = crate::learning::unverified_quotes(&[&hypothesis, alternative], &sources);
    let mut evaluation = match reasoning {
        // Без ИИ структурированный разбор оценивается по правилам.
        Some(reasoning) if state.provider.mode() == "templates" => {
            crate::learning::assess(&hypothesis, reasoning, &concepts, &observations, lang)?
        }
        reasoning => {
            let mut prompt = format!(
                "Language: {lang}\nAssessment mode: {assessment_mode}\nОтветь на этом языке.\nПубличное описание: {}\nСкрытый конфликт: {}\nУчебные концепции: {}\n",
                row.presenting_problem,
                row.hidden_conflict,
                concepts.iter().map(|c| c.name.as_str()).collect::<Vec<_>>().join(", "),
            );
            if let Some(reasoning) = &reasoning {
                prompt += &reasoning_note(reasoning, &known_concepts, &observations);
            }
            prompt += &format!(
                "Диалог студента с пациентом:\n{}\nЦитаты студента, не найденные в кейсе и словах пациента: {}\nГипотеза студента: {hypothesis}",
                transcript(&dialogue),
                if unverified.is_empty() { "нет".to_owned() } else { unverified.join(" | ") },
            );
            let mut evaluation = evaluate_answer(state.provider.as_ref(), &prompt, lang)
                .await
                .map_err(AppError::Internal)?;
            if reasoning.is_some() {
                evaluation.method = Some("ai-semantic-v1".into());
                evaluation.reasoning = reasoning;
            }
            evaluation
        }
    };
    crate::learning::apply_quote_check(&mut evaluation, &unverified, lang);
    evaluation.assessment_mode = assessment_mode;
    Ok(Json(
        store_answer(&state.pool, &id, &student, hypothesis, evaluation).await?,
    ))
}

/// Выбор студента в пошаговом разборе — для промпта оценщика.
fn reasoning_note(reasoning: &Reasoning, known: &[Concept], observations: &[String]) -> String {
    let concepts = reasoning
        .concept_ids
        .iter()
        .filter_map(|id| known.iter().find(|c| &c.id == id))
        .map(|c| c.name.as_str())
        .collect::<Vec<_>>()
        .join(", ");
    let quotes = reasoning
        .observation_indices
        .iter()
        .map(|&i| observations[i].as_str())
        .chain(reasoning.dialogue_quotes.iter().map(String::as_str))
        .collect::<Vec<_>>();
    format!(
        "Выбранные студентом концепции: {}\nВыбранные наблюдения ({} из {}): {}\nАльтернативное объяснение: {}\nУточняющий вопрос: {}\n",
        if concepts.is_empty() { "не выбраны" } else { &concepts },
        quotes.len(),
        observations.len(),
        quotes.join(" | "),
        reasoning.alternative,
        reasoning.question,
    )
}

fn build_hint_prompt(lang: &str, row: &CaseRow, step: i64, draft: &HintDraft) -> String {
    format!(
        "Language: {}\nStep: {}\nПубличное описание кейса ({}, {} лет, {}): {}\nЧерновик студента:\n- Выбранные концепции: {}\n- Выбранные цитаты/наблюдения: {}\n- Гипотеза: {}\n- Альтернатива: {}\n- Уточняющий вопрос: {}",
        lang,
        step,
        row.title,
        row.patient_age,
        row.patient_occupation,
        row.presenting_problem,
        if draft.concepts.is_empty() {
            "нет".to_owned()
        } else {
            draft.concepts.join(", ")
        },
        if draft.quotes.is_empty() {
            "нет".to_owned()
        } else {
            draft.quotes.join(" | ")
        },
        if draft.hypothesis.trim().is_empty() {
            "пусто"
        } else {
            draft.hypothesis.trim()
        },
        if draft.alternative.trim().is_empty() {
            "пусто"
        } else {
            draft.alternative.trim()
        },
        if draft.question.trim().is_empty() {
            "пусто"
        } else {
            draft.question.trim()
        },
    )
}

async fn request_hint(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(request): Json<HintRequest>,
) -> Result<Json<HintResponse>, AppError> {
    require_role(&headers, "student")?;
    if request.assessment_mode.as_deref() == Some("exam") {
        return Err(AppError::Forbidden(
            "учебный режим (подсказки отключены в экзамене)",
        ));
    }
    if !(1..=5).contains(&request.step) {
        return Err(AppError::BadRequest("Шаг должен быть от 1 до 5".into()));
    }
    let row = load_case_row(&state.pool, &id).await?;
    if !can_read_case(&state.pool, &row, &headers).await? {
        return Err(AppError::NotFound);
    }
    let current_student = student_id(&headers);
    ai_budget(&state, &headers, "hint", 30)?;
    let issued_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM hint_log WHERE case_id=? AND student_id=?",
    )
    .bind(&id)
    .bind(&current_student)
    .fetch_one(&state.pool)
    .await?;
    if issued_count >= 10 {
        return Err(AppError::TooManyRequests(
            "Достигнут лимит: не более 10 подсказок на один кейс.".into(),
        ));
    }
    let lang = language(&headers);
    let prompt = build_hint_prompt(lang, &row, request.step, &request.draft);
    let question = socratic_hint(
        state.provider.as_ref(),
        &prompt,
        request.step,
        issued_count,
        lang,
    )
    .await;
    sqlx::query(
        "INSERT INTO hint_log (id, case_id, student_id, step, question) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(Uuid::new_v4().to_string())
    .bind(&id)
    .bind(&current_student)
    .bind(request.step)
    .bind(&question)
    .execute(&state.pool)
    .await?;
    Ok(Json(HintResponse { question }))
}

async fn answer_hints(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Vec<HintLogView>>, AppError> {
    require_role(&headers, "teacher")?;
    let (case_id, answer_student_id) =
        sqlx::query_as::<_, (String, String)>("SELECT case_id, student_id FROM answers WHERE id=?")
            .bind(id)
            .fetch_optional(&state.pool)
            .await?
            .ok_or(AppError::NotFound)?;
    let rows = sqlx::query_as::<_, (String, i64, String, String)>(
        "SELECT id, step, question, created_at FROM hint_log WHERE case_id=? AND student_id=? ORDER BY created_at ASC, rowid ASC",
    )
    .bind(&case_id)
    .bind(&answer_student_id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(
        rows.into_iter()
            .map(|(id, step, question, created_at)| HintLogView {
                id,
                step,
                question,
                created_at,
            })
            .collect(),
    ))
}

#[derive(serde::Deserialize)]
struct FreudPassage {
    title: String,
    year: i64,
    text: String,
}

#[derive(serde::Deserialize)]
struct FreudQuestion {
    question: String,
    passages: Vec<FreudPassage>,
}

/// Ответ по фрагментам корпуса Фрейда (поиск фрагментов делает frontend, где лежит библиотека).
/// Без ИИ возвращает `answer: null` — интерфейс тогда показывает только найденные фрагменты.
async fn freud_answer(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<FreudQuestion>,
) -> Result<Json<serde_json::Value>, AppError> {
    role(&headers)?;
    let question = request.question.trim();
    if question.chars().count() < 3
        || question.chars().count() > 1000
        || request.passages.is_empty()
        || request.passages.len() > 5
        || request.passages.iter().any(|p| p.text.chars().count() > 4000 || p.title.chars().count() > 300)
    {
        return Err(AppError::BadRequest("Некорректный вопрос".into()));
    }
    if state.provider.mode() == "templates" {
        return Ok(Json(serde_json::json!({ "answer": null })));
    }
    ai_budget(&state, &headers, "freud", 15)?;
    let fragments = request
        .passages
        .iter()
        .enumerate()
        .map(|(i, p)| format!("[{}] {} ({}):\n{}", i + 1, p.title, p.year, p.text.trim()))
        .collect::<Vec<_>>()
        .join("\n\n");
    let lang = language(&headers);
    let prompt = format!("Language: {lang}\nФрагменты:\n{fragments}\n\nВопрос студента: {question}");
    let answer = crate::ai::freud_answer(state.provider.as_ref(), &prompt, lang)
        .await
        .map_err(AppError::Internal)?;
    Ok(Json(serde_json::json!({ "answer": answer })))
}

/// Обезличенный CSV для исследования: псевдоним студента, оценки, уверенность, стиль вопросов.
async fn analytics_export(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<axum::response::Response, AppError> {
    require_role(&headers, "teacher")?;
    let answers = sqlx::query_as::<_, (String, String, String, String)>(
        "SELECT student_id, case_id, evaluation, created_at FROM answers ORDER BY created_at",
    )
    .fetch_all(&state.pool)
    .await?;
    let counts = sqlx::query_as::<_, (String, String, String, i64)>(
        "SELECT student_id, case_id, question_type, COUNT(*) FROM patient_messages WHERE role='student' AND question_type IS NOT NULL GROUP BY student_id, case_id, question_type",
    )
    .fetch_all(&state.pool)
    .await?;
    let mut questions: std::collections::HashMap<(String, String), [i64; 5]> =
        std::collections::HashMap::new();
    for (student, case_id, qtype, count) in counts {
        if let Some(i) = crate::analytics::QUESTION_TYPES.iter().position(|t| *t == qtype) {
            questions.entry((student, case_id)).or_default()[i] = count;
        }
    }
    let mut csv = String::from(crate::analytics::EXPORT_HEADER);
    for (student, case_id, raw, created_at) in answers {
        let Ok(evaluation) = serde_json::from_str::<Evaluation>(&raw) else {
            continue;
        };
        let q = questions
            .get(&(student.clone(), case_id.clone()))
            .copied()
            .unwrap_or_default();
        csv.push('\n');
        csv.push_str(&crate::analytics::export_row(
            &student,
            &case_id,
            &created_at,
            &evaluation,
            &q,
        ));
    }
    Ok(axum::response::IntoResponse::into_response((
        [
            (axum::http::header::CONTENT_TYPE, "text/csv; charset=utf-8"),
            (
                axum::http::header::CONTENT_DISPOSITION,
                "attachment; filename=\"trainer-research-export.csv\"",
            ),
        ],
        csv,
    )))
}

async fn teacher_analytics(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<crate::analytics::Analytics>, AppError> {
    require_role(&headers, "teacher")?;
    let rows: Vec<String> = sqlx::query_scalar("SELECT evaluation FROM answers")
        .fetch_all(&state.pool)
        .await?;
    let evaluations: Vec<Evaluation> = rows
        .iter()
        .filter_map(|raw| serde_json::from_str(raw).ok())
        .collect();
    let students: i64 = sqlx::query_scalar("SELECT COUNT(DISTINCT student_id) FROM answers")
        .fetch_one(&state.pool)
        .await?;
    let question_types = sqlx::query_as::<_, (String, i64)>(
        "SELECT question_type, COUNT(*) FROM patient_messages WHERE role='student' AND question_type IS NOT NULL GROUP BY question_type ORDER BY COUNT(*) DESC",
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(crate::analytics::summarize(
        &evaluations,
        students as usize,
        question_types,
    )))
}

async fn admin_activity(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<AdminActivity>, AppError> {
    require_role(&headers, "teacher")?;
    let is_super_admin = headers
        .get("x-super-admin")
        .and_then(|v| v.to_str().ok())
        == Some("true");
    if !is_super_admin {
        return Err(AppError::Forbidden("super-admin"));
    }
    let students = sqlx::query_as::<_, StudentSnapshot>(
        "SELECT id, name, email, role, updated_at FROM students ORDER BY updated_at DESC LIMIT 100",
    )
    .fetch_all(&state.pool)
    .await?;
    let generated_cases = sqlx::query_as::<_, GeneratedCaseLog>(
        "SELECT c.id, c.title, c.difficulty, c.created_at,
                COALESCE(c.owner_student_id, '') AS student_id,
                COALESCE(s.name, '') AS student_name,
                COALESCE(s.email, '') AS student_email
         FROM cases c
         LEFT JOIN students s ON s.id = c.owner_student_id
         WHERE c.source = 'ai'
         ORDER BY c.created_at DESC
         LIMIT 100",
    )
    .fetch_all(&state.pool)
    .await?;
    let patient_chats = sqlx::query_as::<_, PatientChatLog>(
        "SELECT m.id, m.case_id,
                COALESCE(c.title, '') AS case_title,
                m.student_id,
                COALESCE(s.name, '') AS student_name,
                COALESCE(s.email, '') AS student_email,
                m.role, m.text, m.created_at
         FROM patient_messages m
         LEFT JOIN cases c ON c.id = m.case_id
         LEFT JOIN students s ON s.id = m.student_id
         ORDER BY m.created_at DESC, m.rowid DESC
         LIMIT 100",
    )
    .fetch_all(&state.pool)
    .await?;
    let answers = sqlx::query_as::<_, AnswerLog>(
        "SELECT a.id, a.case_id,
                COALESCE(c.title, '') AS case_title,
                a.student_id,
                COALESCE(s.name, '') AS student_name,
                COALESCE(s.email, '') AS student_email,
                a.hypothesis, a.created_at
         FROM answers a
         LEFT JOIN cases c ON c.id = a.case_id
         LEFT JOIN students s ON s.id = a.student_id
         ORDER BY a.created_at DESC
         LIMIT 100",
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(AdminActivity {
        students,
        generated_cases,
        patient_chats,
        answers,
    }))
}

async fn list_answers(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Vec<AnswerView>>, AppError> {
    require_role(&headers, "teacher")?;
    load_case_row(&state.pool, &id).await?;
    let rows = sqlx::query_as::<_, (String, String, String, String, String)>("SELECT id, case_id, hypothesis, evaluation, created_at FROM answers WHERE case_id=? ORDER BY created_at DESC")
        .bind(id).fetch_all(&state.pool).await?;
    let answers = rows
        .into_iter()
        .map(|(id, case_id, hypothesis, evaluation, created_at)| {
            Ok(AnswerView {
                id,
                case_id,
                hypothesis,
                evaluation: serde_json::from_str(&evaluation)?,
                created_at,
            })
        })
        .collect::<Result<Vec<_>, serde_json::Error>>()?;
    Ok(Json(answers))
}

/// Что ждёт преподавателя: число непроверенных ответов по кейсам и самый давний из них.
async fn list_unreviewed(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<serde_json::Value>, AppError> {
    require_role(&headers, "teacher")?;
    let counts: std::collections::HashMap<String, i64> = sqlx::query_as::<_, (String, i64)>(
        "SELECT case_id, COUNT(*) FROM answers WHERE json_extract(evaluation, '$.teacherReview') IS NULL GROUP BY case_id",
    )
    .fetch_all(&state.pool)
    .await?
    .into_iter()
    .collect();
    let next = sqlx::query_as::<_, HistoryRow>(
        "SELECT a.id, a.case_id, c.title, a.hypothesis, a.evaluation, a.created_at FROM answers a JOIN cases c ON c.id=a.case_id WHERE json_extract(a.evaluation, '$.teacherReview') IS NULL ORDER BY a.created_at, a.rowid LIMIT 1",
    )
    .fetch_optional(&state.pool)
    .await?
    .map(history_item)
    .transpose()?;
    Ok(Json(serde_json::json!({ "counts": counts, "next": next })))
}

type HistoryRow = (String, String, String, String, String, String);

fn history_item(row: HistoryRow) -> Result<HistoryItem, AppError> {
    let (id, case_id, case_title, hypothesis, evaluation, created_at) = row;
    Ok(HistoryItem {
        id,
        case_id,
        case_title,
        hypothesis,
        evaluation: serde_json::from_str(&evaluation)?,
        created_at,
    })
}

async fn list_my_answers(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<HistoryItem>>, AppError> {
    require_role(&headers, "student")?;
    let rows = sqlx::query_as::<_, HistoryRow>(
        "SELECT a.id, a.case_id, c.title, a.hypothesis, a.evaluation, a.created_at FROM answers a JOIN cases c ON c.id=a.case_id WHERE a.student_id=? ORDER BY a.created_at DESC",
    )
    .bind(student_id(&headers))
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(rows.into_iter().map(history_item).collect::<Result<_, _>>()?))
}

async fn learning_material(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    let caller = role(&headers)?;
    let row = load_case_row(&state.pool, &id).await?;
    if !can_read_case(&state.pool, &row, &headers).await? {
        return Err(AppError::NotFound);
    }
    let attempted: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM answers WHERE case_id=? AND student_id=?")
            .bind(&id)
            .bind(student_id(&headers))
            .fetch_one(&state.pool)
            .await?;
    let mut value = serde_json::json!({"observations": crate::learning::observations(&row.presenting_problem), "exampleUnlocked": attempted > 0 || caller == "teacher"});
    if attempted > 0 || caller == "teacher" {
        value["workedExample"] = serde_json::json!({"background":row.background, "conflict":row.hidden_conflict,
            "evidence":serde_json::from_str::<Vec<String>>(&row.evidence)?,
            "interpretations":serde_json::from_str::<Vec<String>>(&row.possible_interpretations)?,
            "concepts":load_concepts(&state.pool,&id).await?});
    }
    Ok(Json(value))
}

async fn review_answer(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(input): Json<ReviewRequest>,
) -> Result<Json<Evaluation>, AppError> {
    require_role(&headers, "teacher")?;
    if input.comment.trim().is_empty()
        || input.comment.chars().count() > 10000
        || input.score.is_some_and(|score| !(0..=100).contains(&score))
    {
        return Err(AppError::BadRequest(
            "Добавьте комментарий и балл от 0 до 100 либо оставьте балл пустым".into(),
        ));
    }
    let stored: String = sqlx::query_scalar("SELECT evaluation FROM answers WHERE id=?")
        .bind(&id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;
    let mut evaluation: Evaluation = serde_json::from_str(&stored)?;
    let reviewed_at: String = sqlx::query_scalar("SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now')")
        .fetch_one(&state.pool)
        .await?;
    evaluation.teacher_review = Some(TeacherReview {
        comment: input.comment.trim().into(),
        score: input.score,
        reviewed_at,
    });
    sqlx::query("UPDATE answers SET evaluation=? WHERE id=?")
        .bind(serde_json::to_string(&evaluation)?)
        .bind(&id)
        .execute(&state.pool)
        .await?;
    Ok(Json(evaluation))
}

async fn get_progress(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<ProgressItem>>, AppError> {
    require_role(&headers, "student")?;
    let rows = sqlx::query_as::<_, ProgressItem>("SELECT co.id AS concept_id, co.name AS concept_name, COUNT(a.id) AS attempts, CAST(COALESCE(AVG(COALESCE(json_extract(a.evaluation, '$.teacherReview.score'), json_extract(a.evaluation, '$.score'))), 0) AS REAL) AS average_score FROM concepts co LEFT JOIN case_concepts cc ON cc.concept_id=co.id LEFT JOIN answers a ON a.case_id=cc.case_id AND a.student_id=? GROUP BY co.id, co.name ORDER BY co.name")
        .bind(student_id(&headers)).fetch_all(&state.pool).await?;
    Ok(Json(rows))
}

fn validate_case(input: &CaseInput) -> Result<(), AppError> {
    if input.concept_ids.is_empty() {
        return Err(AppError::BadRequest(
            "Выберите хотя бы одну концепцию для оценивания".into(),
        ));
    }
    if input.title.trim().is_empty()
        || input.presenting_problem.trim().is_empty()
        || input.background.trim().is_empty()
        || input.hidden_conflict.trim().is_empty()
    {
        return Err(AppError::BadRequest(
            "Заполните название, описание, историю и скрытый конфликт".into(),
        ));
    }
    if !["beginner", "intermediate", "advanced"].contains(&input.difficulty.as_str()) {
        return Err(AppError::BadRequest("Некорректная сложность кейса".into()));
    }
    Ok(())
}

async fn insert_case(
    pool: &SqlitePool,
    input: &CaseInput,
    source: &str,
    published: bool,
) -> Result<String, AppError> {
    insert_owned_case(pool, input, source, published, None).await
}

async fn insert_owned_case(
    pool: &SqlitePool,
    input: &CaseInput,
    source: &str,
    published: bool,
    owner: Option<&str>,
) -> Result<String, AppError> {
    let id = Uuid::new_v4().to_string();
    let mut tx = pool.begin().await?;
    sqlx::query("INSERT INTO cases (id, title, difficulty, patient_age, patient_gender, patient_occupation, presenting_problem, background, hidden_conflict, patient_behavior_rules, forbidden_revelations, evidence, possible_interpretations, source, is_published, owner_student_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(&id).bind(&input.title).bind(&input.difficulty).bind(input.patient_age).bind(&input.patient_gender)
        .bind(&input.patient_occupation).bind(&input.presenting_problem).bind(&input.background).bind(&input.hidden_conflict)
        .bind(serde_json::to_string(&input.patient_behavior_rules)?).bind(serde_json::to_string(&input.forbidden_revelations)?)
        .bind(serde_json::to_string(&input.evidence)?).bind(serde_json::to_string(&input.possible_interpretations)?)
        .bind(source).bind(published).bind(owner).execute(&mut *tx).await?;
    for concept_id in &input.concept_ids {
        sqlx::query("INSERT INTO case_concepts (case_id, concept_id) VALUES (?, ?)")
            .bind(&id)
            .bind(concept_id)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(id)
}

async fn store_answer(
    pool: &SqlitePool,
    case_id: &str,
    student_id: &str,
    hypothesis: String,
    evaluation: Evaluation,
) -> Result<AnswerView, AppError> {
    let id = Uuid::new_v4().to_string();
    let evaluation_json = serde_json::to_string(&evaluation)?;
    sqlx::query("INSERT INTO answers (id, case_id, student_id, hypothesis, evaluation) VALUES (?, ?, ?, ?, ?)")
        .bind(&id)
        .bind(case_id)
        .bind(student_id)
        .bind(&hypothesis)
        .bind(evaluation_json)
        .execute(pool)
        .await?;
    let created_at: String = sqlx::query_scalar("SELECT created_at FROM answers WHERE id=?")
        .bind(&id)
        .fetch_one(pool)
        .await?;
    Ok(AnswerView {
        id,
        case_id: case_id.into(),
        hypothesis,
        evaluation,
        created_at,
    })
}

async fn can_read_case(
    pool: &SqlitePool,
    row: &CaseRow,
    headers: &HeaderMap,
) -> Result<bool, AppError> {
    if role(headers)? == "teacher" || row.is_published {
        return Ok(true);
    }
    let owner: Option<String> = sqlx::query_scalar("SELECT owner_student_id FROM cases WHERE id=?")
        .bind(&row.id)
        .fetch_one(pool)
        .await?;
    Ok(owner.as_deref() == Some(student_id(headers).as_str()))
}

async fn load_case_row(pool: &SqlitePool, id: &str) -> Result<CaseRow, AppError> {
    sqlx::query_as::<_, CaseRow>(&format!("SELECT {CASE_COLUMNS} FROM cases WHERE id=?"))
        .bind(id).fetch_optional(pool).await?.ok_or(AppError::NotFound)
}

async fn load_concepts(pool: &SqlitePool, case_id: &str) -> Result<Vec<Concept>, AppError> {
    Ok(sqlx::query_as::<_, Concept>("SELECT co.id, co.name, co.description, co.category FROM concepts co JOIN case_concepts cc ON cc.concept_id=co.id WHERE cc.case_id=? ORDER BY co.name")
        .bind(case_id).fetch_all(pool).await?)
}

async fn case_view(
    pool: &SqlitePool,
    row: CaseRow,
    include_private: bool,
) -> Result<CaseView, AppError> {
    let concepts = load_concepts(pool, &row.id).await?;
    Ok(CaseView {
        id: row.id,
        title: row.title,
        difficulty: row.difficulty,
        patient_age: row.patient_age,
        patient_gender: row.patient_gender,
        patient_occupation: row.patient_occupation,
        presenting_problem: row.presenting_problem,
        background: include_private.then_some(row.background),
        hidden_conflict: include_private.then_some(row.hidden_conflict),
        patient_behavior_rules: if include_private {
            Some(serde_json::from_str(&row.patient_behavior_rules)?)
        } else {
            None
        },
        forbidden_revelations: if include_private {
            Some(serde_json::from_str(&row.forbidden_revelations)?)
        } else {
            None
        },
        evidence: if include_private {
            Some(serde_json::from_str(&row.evidence)?)
        } else {
            None
        },
        possible_interpretations: if include_private {
            Some(serde_json::from_str(&row.possible_interpretations)?)
        } else {
            None
        },
        concepts,
        source: row.source,
        is_published: row.is_published,
        is_personal: row.is_personal,
        created_at: row.created_at,
    })
}

#[cfg(test)]
mod tests;
