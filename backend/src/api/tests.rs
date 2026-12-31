use std::sync::Arc;

use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use sqlx::sqlite::SqlitePoolOptions;
use tower::ServiceExt;

use crate::{ai::MockProvider, db, models::CaseInput};

use super::router;

async fn test_app() -> axum::Router {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    db::migrate(&pool).await.unwrap();
    router(
        pool,
        Arc::new(MockProvider),
        "test-service-token-for-authentication-12345".into(),
    )
}

fn build_request(method: &str, uri: &str, role: &str, body: Body) -> Request<Body> {
    Request::builder()
        .method(method)
        .uri(uri)
        .header("x-role", role)
        .header(
            "authorization",
            "Bearer test-service-token-for-authentication-12345",
        )
        .header("content-type", "application/json")
        .body(body)
        .unwrap()
}

fn sample_case() -> CaseInput {
    CaseInput {
        title: "Сложное решение".into(),
        difficulty: "beginner".into(),
        patient_age: 31,
        patient_gender: "не указан".into(),
        patient_occupation: "редактор".into(),
        presenting_problem: "Тревога перед выбором".into(),
        background: "Вымышленная история".into(),
        hidden_conflict: "Автономия и близость".into(),
        patient_behavior_rules: vec![],
        forbidden_revelations: vec![],
        evidence: vec![],
        possible_interpretations: vec![],
        concept_ids: vec!["conflict".into()],
    }
}

