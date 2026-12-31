use std::time::Duration;

use anyhow::{Context, bail};
use async_trait::async_trait;
use reqwest::{Client, Response};
use serde_json::{Value, json};

use super::{AiProvider, Message, OnText, for_each_line};

const UNAVAILABLE: &str = "ИИ сейчас не отвечает. Повторите через минуту.";

/// Любой внешний сервис с API, совместимым с OpenAI (Gemini, Groq, OpenAI).
pub struct RealProvider {
    client: Client,
    api_key: String,
    base_url: String,
    model: String,
    json_mode: bool,
}

impl RealProvider {
    pub fn new(api_key: String, base_url: String, model: String) -> anyhow::Result<Self> {
        Ok(Self {
            client: Client::builder()
                .connect_timeout(Duration::from_secs(10))
                .timeout(Duration::from_secs(90))
                .build()?,
            api_key,
            base_url,
            model,
            json_mode: std::env::var("AI_JSON_MODE").as_deref() == Ok("1"),
        })
    }

    /// Бесплатные тарифы часто отвечают 429 и 503 на долю минуты, поэтому один раз повторяем.
    async fn send(&self, messages: &[Message], temperature: f32, stream: bool) -> anyhow::Result<Response> {
        let mut body = json!({
            "model": self.model,
            "temperature": temperature,
            "stream": stream,
            "messages": messages,
        });
        if self.json_mode && messages[0].content.to_ascii_lowercase().contains("json") {
            body["response_format"] = json!({"type": "json_object"});
        }
        let url = format!("{}/chat/completions", self.base_url.trim_end_matches('/'));
        for last in [false, true] {
            let result = self.client.post(&url).bearer_auth(&self.api_key).json(&body).send().await;
            match result {
                Ok(response) if response.status().is_success() => return Ok(response),
                Ok(response) => {
                    let status = response.status();
                    let temporary = status.as_u16() == 429 || status.is_server_error();
                    if last || !temporary {
                        let detail: String = response.text().await.unwrap_or_default().chars().take(400).collect();
                        return Err(anyhow::anyhow!("{status}: {detail}").context(UNAVAILABLE));
                    }
                }
                Err(error) if last => return Err(error).context(UNAVAILABLE),
                Err(_) => {}
            }
            tokio::time::sleep(Duration::from_millis(1500)).await;
        }
        bail!(UNAVAILABLE)
    }
}

#[async_trait]
impl AiProvider for RealProvider {
    fn model_name(&self) -> Option<&str> {
        Some(&self.model)
    }

    async fn complete(&self, system: &str, user: &str) -> anyhow::Result<String> {
        let payload: Value = self.send(&pair(system, user), 0.4, false).await?.json().await.context(UNAVAILABLE)?;
        payload["choices"][0]["message"]["content"]
            .as_str()
            .filter(|text| !text.trim().is_empty())
            .map(str::to_owned)
            .context("ИИ вернул пустой ответ. Повторите запрос.")
    }

    async fn complete_streaming(
        &self,
        system: &str,
        user: &str,
        on_text: OnText<'_>,
    ) -> anyhow::Result<String> {
        self.stream(&pair(system, user), 0.4, on_text).await
    }

    async fn converse(&self, messages: &[Message], on_text: OnText<'_>) -> anyhow::Result<String> {
        self.stream(messages, 0.9, on_text).await
    }
}

fn pair(system: &str, user: &str) -> [Message; 2] {
    [
        Message { role: "system", content: system.to_owned() },
        Message { role: "user", content: user.to_owned() },
    ]
}

impl RealProvider {
    async fn stream(
        &self,
        messages: &[Message],
        temperature: f32,
        on_text: OnText<'_>,
    ) -> anyhow::Result<String> {
        let response = self.send(messages, temperature, true).await?;
        let mut text = String::new();
        for_each_line(response, &mut |line| {
            // Server-Sent Events: «data: {…}», в конце «data: [DONE]».
            let Some(event) = line.strip_prefix("data:").and_then(|d| serde_json::from_str::<Value>(d.trim()).ok()) else {
                return Ok(());
            };
            if let Some(piece) = event["choices"][0]["delta"]["content"].as_str() {
                text.push_str(piece);
                on_text(&text);
            }
            Ok(())
        })
        .await
        .context(UNAVAILABLE)?;
        anyhow::ensure!(!text.trim().is_empty(), "ИИ вернул пустой ответ. Повторите запрос.");
        Ok(text)
    }
}
