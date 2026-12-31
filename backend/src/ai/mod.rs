mod local;
mod mock;
mod offline;
mod real;
mod templates;

use std::{env, sync::Arc};

use anyhow::{Context, anyhow};
use async_trait::async_trait;
use serde::de::DeserializeOwned;

use crate::models::{Evaluation, GeneratedCase};

pub use local::LocalProvider;
pub use mock::MockProvider;
pub use real::RealProvider;

/// Получает весь уже написанный моделью текст.
pub type OnText<'a> = &'a mut (dyn for<'t> FnMut(&'t str) + Send);

/// Реплика беседы: `system`, `user` или `assistant`.
#[derive(Clone, Debug, serde::Serialize)]
pub struct Message {
    pub role: &'static str,
    pub content: String,
}

#[async_trait]
pub trait AiProvider: Send + Sync {
    fn mode(&self) -> &'static str {
        "external"
    }
    fn model_name(&self) -> Option<&str> {
        None
    }
    async fn complete_case(&self, system: &str, user: &str) -> anyhow::Result<String> {
        self.complete(system, user).await
    }
    async fn complete(&self, system_prompt: &str, user_prompt: &str) -> anyhow::Result<String>;
    /// То же, но `on_text` получает весь уже написанный текст по мере его появления.
    async fn complete_streaming(
        &self,
        system: &str,
        user: &str,
        on_text: OnText<'_>,
    ) -> anyhow::Result<String> {
        let text = self.complete(system, user).await?;
        on_text(&text);
        Ok(text)
    }
    /// Живая беседа: модель видит настоящие реплики по очереди, а не пересказ одним текстом.
    async fn converse(&self, messages: &[Message], on_text: OnText<'_>) -> anyhow::Result<String> {
        let (system, turns) = messages.split_first().ok_or_else(|| anyhow!("пустая беседа"))?;
        let user = turns.iter().map(|turn| turn.content.as_str()).collect::<Vec<_>>().join("\n");
        self.complete_streaming(&system.content, &user, on_text).await
    }
    /// Заранее загружает модель и начало беседы, чтобы первый ответ пришёл быстрее.
    async fn warm_up(&self, _system: &str) {}
}

/// Читает потоковый ответ построчно (NDJSON у Ollama, SSE у OpenAI-совместимых сервисов).
async fn for_each_line(
    mut response: reqwest::Response,
    on_line: &mut (dyn FnMut(&str) -> anyhow::Result<()> + Send),
) -> anyhow::Result<()> {
    let mut buffer = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        buffer.extend_from_slice(&chunk);
        while let Some(end) = buffer.iter().position(|byte| *byte == b'\n') {
            let line: Vec<u8> = buffer.drain(..=end).collect();
            on_line(String::from_utf8_lossy(&line).trim())?;
        }
    }
    on_line(String::from_utf8_lossy(&buffer).trim())
}

pub fn provider_from_env() -> anyhow::Result<Arc<dyn AiProvider>> {
    if env::var("OFFLINE_ONLY").as_deref() == Ok("1") {
        return Ok(Arc::new(MockProvider));
    }
    if env::var("AI_PROVIDER").as_deref() == Ok("ollama") {
        return Ok(Arc::new(LocalProvider::new(
            env::var("OLLAMA_BASE_URL").unwrap_or_else(|_| "http://127.0.0.1:11435".into()),
            env::var("OLLAMA_MODEL").unwrap_or_else(|_| "qwen3:8b-q4_K_M".into()),
        )?));
    }
    match env::var("AI_API_KEY")
        .ok()
        .filter(|key| !key.trim().is_empty())
    {
        Some(api_key) => Ok(Arc::new(RealProvider::new(
            api_key,
            env::var("AI_BASE_URL").unwrap_or_else(|_| "https://api.openai.com/v1".into()),
            env::var("AI_MODEL").unwrap_or_else(|_| "gpt-4o-mini".into()),
        )?)),
        None => {
            tracing::info!("AI_API_KEY не задан, используется MockProvider");
            Ok(Arc::new(MockProvider))
        }
    }
}

