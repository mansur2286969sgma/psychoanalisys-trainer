use super::AiProvider;
use async_trait::async_trait;

pub struct MockProvider;
#[async_trait]
impl AiProvider for MockProvider {
    fn mode(&self) -> &'static str {
        "templates"
    }
    async fn complete(&self, system_prompt: &str, user_prompt: &str) -> anyhow::Result<String> {
        if system_prompt.contains("\"identifiedConcepts\"") {
            Ok(serde_json::to_string(&super::offline::evaluate(
                user_prompt,
            ))?)
        } else if system_prompt.contains("patient-response") {
            let question = user_prompt
                .rsplit("Новый вопрос студента:")
                .next()
                .unwrap_or(user_prompt)
                .trim();
            let qtype = crate::patient_state::classify_question_offline(question);
            let is_closed_off = user_prompt.contains("Статус контакта: замкнут");
            let is_open = user_prompt.contains("Статус контакта: открыт");
            let lang = ["en", "kk"]
                .into_iter()
                .find(|l| user_prompt.starts_with(&format!("Language: {l}")))
                .unwrap_or("ru");
            let moment = {
                use crate::patient_state::Moment::{Anger, Doubt, Silence, Tears};
                [Silence, Tears, Anger, Doubt]
                    .into_iter()
                    .find(|m| user_prompt.contains(&format!("Трудный момент: {}", m.instruction())))
            };
            let reply = if let Some(moment) = moment {
                moment.template(lang)
            } else if user_prompt.contains("Language: en") {
                if is_closed_off {
                    "I don't want to discuss that right now."
                } else if is_open {
                    "I feel strong anxiety before important choices, and it often reminds me of past expectations."
                } else {
                    "I feel some anxiety when I have to make an important choice."
                }
            } else if user_prompt.contains("Language: kk") {
                if is_closed_off {
                    "Қазір бұл туралы сөйлескім келмейді."
                } else if is_open {
                    "Маңызды таңдау алдында қатты мазасыздық сеземін, бұл маған бұрынғы қысымды еске салады."
                } else {
                    "Маңызды таңдау жасау керек болғанда, аздап мазасызданамын."
                }
            } else if is_closed_off {
                "Не хочу сейчас об этом говорить."
            } else if is_open {
                "Перед важным выбором я чувствую сильную тревогу и давление, как будто от меня снова ждут идеального решения."
            } else {
                "Перед важным выбором я чувствую тревогу и неуверенность."
            };
            Ok(serde_json::json!({
                "reply": reply,
                "question_type": qtype.as_str()
            })
            .to_string())
        } else {
            Ok(serde_json::to_string(&super::templates::generate(
                user_prompt,
            )?)?)
        }
    }
}
