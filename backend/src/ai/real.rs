use async_trait::async_trait;
use reqwest::Client;
use serde::{Deserialize, Serialize};

use super::AiProvider;

pub struct RealProvider {
    client: Client,
    api_key: String,
    base_url: String,
    model: String,
}

impl RealProvider {
    pub fn new(api_key: String, base_url: String, model: String) -> Self {
        Self {
            client: Client::new(),
            api_key,
            base_url,
            model,
        }
    }
}

#[derive(Serialize)]
struct ResponseFormat<'a> {
    #[serde(rename = "type")]
    kind: &'a str,
}

#[derive(Serialize)]
struct ChatRequest<'a> {
    model: &'a str,
    temperature: f32,
    messages: [ChatMessage<'a>; 2],
    #[serde(skip_serializing_if = "Option::is_none")]
    response_format: Option<ResponseFormat<'a>>,
}

#[derive(Serialize)]
struct ChatMessage<'a> {
    role: &'a str,
    content: &'a str,
}

#[derive(Deserialize)]
struct ChatResponse {
    choices: Vec<Choice>,
}

#[derive(Deserialize)]
struct Choice {
    message: ChatContent,
}

#[derive(Deserialize)]
struct ChatContent {
    content: String,
}

#[async_trait]
impl AiProvider for RealProvider {
    async fn complete(&self, system_prompt: &str, user_prompt: &str) -> anyhow::Result<String> {
        let endpoint = format!("{}/chat/completions", self.base_url.trim_end_matches('/'));
        let json_mode = std::env::var("AI_JSON_MODE").as_deref() == Ok("1")
            && system_prompt.to_ascii_lowercase().contains("json");
        let response = self
            .client
            .post(endpoint)
            .bearer_auth(&self.api_key)
            .json(&ChatRequest {
                model: &self.model,
                temperature: 0.4,
                messages: [
                    ChatMessage {
                        role: "system",
                        content: system_prompt,
                    },
                    ChatMessage {
                        role: "user",
                        content: user_prompt,
                    },
                ],
                response_format: json_mode.then_some(ResponseFormat { kind: "json_object" }),
            })
            .send()
            .await?
            .error_for_status()?;
        let payload: ChatResponse = response.json().await?;
        payload
            .choices
            .first()
            .map(|choice| choice.message.content.clone())
            .ok_or_else(|| anyhow::anyhow!("Провайдер ИИ вернул пустой список вариантов"))
    }
}