/// Правило языка ответа. Промпты написаны по-русски, поэтому без явного правила
/// модель (особенно небольшая локальная) отвечает по-русски на любом языке интерфейса.
pub fn language_rule(lang: &str) -> &'static str {
    match lang {
        "en" => "OUTPUT LANGUAGE: write every text value strictly in English, even though these instructions are in Russian. Do not use Russian.",
        "kk" => "ЖАУАП ТІЛІ: барлық мәтінді тек қазақ тілінде жаз (ә, ғ, қ, ң, ө, ұ, ү, һ, і әріптерімен). Орысша жазба. Write strictly in Kazakh, not Russian.",
        _ => "ЯЗЫК ОТВЕТА: все текстовые значения пиши строго на русском языке.",
    }
}

fn with_language(system: &str, lang: &str) -> String {
    format!("{system}\n\n{}", language_rule(lang))
}

/// Проверяет, что текст написан на нужном языке (по алфавиту).
pub fn matches_language(text: &str, lang: &str) -> bool {
    let letters = text.chars().filter(|c| c.is_alphabetic()).count().max(1);
    let share = |f: fn(&char) -> bool| text.chars().filter(f).count() * 100 / letters;
    let cyrillic = share(|c| ('\u{0400}'..='\u{04FF}').contains(c));
    match lang {
        "en" => share(|c| c.is_ascii_alphabetic()) >= 80,
        "kk" => cyrillic >= 80 && text.chars().any(|c| "әғқңөұүһіӘҒҚҢӨҰҮҺІ".contains(c)),
        _ => cyrillic >= 80,
    }
}

pub async fn generate_case(
    provider: &dyn AiProvider,
    user_prompt: &str,
    lang: &str,
) -> anyhow::Result<GeneratedCase> {
    let system_prompt = with_language(
        &format!(
            "{}\n\n{}",
            include_str!("../../prompts/generator.md"),
            include_str!("../../prompts/freud-context.md")
        ),
        lang,
    );
    let generated: GeneratedCase =
        parse_with_retry(provider, &system_prompt, user_prompt, true).await?;
    if provider.mode() == "local" {
        anyhow::ensure!(
            generated.presenting_problem.chars().count() >= 800
                && generated.background.chars().count() >= 250
                && generated.hidden_conflict.chars().count() >= 40
                && (18..=90).contains(&generated.patient_age)
                && generated.evidence.len() >= 2
                && generated.possible_interpretations.len() >= 2,
            "Модель вернула неполный кейс. Повторите генерацию."
        );
    }
    if provider.mode() != "templates" {
        let text = format!(
            "{} {} {}",
            generated.presenting_problem, generated.background, generated.hidden_conflict
        );
        anyhow::ensure!(
            matches_language(&text, lang),
            "Модель вернула кейс не на выбранном языке. Повторите генерацию."
        );
    }
    Ok(generated)
}

pub async fn evaluate_answer(
    provider: &dyn AiProvider,
    user_prompt: &str,
    lang: &str,
) -> anyhow::Result<Evaluation> {
    let system_prompt = with_language(include_str!("../../prompts/evaluator.md"), lang);
    parse_with_retry(provider, &system_prompt, user_prompt, false).await
}

/// Ответ на вопрос о трудах Фрейда строго по найденным фрагментам корпуса.
pub async fn freud_answer(
    provider: &dyn AiProvider,
    user_prompt: &str,
    lang: &str,
) -> anyhow::Result<String> {
    let system_prompt = with_language(include_str!("../../prompts/freud-reader.md"), lang);
    let raw = provider.complete(&system_prompt, user_prompt).await?;
    let text = raw.rsplit("</think>").next().unwrap_or(&raw).trim();
    anyhow::ensure!(!text.is_empty(), "ИИ вернул пустой ответ. Повторите запрос.");
    Ok(text.to_owned())
}

/// Записка супервизора по интервью; без ИИ используется шаблон из `patient_state`.
pub async fn supervision_note(
    provider: &dyn AiProvider,
    user_prompt: &str,
    lang: &str,
) -> anyhow::Result<String> {
    let system_prompt = with_language(include_str!("../../prompts/supervisor.md"), lang);
    let raw = provider.complete(&system_prompt, user_prompt).await?;
    let text = raw.rsplit("</think>").next().unwrap_or(&raw).trim();
    anyhow::ensure!(!text.is_empty(), "ИИ вернул пустой ответ. Повторите запрос.");
    Ok(text.to_owned())
}