#[tokio::test]
async fn personal_generation_is_private_and_unlocks_only_after_owner_attempt() {
    let app = test_app().await;
    let identity_request = |method: &str, path: &str, who: &str, body: Body| {
        let mut request = build_request(method, path, "student", body);
        request
            .headers_mut()
            .insert("x-student-id", who.parse().unwrap());
        request
    };
    let response = app.clone().oneshot(identity_request("POST", "/api/cases/practice", "owner", Body::from(
        serde_json::json!({"topic":"Отношения с руководителем","concept":"transference","difficulty":"intermediate"}).to_string()
    ))).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let generated: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    let id = generated["id"].as_str().unwrap();
    assert_eq!(generated["isPublished"], false);
    assert!(generated.get("hiddenConflict").is_none());
    for who in ["owner", "other"] {
        let response = app
            .clone()
            .oneshot(identity_request("GET", "/api/cases", who, Body::empty()))
            .await
            .unwrap();
        let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        let list: Vec<serde_json::Value> = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(list.len(), usize::from(who == "owner"));
    }
    for path in [
        format!("/api/cases/{id}"),
        format!("/api/cases/{id}/learning"),
    ] {
        let response = app
            .clone()
            .oneshot(identity_request("GET", &path, "other", Body::empty()))
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
    }
    let learning = format!("/api/cases/{id}/learning");
    let response = app
        .clone()
        .oneshot(identity_request("GET", &learning, "owner", Body::empty()))
        .await
        .unwrap();
    let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let material: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(material["exampleUnlocked"], false);
    assert!(material.get("workedExample").is_none());
    let payload = serde_json::json!({"hypothesis":"Возможен перенос ожиданий значимого взрослого на аналитика"}).to_string();
    let answers = format!("/api/cases/{id}/answers");
    let response = app
        .clone()
        .oneshot(identity_request(
            "POST",
            &answers,
            "other",
            Body::from(payload.clone()),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let response = app
        .clone()
        .oneshot(identity_request(
            "POST",
            &answers,
            "owner",
            Body::from(payload),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let response = app
        .oneshot(identity_request("GET", &learning, "owner", Body::empty()))
        .await
        .unwrap();
    let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    assert!(
        serde_json::from_slice::<serde_json::Value>(&bytes)
            .unwrap()
            .get("workedExample")
            .is_some()
    );
}

#[tokio::test]
async fn patient_chat_returns_public_answer_without_revealing_hidden_conflict() {
    let app = test_app().await;
    let response = app
        .clone()
        .oneshot(build_request(
            "POST",
            "/api/cases",
            "teacher",
            Body::from(serde_json::to_string(&sample_case()).unwrap()),
        ))
        .await
        .unwrap();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let case: serde_json::Value = serde_json::from_slice(&body).unwrap();
    let id = case["id"].as_str().unwrap();
    let response = app
        .clone()
        .oneshot(build_request(
            "PUT",
            &format!("/api/cases/{id}"),
            "teacher",
            Body::from("{\"isPublished\":true}"),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);

    let response = app
        .clone()
        .oneshot(build_request(
            "POST",
            &format!("/api/cases/{id}/patient-chat"),
            "student",
            Body::from(
                serde_json::json!({
                    "message": "Что вы чувствуете перед важным выбором?",
                    "history": []
                })
                .to_string(),
            ),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let reply: serde_json::Value = serde_json::from_slice(&body).unwrap();
    assert!(reply["reply"].as_str().unwrap().contains("тревог"));
    assert_eq!(reply["point"]["questionType"], "empathic");
    assert_eq!(reply["point"]["trust"], 2);
    assert_eq!(reply["revealed"], 0);
    let real = reply["reply"].as_str().unwrap();
    for (quote, status) in [(real, StatusCode::OK), ("Я этого не говорил", StatusCode::BAD_REQUEST)] {
        let payload = serde_json::json!({"hypothesis":"Возможен внутренний конфликт желаний","reasoning":{"conceptIds":[],"observationIndices":[],"dialogueQuotes":[quote],"alternative":"","question":""}});
        let response = app
            .clone()
            .oneshot(build_request(
                "POST",
                &format!("/api/cases/{id}/answers"),
                "student",
                Body::from(payload.to_string()),
            ))
            .await
            .unwrap();
        assert_eq!(response.status(), status);
    }
    assert!(
        !reply["reply"]
            .as_str()
            .unwrap()
            .contains("Автономия и близость")
    );

    let history_res = app
        .clone()
        .oneshot(build_request(
            "GET",
            &format!("/api/cases/{id}/patient-chat/history"),
            "student",
            Body::empty(),
        ))
        .await
        .unwrap();
    assert_eq!(history_res.status(), StatusCode::OK);
    let history_body = to_bytes(history_res.into_body(), usize::MAX).await.unwrap();
    let history_payload: serde_json::Value = serde_json::from_slice(&history_body).unwrap();
    let messages = history_payload["messages"].as_array().unwrap();
    assert_eq!(messages.len(), 2);
    assert_eq!(messages[0]["role"], "student");
    assert_eq!(messages[0]["content"], "Что вы чувствуете перед важным выбором?");
    assert_eq!(messages[0]["questionType"], "empathic");
    assert_eq!(messages[0]["sessionId"], 1);
    assert_eq!(messages[1]["role"], "patient");
    assert_eq!(history_payload["stateLabel"], "настороже");
    assert_eq!(messages[0]["trust"], 2);
    let note_res = app
        .clone()
        .oneshot(build_request(
            "GET",
            &format!("/api/cases/{id}/patient-chat/supervision"),
            "student",
            Body::empty(),
        ))
        .await
        .unwrap();
    assert_eq!(note_res.status(), StatusCode::OK);
    let note_body = to_bytes(note_res.into_body(), usize::MAX).await.unwrap();
    let note: serde_json::Value = serde_json::from_slice(&note_body).unwrap();
    assert!(note["note"].as_str().unwrap().starts_with("Открытых и эмпатичных вопросов: 1 из 1."));
    assert!(messages[1].get("trust").is_none());
    assert_eq!(history_payload["trajectory"], serde_json::json!([{"questionType":"empathic","trust":2,"resistance":2}]));

    let exam_reset_res = app
        .clone()
        .oneshot(build_request(
            "POST",
            &format!("/api/cases/{id}/patient-chat/reset"),
            "student",
            Body::from("{\"assessmentMode\":\"exam\"}"),
        ))
        .await
        .unwrap();
    assert_eq!(exam_reset_res.status(), StatusCode::BAD_REQUEST);

    let reset_res = app
        .clone()
        .oneshot(build_request(
            "POST",
            &format!("/api/cases/{id}/patient-chat/reset"),
            "student",
            Body::from("{\"assessmentMode\":\"learning\"}"),
        ))
        .await
        .unwrap();
    assert_eq!(reset_res.status(), StatusCode::OK);
    let reset_body = to_bytes(reset_res.into_body(), usize::MAX).await.unwrap();
    let reset_payload: serde_json::Value = serde_json::from_slice(&reset_body).unwrap();
    assert_eq!(reset_payload["sessionId"], 2);
    assert_eq!(reset_payload["stateLabel"], "настороже");

    let new_history_res = app
        .clone()
        .oneshot(build_request(
            "GET",
            &format!("/api/cases/{id}/patient-chat/history"),
            "student",
            Body::empty(),
        ))
        .await
        .unwrap();
    let new_history_body = to_bytes(new_history_res.into_body(), usize::MAX).await.unwrap();
    let new_history_payload: serde_json::Value = serde_json::from_slice(&new_history_body).unwrap();
    assert_eq!(new_history_payload["messages"].as_array().unwrap().len(), 0);

    let answer_res = app
        .clone()
        .oneshot(build_request(
            "POST",
            &format!("/api/cases/{id}/answers"),
            "student",
            Body::from("{\"hypothesis\":\"Возможен внутренний конфликт вокруг близости.\"}"),
        ))
        .await
        .unwrap();
    assert_eq!(answer_res.status(), StatusCode::OK);
    let answer_body = to_bytes(answer_res.into_body(), usize::MAX).await.unwrap();
    let answer: serde_json::Value = serde_json::from_slice(&answer_body).unwrap();
    let answer_id = answer["id"].as_str().unwrap();

    let forbidden_res = app
        .clone()
        .oneshot(build_request(
            "GET",
            &format!("/api/answers/{answer_id}/patient-chat"),
            "student",
            Body::empty(),
        ))
        .await
        .unwrap();
    assert_eq!(forbidden_res.status(), StatusCode::FORBIDDEN);

    let teacher_res = app
        .clone()
        .oneshot(build_request(
            "GET",
            &format!("/api/answers/{answer_id}/patient-chat"),
            "teacher",
            Body::empty(),
        ))
        .await
        .unwrap();
    assert_eq!(teacher_res.status(), StatusCode::OK);
    let teacher_body = to_bytes(teacher_res.into_body(), usize::MAX).await.unwrap();
    let teacher_messages: serde_json::Value = serde_json::from_slice(&teacher_body).unwrap();
    assert_eq!(teacher_messages.as_array().unwrap().len(), 2);

    let activity_denied = app
        .clone()
        .oneshot(build_request(
            "GET",
            "/api/admin/activity",
            "teacher",
            Body::empty(),
        ))
        .await
        .unwrap();
    assert_eq!(activity_denied.status(), StatusCode::FORBIDDEN);

    let mut super_req = build_request("GET", "/api/admin/activity", "teacher", Body::empty());
    super_req
        .headers_mut()
        .insert("x-student-id", "admin-google-1".parse().unwrap());
    super_req
        .headers_mut()
        .insert("x-super-admin", "true".parse().unwrap());
    super_req
        .headers_mut()
        .insert("x-student-name", "%D0%90%D0%B4%D0%BC%D0%B8%D0%BD".parse().unwrap());
    super_req
        .headers_mut()
        .insert("x-student-email", "admin%40gmail.com".parse().unwrap());
    let activity_ok = app.oneshot(super_req).await.unwrap();
    assert_eq!(activity_ok.status(), StatusCode::OK);
    let activity_body = to_bytes(activity_ok.into_body(), usize::MAX).await.unwrap();
    let activity: serde_json::Value = serde_json::from_slice(&activity_body).unwrap();
    assert!(activity["students"].as_array().unwrap().iter().any(|s| s["email"] == "admin@gmail.com" && s["name"] == "Админ"));
    assert_eq!(activity["patientChats"].as_array().unwrap().len(), 2);
    assert_eq!(activity["answers"].as_array().unwrap().len(), 2);
}

#[tokio::test]
async fn freud_answer_validates_input_and_degrades_without_ai() {
    let app = test_app().await;
    let ask = |body: serde_json::Value| {
        build_request("POST", "/api/freud/answer", "student", Body::from(body.to_string()))
    };
    let ok = serde_json::json!({"question": "Что такое перенос?", "passages": [{"title": "A General Introduction to Psychoanalysis", "year": 1920, "text": "Transference..."}]});
    let response = app.clone().oneshot(ask(ok)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let value: serde_json::Value = serde_json::from_slice(&body).unwrap();
    assert!(value["answer"].is_null(), "templates mode returns passages only");
    let empty = serde_json::json!({"question": "Что такое перенос?", "passages": []});
    assert_eq!(app.oneshot(ask(empty)).await.unwrap().status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn live_session_has_difficult_moments_and_records_anxiety() {
    async fn json(app: &axum::Router, request: Request<Body>) -> (StatusCode, serde_json::Value) {
        let response = app.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        (status, serde_json::from_slice(&body).unwrap_or_default())
    }
    async fn lines(app: &axum::Router, request: Request<Body>) -> Vec<serde_json::Value> {
        let response = app.clone().oneshot(request).await.unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        String::from_utf8_lossy(&body).lines().map(|line| serde_json::from_str(line).unwrap()).collect()
    }
    let post = |uri: &str, role: &str, body: serde_json::Value| {
        build_request("POST", uri, role, Body::from(body.to_string()))
    };
    let app = test_app().await;
    let (_, case) = json(&app, post("/api/cases", "teacher", serde_json::to_value(sample_case()).unwrap())).await;
    let id = case["id"].as_str().unwrap();
    json(&app, build_request("PUT", &format!("/api/cases/{id}"), "teacher", Body::from("{\"isPublished\":true}"))).await;

    let (status, _) = json(&app, post("/api/live-sessions", "student", serde_json::json!({"caseId": id, "anxietyBefore": 11}))).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    let (status, started) = json(&app, post("/api/live-sessions", "student", serde_json::json!({"caseId": id, "anxietyBefore": 8}))).await;
    assert_eq!(status, StatusCode::OK);
    let say = format!("/api/live-sessions/{}/say", started["id"].as_str().unwrap());
    let mut moments = Vec::new();
    for _ in 0..3 {
        let events = lines(&app, post(&say, "student", serde_json::json!({"message": "Что вы чувствуете?"}))).await;
        assert_eq!(events[0]["type"], "start");
        let spoken: Vec<&str> = events.iter().filter_map(|e| e["text"].as_str()).collect();
        let done = events.last().unwrap();
        assert_eq!(done["type"], "done");
        assert_eq!(done["reply"], spoken.join(" "), "everything saved was spoken");
        moments.push(events[0]["moment"].as_str().map(str::to_owned));
    }
    assert_eq!(moments[..2], [None, None]);
    assert!(moments[2].is_some(), "third reply is a difficult moment");
    let mut stranger = post(&say, "student", serde_json::json!({"message": "Что вы чувствуете?"}));
    stranger.headers_mut().insert("x-student-id", "stranger".parse().unwrap());
    assert_eq!(json(&app, stranger).await.0, StatusCode::BAD_REQUEST, "nobody can speak in another student's session");

    let finish = format!("/api/live-sessions/{}/finish", started["id"].as_str().unwrap());
    let (status, _) = json(&app, post(&finish, "student", serde_json::json!({"anxietyAfter": 5}))).await;
    assert_eq!(status, StatusCode::OK);
    let (status, _) = json(&app, post(&finish, "student", serde_json::json!({"anxietyAfter": 1}))).await;
    assert_eq!(status, StatusCode::NOT_FOUND, "a finished session cannot be rewritten");
    let (_, list) = json(&app, build_request("GET", "/api/live-sessions", "student", Body::empty())).await;
    assert_eq!(list[0]["anxietyBefore"], 8);
    assert_eq!(list[0]["anxietyAfter"], 5);
    assert_eq!(list[0]["questions"], 3);

    let (status, _) = json(&app, post(&say, "student", serde_json::json!({"message": "Ещё вопрос?"}))).await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "a finished session does not continue");
}

#[tokio::test]
async fn ai_requests_are_rate_limited_per_student() {
    let app = test_app().await;
    let payload = serde_json::to_vec(&sample_case()).unwrap();
    let response = app
        .clone()
        .oneshot(build_request("POST", "/api/cases", "teacher", Body::from(payload)))
        .await
        .unwrap();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let case: serde_json::Value = serde_json::from_slice(&body).unwrap();
    let id = case["id"].as_str().unwrap();
    app.clone()
        .oneshot(build_request("PUT", &format!("/api/cases/{id}"), "teacher", Body::from("{\"isPublished\":true}")))
        .await
        .unwrap();
    let answer = || {
        build_request(
            "POST",
            &format!("/api/cases/{id}/answers"),
            "student",
            Body::from(serde_json::json!({"hypothesis": "Я замечаю избегание темы"}).to_string()),
        )
    };
    for _ in 0..20 {
        assert_eq!(app.clone().oneshot(answer()).await.unwrap().status(), StatusCode::OK);
    }
    assert_eq!(app.oneshot(answer()).await.unwrap().status(), StatusCode::TOO_MANY_REQUESTS);
}

#[tokio::test]
async fn random_get_never_generates_or_publishes_a_case() {
    let app = test_app().await;
    let response = app
        .clone()
        .oneshot(build_request(
            "GET",
            "/api/cases/random-ai",
            "student",
            Body::empty(),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let response = app
        .oneshot(build_request("GET", "/api/cases", "teacher", Body::empty()))
        .await
        .unwrap();
    let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    assert_eq!(
        serde_json::from_slice::<Vec<serde_json::Value>>(&bytes)
            .unwrap()
            .len(),
        0
    );
}

#[tokio::test]
async fn spoofed_browser_role_without_service_secret_is_rejected() {
    let app = test_app().await;
    for token in [None, Some("Bearer wrong-secret")] {
        let mut builder = Request::builder()
            .uri("/api/cases")
            .header("x-role", "teacher");
        if let Some(token) = token {
            builder = builder.header("authorization", token);
        }
        let response = app
            .clone()
            .oneshot(builder.body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    }
}

#[tokio::test]
async fn structured_attempt_unlocks_example_and_teacher_review_updates_progress() {
    let app = test_app().await;
    let response = app
        .clone()
        .oneshot(build_request(
            "POST",
            "/api/cases",
            "teacher",
            Body::from(serde_json::to_string(&sample_case()).unwrap()),
        ))
        .await
        .unwrap();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let case: serde_json::Value = serde_json::from_slice(&body).unwrap();
    let id = case["id"].as_str().unwrap();
    let case_url = format!("/api/cases/{id}");
    app.clone()
        .oneshot(build_request(
            "PUT",
            &case_url,
            "teacher",
            Body::from("{\"isPublished\":true}"),
        ))
        .await
        .unwrap();
    let learning_url = format!("{case_url}/learning");
    let response = app
        .clone()
        .oneshot(build_request(
            "GET",
            &learning_url,
            "student",
            Body::empty(),
        ))
        .await
        .unwrap();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let locked: serde_json::Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(locked["exampleUnlocked"], false);
    assert!(locked.get("workedExample").is_none());
    let payload = serde_json::json!({"hypothesis":"Возможен внутренний конфликт желаний", "assessmentMode":"exam", "reasoning":{"conceptIds":["conflict"],"observationIndices":[0],"alternative":"Возможно влияние внешних обстоятельств","question":"Какие чувства возникают перед решением?"}});
    let response = app
        .clone()
        .oneshot(build_request(
            "POST",
            &format!("{case_url}/answers"),
            "student",
            Body::from(payload.to_string()),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let answer: serde_json::Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(answer["evaluation"]["score"], 100);
    assert_eq!(answer["evaluation"]["method"], "structured-v1");
    assert_eq!(answer["evaluation"]["assessmentMode"], "exam");
    let review_url = format!("/api/answers/{}/review", answer["id"].as_str().unwrap());
    let response = app
        .clone()
        .oneshot(build_request(
            "PUT",
            &review_url,
            "student",
            Body::from("{\"comment\":\"review\",\"score\":85}"),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let response = app
        .clone()
        .oneshot(build_request(
            "PUT",
            &review_url,
            "teacher",
            Body::from("{\"comment\":\"Explain the evidence connection\",\"score\":85}"),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let response = app
        .clone()
        .oneshot(build_request(
            "GET",
            "/api/progress",
            "student",
            Body::empty(),
        ))
        .await
        .unwrap();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let progress: serde_json::Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(
        progress
            .as_array()
            .unwrap()
            .iter()
            .find(|r| r["conceptId"] == "conflict")
            .unwrap()["averageScore"],
        85.0
    );
    let response = app
        .clone()
        .oneshot(build_request(
            "GET",
            &learning_url,
            "student",
            Body::empty(),
        ))
        .await
        .unwrap();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let unlocked: serde_json::Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(
        unlocked["workedExample"]["conflict"],
        "Автономия и близость"
    );
    let invented = serde_json::json!({"hypothesis":"Пациент сказал «ненавижу своего отца», значит конфликт", "reasoning":{"conceptIds":["conflict"],"observationIndices":[0],"alternative":"Возможно влияние внешних обстоятельств","question":"Какие чувства возникают перед решением?"}});
    let response = app
        .clone()
        .oneshot(build_request(
            "POST",
            &format!("{case_url}/answers"),
            "student",
            Body::from(invented.to_string()),
        ))
        .await
        .unwrap();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let penalized: serde_json::Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(penalized["evaluation"]["score"], 90);
    assert!(
        penalized["evaluation"]["feedback"]
            .as_str()
            .unwrap()
            .contains("ненавижу своего отца")
    );
    let mut other = build_request("GET", &learning_url, "student", Body::empty());
    other
        .headers_mut()
        .insert("x-student-id", "other-student".parse().unwrap());
    let response = app.oneshot(other).await.unwrap();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    assert!(
        serde_json::from_slice::<serde_json::Value>(&body)
            .unwrap()
            .get("workedExample")
            .is_none()
    );
}

#[tokio::test]
async fn generation_honours_language_concept_and_difficulty_without_saving() {
    let app = test_app().await;
    for (language, expected) in [("ru", "Вымышленный"), ("en", "Fictional"), ("kk", "Ойдан")]
    {
        let request = Request::builder().method("POST").uri("/api/cases/generate")
            .header("x-role", "teacher").header("authorization", "Bearer test-service-token-for-authentication-12345").header("x-language", language).header("content-type", "application/json")
            .body(Body::from(serde_json::json!({"topic":"Example", "concept":"transference", "difficulty":"advanced"}).to_string())).unwrap();
        let response = app.clone().oneshot(request).await.unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        let draft: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(draft["generationMode"], "templates");
        assert_eq!(draft["conceptIds"][0], "transference");
        assert_eq!(draft["difficulty"], "advanced");
        assert!(
            draft["presentingProblem"]
                .as_str()
                .unwrap()
                .starts_with(expected)
        );
        assert!(!draft["evidence"].as_array().unwrap().is_empty());
    }
    let response = app
        .oneshot(build_request("GET", "/api/cases", "teacher", Body::empty()))
        .await
        .unwrap();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    assert_eq!(
        serde_json::from_slice::<serde_json::Value>(&body)
            .unwrap()
            .as_array()
            .unwrap()
            .len(),
        0
    );
}

#[tokio::test]
async fn generator_rejects_invalid_concepts_and_student_access() {
    let app = test_app().await;
    for (role, concept, status) in [
        ("student", "transference", StatusCode::FORBIDDEN),
        ("teacher", "invalid", StatusCode::BAD_REQUEST),
    ] {
        let response = app.clone().oneshot(build_request("POST", "/api/cases/generate", role,
            Body::from(serde_json::json!({"topic":"Example","concept":concept,"difficulty":"beginner"}).to_string()))).await.unwrap();
        assert_eq!(response.status(), status);
    }
}

#[tokio::test]
async fn teacher_can_create_case_and_student_sees_only_public_fields() {
    let app = test_app().await;
    let payload = serde_json::to_vec(&sample_case()).unwrap();
    let response = app
        .clone()
        .oneshot(build_request(
            "POST",
            "/api/cases",
            "teacher",
            Body::from(payload),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let case: serde_json::Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(case["title"], "Сложное решение");
    assert_eq!(case["isPublished"], false);

    let response = app
        .clone()
        .oneshot(build_request(
            "GET",
            &format!("/api/cases/{}", case["id"].as_str().unwrap()),
            "student",
            Body::empty(),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn student_answer_returns_mock_feedback_and_teacher_can_read_it() {
    let app = test_app().await;
    let payload = serde_json::to_vec(&sample_case()).unwrap();
    let response = app
        .clone()
        .oneshot(build_request(
            "POST",
            "/api/cases",
            "teacher",
            Body::from(payload),
        ))
        .await
        .unwrap();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let case: serde_json::Value = serde_json::from_slice(&body).unwrap();
    let case_id = case["id"].as_str().unwrap().to_owned();
    let publish = serde_json::json!({ "isPublished": true });
    let request = Request::builder()
        .method("PUT")
        .uri(format!("/api/cases/{case_id}"))
        .header("x-role", "teacher")
        .header(
            "authorization",
            "Bearer test-service-token-for-authentication-12345",
        )
        .header("content-type", "application/json")
        .body(Body::from(publish.to_string()))
        .unwrap();
    assert_eq!(
        app.clone().oneshot(request).await.unwrap().status(),
        StatusCode::OK
    );

    let request = Request::builder()
        .method("POST")
        .uri(format!("/api/cases/{case_id}/answers"))
        .header("x-role", "student")
        .header(
            "authorization",
            "Bearer test-service-token-for-authentication-12345",
        )
        .header("x-student-id", "student-test")
        .header("content-type", "application/json")
        .body(Body::from(
            serde_json::json!({ "hypothesis": "Я замечаю избегание темы" }).to_string(),
        ))
        .unwrap();
    let response = app.clone().oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let answer: serde_json::Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(answer["evaluation"]["score"], 0);

    let response = app
        .clone()
        .oneshot(build_request(
            "GET",
            &format!("/api/cases/{case_id}/answers"),
            "teacher",
            Body::empty(),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let answers: serde_json::Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(answers.as_array().unwrap().len(), 1);

    let request = Request::builder()
        .uri("/api/progress")
        .header("x-role", "student")
        .header(
            "authorization",
            "Bearer test-service-token-for-authentication-12345",
        )
        .header("x-student-id", "student-test")
        .body(Body::empty())
        .unwrap();
    let response = app.oneshot(request).await.unwrap();
    assert_eq!(
        response.status(),
        StatusCode::OK,
        "{}",
        String::from_utf8_lossy(&to_bytes(response.into_body(), usize::MAX).await.unwrap())
    );
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let progress: serde_json::Value = serde_json::from_slice(&body).unwrap();
    let conflict = progress
        .as_array()
        .unwrap()
        .iter()
        .find(|item| item["conceptId"] == "conflict")
        .unwrap();
    assert_eq!(conflict["attempts"], 1);
    assert_eq!(conflict["averageScore"], 0.0);
}

struct FailingProvider;

#[async_trait::async_trait]
impl crate::ai::AiProvider for FailingProvider {
    async fn complete(&self, _system_prompt: &str, _user_prompt: &str) -> anyhow::Result<String> {
        anyhow::bail!("429 Too Many Requests from upstream LLM")
    }
}

#[test]
fn hint_prompt_excludes_private_fields() {
    let row = crate::models::CaseRow {
        id: "c1".into(),
        title: "Публичный заголовок".into(),
        difficulty: "medium".into(),
        patient_age: 30,
        patient_gender: "male".into(),
        patient_occupation: "engineer".into(),
        presenting_problem: "Пациент жалуется на тревогу.".into(),
        background: "СЕКРЕТНАЯ_ПРЕДЫСТОРИЯ_123".into(),
        hidden_conflict: "СЕКРЕТНЫЙ_КОНФЛИКТ_456".into(),
        patient_behavior_rules: "[]".into(),
        forbidden_revelations: "[]".into(),
        evidence: "[\"СЕКРЕТНАЯ_УЛИКА_789\"]".into(),
        possible_interpretations: "[\"СЕКРЕТНЫЙ_РАЗБОР_000\"]".into(),
        is_published: true,
        created_at: "2026-01-01".into(),
        source: "manual".into(),
        is_personal: false,
    };
    let prompt =
        super::build_hint_prompt("ru", &row, 2, &crate::models::HintDraft::default());
    assert!(prompt.contains("Пациент жалуется на тревогу."));
    assert!(!prompt.contains("СЕКРЕТНАЯ_ПРЕДЫСТОРИЯ_123"));
    assert!(!prompt.contains("СЕКРЕТНЫЙ_КОНФЛИКТ_456"));
    assert!(!prompt.contains("СЕКРЕТНАЯ_УЛИКА_789"));
    assert!(!prompt.contains("СЕКРЕТНЫЙ_РАЗБОР_000"));
}

#[tokio::test]
async fn hint_falls_back_to_template_on_llm_error() {
    let question = crate::ai::socratic_hint(&FailingProvider, "Step: 3", 3, 0, "ru").await;
    assert!(!question.trim().is_empty());
    assert!(question.contains('?'));
}

#[tokio::test]
async fn hint_enforces_exam_forbidden_and_rate_limit_and_teacher_log() {
    let app = test_app().await;
    let response = app
        .clone()
        .oneshot(build_request(
            "POST",
            "/api/cases",
            "teacher",
            Body::from(serde_json::to_string(&sample_case()).unwrap()),
        ))
        .await
        .unwrap();
    let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let case: serde_json::Value = serde_json::from_slice(&body).unwrap();
    let id = case["id"].as_str().unwrap();

    let pub_res = app
        .clone()
        .oneshot(build_request(
            "PUT",
            &format!("/api/cases/{id}"),
            "teacher",
            Body::from("{\"isPublished\":true}"),
        ))
        .await
        .unwrap();
    assert_eq!(pub_res.status(), StatusCode::OK);

    // Exam mode -> 403
    let exam_res = app
        .clone()
        .oneshot(build_request(
            "POST",
            &format!("/api/cases/{id}/hint"),
            "student",
            Body::from("{\"step\":2,\"assessmentMode\":\"exam\",\"draft\":{}}"),
        ))
        .await
        .unwrap();
    assert_eq!(exam_res.status(), StatusCode::FORBIDDEN);

    // 10 allowed hints in learning mode
    for step in 1..=10 {
        let res = app
            .clone()
            .oneshot(build_request(
                "POST",
                &format!("/api/cases/{id}/hint"),
                "student",
                Body::from(
                    serde_json::json!({
                        "step": ((step - 1) % 5) + 1,
                        "assessmentMode": "learning",
                        "draft": {}
                    })
                    .to_string(),
                ),
            ))
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        let payload: serde_json::Value =
            serde_json::from_slice(&to_bytes(res.into_body(), usize::MAX).await.unwrap())
                .unwrap();
        assert!(!payload["question"].as_str().unwrap().is_empty());
    }

    // 11th hint -> 429
    let limit_res = app
        .clone()
        .oneshot(build_request(
            "POST",
            &format!("/api/cases/{id}/hint"),
            "student",
            Body::from("{\"step\":3,\"assessmentMode\":\"learning\",\"draft\":{}}"),
        ))
        .await
        .unwrap();
    assert_eq!(limit_res.status(), StatusCode::TOO_MANY_REQUESTS);

    // Submit answer & verify teacher can see all 10 logged hints
    let answer_res = app
        .clone()
        .oneshot(build_request(
            "POST",
            &format!("/api/cases/{id}/answers"),
            "student",
            Body::from("{\"hypothesis\":\"Возможен внутренний конфликт.\"}"),
        ))
        .await
        .unwrap();
    let answer: serde_json::Value =
        serde_json::from_slice(&to_bytes(answer_res.into_body(), usize::MAX).await.unwrap())
            .unwrap();
    let answer_id = answer["id"].as_str().unwrap();

    let hints_res = app
        .clone()
        .oneshot(build_request(
            "GET",
            &format!("/api/answers/{answer_id}/hints"),
            "teacher",
            Body::empty(),
        ))
        .await
        .unwrap();
    assert_eq!(hints_res.status(), StatusCode::OK);
    let hints_payload: serde_json::Value =
        serde_json::from_slice(&to_bytes(hints_res.into_body(), usize::MAX).await.unwrap())
            .unwrap();
    assert_eq!(hints_payload.as_array().unwrap().len(), 10);
}

#[tokio::test]
async fn server_errors_do_not_expose_internals() {
    use crate::error::AppError;
    let provider = AppError::Internal(anyhow::anyhow!("http://ollama:11434 refused").context("Модель недоступна"));
    assert_eq!(provider.public_message(), "Модель недоступна");
    let database = AppError::Database(sqlx::Error::Protocol("SELECT secret FROM cases".into()));
    assert!(!database.public_message().contains("SELECT"));
}

#[tokio::test]
async fn teacher_sees_what_awaits_review() {
    let app = test_app().await;
    let call = async |method: &str, uri: &str, role: &str, body: serde_json::Value| {
        let mut request = build_request(method, uri, role, Body::from(body.to_string()));
        request.headers_mut().insert("x-student-id", "someone".parse().unwrap());
        let response = app.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        (status, serde_json::from_slice::<serde_json::Value>(&body).unwrap_or_default())
    };
    let none = serde_json::Value::Null;
    let (_, case) = call("POST", "/api/cases", "teacher", serde_json::to_value(sample_case()).unwrap()).await;
    let id = case["id"].as_str().unwrap();
    assert_eq!(case["isPersonal"], false);
    call("PUT", &format!("/api/cases/{id}"), "teacher", serde_json::json!({"isPublished": true})).await;
    let answers = format!("/api/cases/{id}/answers");
    let (_, first) = call("POST", &answers, "student", serde_json::json!({"hypothesis": "Избегает темы"})).await;
    call("POST", &answers, "student", serde_json::json!({"hypothesis": "Боится решения"})).await;
    let (_, waiting) = call("GET", "/api/answers/unreviewed", "teacher", none.clone()).await;
    assert_eq!(waiting["counts"][id], 2);
    assert_eq!(waiting["next"]["id"], first["id"], "the oldest answer comes first");

    let review = format!("/api/answers/{}/review", first["id"].as_str().unwrap());
    call("PUT", &review, "teacher", serde_json::json!({"comment": "Хорошо", "score": null})).await;
    let (_, waiting) = call("GET", "/api/answers/unreviewed", "teacher", none.clone()).await;
    assert_eq!((&waiting["counts"][id], &waiting["next"]["hypothesis"]), (&1.into(), &"Боится решения".into()));
    assert_eq!(call("GET", "/api/answers/unreviewed", "student", none.clone()).await.0, StatusCode::FORBIDDEN);

    let topic = serde_json::json!({"topic": "Работа", "concept": "conflict", "difficulty": "beginner"});
    assert_eq!(call("POST", "/api/cases/practice", "student", topic).await.1["isPersonal"], true);
}

#[test]
fn the_model_sees_a_real_conversation() {
    use super::patient::{Turn, dialogue};
    let row = crate::models::CaseRow {
        id: "c".into(),
        title: "Кейс".into(),
        difficulty: "beginner".into(),
        patient_age: 32,
        patient_gender: "мужской".into(),
        patient_occupation: "бухгалтер".into(),
        presenting_problem: "Перепроверяет отчёты.".into(),
        background: "Работает в крупной компании.".into(),
        hidden_conflict: "Страх неудачи".into(),
        patient_behavior_rules: r#"["Часто смотрит на часы"]"#.into(),
        forbidden_revelations: "[]".into(),
        evidence: "[]".into(),
        possible_interpretations: "[]".into(),
        source: "teacher".into(),
        is_published: true,
        created_at: String::new(),
        is_personal: false,
    };
    let said = |role: &str, content: &str, kind: Option<&str>| crate::models::PatientMessageView {
        id: String::new(),
        role: role.into(),
        content: content.into(),
        question_type: kind.map(str::to_owned),
        session_id: 1,
        created_at: String::new(),
        trust: None,
        resistance: None,
    };
    let stored = [said("student", "Как вы спите?", Some("open")), said("patient", "Да \"никак\".", None)];
    let turn = Turn { case: &row, student: "s", lang: "ru", message: "Почему?", live: true };
    let secrets = ["Сон о ловушке".to_owned()];
    let messages = dialogue(&turn, &stored, &secrets, 0, crate::patient_state::PatientStateValues::default(), None);
    assert_eq!(messages.iter().map(|m| m.role).collect::<Vec<_>>(), ["user", "assistant", "user"]);
    assert_eq!(messages[1].content, r#"{"reply":"Да \"никак\".","question_type":"open"}"#);
    assert!(messages[2].content.contains("Пока не раскрывай: Сон о ловушке"));
    assert!(messages[2].content.ends_with("Реплика психолога: Почему?"));
    let persona = super::patient::persona(&row, "ru", true);
    assert!(persona.contains("Часто смотрит на часы") && !persona.contains("Сон о ловушке"));
}