fn patient_system(persona: &str, lang: &str) -> String {
    let role = include_str!("../../prompts/patient.md");
    with_language(&format!("{role}\n{persona}"), lang)
}

pub async fn warm_up_patient(provider: &dyn AiProvider, persona: &str, lang: &str) {
    provider.warm_up(&patient_system(persona, lang)).await;
}

/// `persona` — кто этот пациент, `turns` — реплики беседы, последняя от психолога.
pub async fn patient_reply(
    provider: &dyn AiProvider,
    persona: &str,
    turns: Vec<Message>,
    lang: &str,
    on_text: OnText<'_>,
) -> anyhow::Result<(String, crate::patient_state::QuestionType)> {
    let mut messages = vec![Message { role: "system", content: patient_system(persona, lang) }];
    messages.extend(turns);
    let content = provider.converse(&messages, on_text).await?;
    let (reply, question_type) = crate::patient_state::parse_patient_llm_response(&content);
    anyhow::ensure!(!reply.trim().is_empty(), "ИИ вернул пустой ответ. Повторите запрос.");
    Ok((reply, question_type))
}

pub fn fallback_hint(step: i64, issued_count: i64, lang: &str) -> String {
    let idx = issued_count.max(0) as usize;
    let pool: &[&str] = match (lang, step) {
        ("en", 1) => &[
            "Which recurring reaction in the case description stands out most to you?",
            "How does the patient's behavior point to an inner contradiction?",
        ],
        ("en", 2) => &[
            "Which exact sentence in the case description supports your view?",
            "What concrete detail in the text backs up your choice?",
        ],
        ("en", 3) => &[
            "What in the case text might contradict your current hypothesis?",
            "Which detail in the patient's words does your hypothesis leave unexplained?",
        ],
        ("en", 4) => &[
            "What else could explain this same behavior without your main assumption?",
            "Could situational stress or external pressure account for these symptoms?",
        ],
        ("en", _) => &[
            "How would the patient's answer to your question distinguish your hypothesis from an alternative?",
            "What open, non-leading wording could invite the patient to reflect further?",
        ],
        ("kk", 1) => &[
            "Кейс сипаттамасындағы қай қайталанатын реакция сізге ең маңызды болып көрінеді?",
            "Пациенттің мінез-құлқы қандай ішкі қайшылықты көрсетуі мүмкін?",
        ],
        ("kk", 2) => &[
            "Болжамыңызды негіздеу үшін сипаттамадағы қай нақты сөйлемге сүйенесіз?",
            "Мәтіндегі қай деталь таңдауыңызды дәлелдейді?",
        ],
        ("kk", 3) => &[
            "Мәтінде сіздің қазіргі гипотезаңызға қайшы келетін не бар?",
            "Пациент сөздерінің қай бөлігін гипотезаңыз әлі түсіндірмейді?",
        ],
        ("kk", 4) => &[
            "Дәл осы мінез-құлықты басқаша қалай түсіндіруге болады?",
            "Бұл белгілерді сыртқы күйзеліс немесе шаршау арқылы түсіндіру мүмкін бе?",
        ],
        ("kk", _) => &[
            "Сіздің сұрағыңыз негізгі гипотеза мен баламаны ажыратуға қалай көмектеседі?",
            "Пациентті ойлануға жетелейтін қандай ашық тұжырымды қолдануға болады?",
        ],
        (_, 1) => &[
            "Какая повторяющаяся реакция пациента в описании кажется вам ключевой?",
            "Что в поведении пациента указывает на внутреннее противоречие?",
            "Какие слова из текста сильнее всего связаны с уже отмеченными вами идеями?",
        ],
        (_, 2) => &[
            "На какое конкретное место в описании кейса вы опираетесь?",
            "Какая точная фраза из текста лучше всего подтверждает вашу мысль?",
            "Какой наблюдаемый факт из кейса здесь нельзя игнорировать?",
        ],
        (_, 3) => &[
            "Что в тексте кейса противоречит вашей гипотезе или не укладывается в неё?",
            "Какую деталь из слов пациента ваша гипотеза пока не объясняет?",
            "Не делаете ли вы вывод шире, чем позволяют выбранные цитаты?",
        ],
        (_, 4) => &[
            "Что ещё могло бы объяснить то же самое поведение пациента?",
            "Как изменилась бы картина, если причина во внешнем стрессе, а не во внутреннем конфликте?",
            "Какое более простое, бытовое объяснение здесь стоит проверить?",
        ],
        _ => &[
            "Как ваш вопрос поможет проверить или опровергнуть основную гипотезу?",
            "Можно ли задать этот вопрос мягче, чтобы пациент не ушёл в защиту?",
            "Какой ответ пациента заставил бы вас пересмотреть текущую версию?",
        ],
    };
    pool[idx % pool.len()].to_owned()
}

pub async fn socratic_hint(
    provider: &dyn AiProvider,
    user_prompt: &str,
    step: i64,
    issued_count: i64,
    lang: &str,
) -> String {
    if provider.mode() == "templates" {
        return fallback_hint(step, issued_count, lang);
    }
    match provider
        .complete(&with_language(include_str!("../../prompts/hint.md"), lang), user_prompt)
        .await
    {
        Ok(raw) => {
            let mut text = raw.as_str();
            if let Some(end) = text.find("</think>") {
                text = &text[end + "</think>".len()..];
            }
            let cleaned = text
                .lines()
                .map(str::trim)
                .find(|line| !line.is_empty() && !line.starts_with("```"))
                .unwrap_or("")
                .trim();
            if cleaned.is_empty() {
                fallback_hint(step, issued_count, lang)
            } else {
                cleaned.to_owned()
            }
        }
        Err(err) => {
            tracing::warn!(error = %err, "Ошибка LLM при генерации подсказки, используется шаблонный фоллбэк");
            fallback_hint(step, issued_count, lang)
        }
    }
}

async fn parse_with_retry<T: DeserializeOwned>(
    provider: &dyn AiProvider,
    system_prompt: &str,
    user_prompt: &str,
    is_case: bool,
) -> anyhow::Result<T> {
    let mut last_error = None;
    let attempts = if is_case && provider.mode() == "local" {
        1
    } else {
        2
    };
    for attempt in 0..attempts {
        let prompt = if attempt == 0 {
            user_prompt.to_owned()
        } else {
            format!(
                "{user_prompt}\n\nПредыдущий ответ не был валидным JSON нужной структуры. Повтори ответ строго в требуемом JSON-формате."
            )
        };
        let content = if is_case {
            provider.complete_case(system_prompt, &prompt).await?
        } else {
            provider.complete(system_prompt, &prompt).await?
        };
        // Внешние модели часто оборачивают JSON в ```json … ```.
        match serde_json::from_str(&crate::patient_state::strip_think_and_fences(&content))
            .with_context(|| "Ответ ИИ не соответствует ожидаемой JSON-схеме")
        {
            Ok(parsed) => return Ok(parsed),
            Err(error) => last_error = Some(error),
        }
    }
    Err(last_error
        .unwrap_or_else(|| anyhow!("нет ответа"))
        .context("ИИ ответил не по форме. Повторите запрос."))
}

#[cfg(test)]
mod language_tests {
    use super::*;

    struct Echo;
    #[async_trait::async_trait]
    impl AiProvider for Echo {
        fn mode(&self) -> &'static str {
            "real"
        }
        async fn complete(&self, system: &str, _user: &str) -> anyhow::Result<String> {
            Ok(serde_json::json!({"reply": system, "question_type": "open"}).to_string())
        }
    }

    #[test]
    fn detects_output_language() {
        assert!(matches_language("The patient talks about his father.", "en"));
        assert!(!matches_language("Пациент говорит об отце.", "en"));
        assert!(matches_language("Пациент говорит об отце.", "ru"));
        assert!(matches_language("Пациент әкесі туралы айтады.", "kk"));
        assert!(!matches_language("Пациент говорит об отце.", "kk"));
    }

    #[tokio::test]
    async fn language_rule_reaches_the_model() {
        let (system, _) = patient_reply(&Echo, "Language: en", Vec::new(), "en", &mut |_| {}).await.unwrap();
        assert!(system.ends_with(language_rule("en")));
        let (system, _) = patient_reply(&Echo, "Language: kk", Vec::new(), "kk", &mut |_| {}).await.unwrap();
        assert!(system.contains("қазақ тілінде"));
    }
}
